// Asercje budżetów wydajności: weryfikacja wyników Lighthouse bez dodatkowego obciążania serwera.
// Użycie: node scripts/budget.js [--profile=mobile-4g|desktop]
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { RESULTS, args, ensureDir, exists, readJson, writeCsv, writeJson } from './lib/fs.js';
import { budgets } from '../config/budgets.js';
import { pages } from '../config/pages.js';

const OUT = path.join(RESULTS, 'lhci');
ensureDir(OUT);

const PROFILES = args.profile ? [args.profile] : ['mobile-4g', 'desktop'];
const LH_DIR = path.join(RESULTS, 'lighthouse');

if (!exists(LH_DIR)) {
  console.error('Brak katalogu results/lighthouse. Uruchom najpierw: pnpm test:lh (lub pnpm test:lh:quick)');
  process.exit(1);
}

const assertionResults = [];

// Analiza budżetów na podstawie wygenerowanych raportów Lighthouse
for (const prof of PROFILES) {
  const profDir = path.join(LH_DIR, prof);
  if (!exists(profDir)) continue;

  for (const page of pages) {
    const pageDir = path.join(profDir, page.id);
    if (!exists(pageDir)) continue;

    const runFiles = fs.readdirSync(pageDir).filter((f) => /^run-\d+\.json$/.test(f));
    if (!runFiles.length) continue;

    // Odczytujemy przebiegi
    const lhrs = runFiles.map((f) => readJson(path.join(pageDir, f)));

    // Sprawdzamy każdą zdefiniowaną metrykę
    for (const [auditId, rule] of Object.entries(budgets.metrics)) {
      const vals = lhrs.map((lhr) => lhr.audits[auditId]?.numericValue).filter((v) => typeof v === 'number');
      if (!vals.length) continue;

      // Mediana z przebiegów
      vals.sort((a, b) => a - b);
      const m = Math.floor(vals.length / 2);
      const med = vals.length % 2 ? vals[m] : (vals[m - 1] + vals[m]) / 2;

      let status = 'PASS';
      if (med > rule.warnMax) status = 'ERROR';
      else if (med > rule.max) status = 'WARN';

      assertionResults.push({
        profile: prof,
        page: page.id,
        metric: rule.label || auditId,
        auditId,
        unit: 'ms',
        expectedMax: rule.max,
        actualMedian: Math.round(med * 10) / 10,
        status,
      });
    }

    // Sprawdzamy Performance Score
    const scores = lhrs.map((lhr) => lhr.categories?.performance?.score).filter((s) => typeof s === 'number');
    if (scores.length) {
      scores.sort((a, b) => a - b);
      const medScore = scores.length % 2 ? scores[Math.floor(scores.length / 2)] : (scores[Math.floor(scores.length / 2) - 1] + scores[Math.floor(scores.length / 2)]) / 2;
      let status = 'PASS';
      if (medScore < budgets.score.warn) status = 'ERROR';
      else if (medScore < budgets.score.error) status = 'WARN';

      assertionResults.push({
        profile: prof,
        page: page.id,
        metric: 'Performance Score',
        auditId: 'categories:performance',
        unit: 'score (0-1)',
        expectedMax: `≥ ${budgets.score.error}`,
        actualMedian: Math.round(medScore * 100) / 100,
        status,
      });
    }

    // Sprawdzamy budżety wag zasobów (na pierwszym lub medianowym lhr)
    const midLhr = lhrs[Math.floor(lhrs.length / 2)];
    const items = midLhr.audits['resource-summary']?.details?.items ?? [];
    for (const [resType, maxBytes] of Object.entries(budgets.resources)) {
      if (resType === 'requests') {
        const totalReq = items.find((i) => i.resourceType === 'total')?.requestCount ?? 0;
        assertionResults.push({
          profile: prof,
          page: page.id,
          metric: 'Liczba żądań',
          auditId: 'resource-summary:requests',
          unit: 'reqs',
          expectedMax: maxBytes,
          actualMedian: totalReq,
          status: totalReq > maxBytes ? 'WARN' : 'PASS',
        });
      } else if (resType === 'thirdParty') {
        const tpCount = midLhr.audits['third-party-summary']?.details?.items?.length ?? 0;
        assertionResults.push({
          profile: prof,
          page: page.id,
          metric: 'Third-party domeny',
          auditId: 'third-party-summary',
          unit: 'domains',
          expectedMax: maxBytes,
          actualMedian: tpCount,
          status: tpCount > maxBytes ? 'WARN' : 'PASS',
        });
      } else {
        const item = items.find((i) => i.resourceType === resType);
        if (item) {
          const bytes = item.transferSize;
          assertionResults.push({
            profile: prof,
            page: page.id,
            metric: `Rozmiar ${resType}`,
            auditId: `resource-summary:${resType}`,
            unit: 'KB',
            expectedMax: Math.round(maxBytes / 1024),
            actualMedian: Math.round(bytes / 1024),
            status: bytes > maxBytes ? 'WARN' : 'PASS',
          });
        }
      }
    }
  }
}

// Uruchamiamy również oficjalne narzędzie lhci assert, aby wygenerować raport zgodny z LHCI
try {
  const lhciTmp = path.join(RESULTS, '.lhci-tmp');
  ensureDir(lhciTmp);

  // Kopiujemy wszystkie pliki run-*.json do jednego płaskiego folderu dla lhci
  let fileCount = 0;
  for (const prof of PROFILES) {
    const profDir = path.join(LH_DIR, prof);
    if (!exists(profDir)) continue;
    for (const page of pages) {
      const pageDir = path.join(profDir, page.id);
      if (!exists(pageDir)) continue;
      const rfiles = fs.readdirSync(pageDir).filter((f) => /^run-\d+\.json$/.test(f));
      for (const rf of rfiles) {
        fs.copyFileSync(path.join(pageDir, rf), path.join(lhciTmp, `${prof}-${page.id}-${rf}`));
        fileCount++;
      }
    }
  }

  if (fileCount > 0) {
    console.log(`Uruchamiam lhci assert na ${fileCount} wygenerowanych raportach...`);
    try {
      execFileSync('npx', ['lhci', 'assert', '--config=./lighthouserc.cjs', `--lhr=${lhciTmp}`], {
        stdio: 'inherit',
      });
      console.log('✓ Wszystkie asercje LHCI przeszły pomyślnie!');
    } catch (e) {
      console.warn('! Niektóre asercje LHCI zgłosiły błąd lub ostrzeżenie (zgodnie z oczekiwaniami dla audytowanej witryny).');
    }
  }
} catch (err) {
  console.warn('Uwaga przy uruchamianiu LHCI cli:', err.message);
}

writeCsv(path.join(OUT, 'budget-assertions.csv'), assertionResults);
writeJson(path.join(OUT, 'budget-summary.json'), {
  date: new Date().toISOString(),
  totalAssertions: assertionResults.length,
  passed: assertionResults.filter((r) => r.status === 'PASS').length,
  warnings: assertionResults.filter((r) => r.status === 'WARN').length,
  errors: assertionResults.filter((r) => r.status === 'ERROR').length,
  results: assertionResults,
});

console.log(`\nZapisano wyniki budżetów:`);
console.log(`- results/lhci/budget-assertions.csv`);
console.log(`- results/lhci/budget-summary.json`);
console.log(`Podsumowanie: PASS=${assertionResults.filter((r) => r.status === 'PASS').length}, WARN=${assertionResults.filter((r) => r.status === 'WARN').length}, ERROR=${assertionResults.filter((r) => r.status === 'ERROR').length}`);
