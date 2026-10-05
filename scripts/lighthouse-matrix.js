// Macierz Lighthouse headless: profil × strona × N przebiegów.
// Użycie: node scripts/lighthouse-matrix.js [--quick] [--runs=3] [--resume] [--profiles=a,b] [--pages=x,y]
import path from 'node:path';
import fs from 'node:fs';
import lighthouse from 'lighthouse';
import * as constants from 'lighthouse/core/config/constants.js';
import { ReportGenerator } from 'lighthouse/report/generator/report-generator.js';
import { pages, quickPageIds, url } from '../config/pages.js';
import { profiles, profileNames } from '../config/profiles.js';
import { launchChrome } from './lib/chrome.js';
import { extractMetrics, METRIC_KEYS } from './lib/metrics.js';
import { summarize } from './lib/stats.js';
import { RESULTS, args, ensureDir, exists, readJson, sleep, writeJson } from './lib/fs.js';

const quick = !!args.quick;
const runs = Number(args.runs ?? (quick ? 1 : 3));
const resume = !!args.resume;
const PAUSE_MS = 3000;

const selPages = (args.pages ? args.pages.split(',') : quick ? quickPageIds : pages.map((p) => p.id)).map((id) => {
  const p = pages.find((x) => x.id === id);
  if (!p) throw new Error(`Nieznana strona: ${id}`);
  return p;
});
const selProfiles = args.profiles ? args.profiles.split(',') : profileNames;

const OUT = path.join(RESULTS, 'lighthouse');
const total = selPages.length * selProfiles.length * runs;
let done = 0;

function buildConfig(profile) {
  const s = { ...profile.settings, onlyCategories: ['performance'], disableStorageReset: false };
  if (s.formFactor === 'desktop') s.emulatedUserAgent = constants.userAgents.desktop;
  return { extends: 'lighthouse:default', settings: s };
}

async function measure(targetUrl, profile, { warmRun = false } = {}) {
  const chrome = await launchChrome();
  try {
    const config = buildConfig(profile);
    const flags = { port: chrome.port, output: 'json', logLevel: 'error' };
    if (profile.warm) {
      // priming: pierwsze załadowanie napełnia cache przeglądarki (wynik odrzucany)
      await lighthouse(targetUrl, flags, config);
      await sleep(1000);
      config.settings.disableStorageReset = true;
      return [await lighthouse(targetUrl, flags, config)];
    }
    return [await lighthouse(targetUrl, flags, config)];
  } finally {
    await chrome.kill();
  }
}

const summaryRows = [];
let env = null;

for (const profileName of selProfiles) {
  const profile = profiles[profileName];
  if (!profile) throw new Error(`Nieznany profil: ${profileName}`);

  for (const page of selPages) {
    const dir = path.join(OUT, profileName, page.id);
    ensureDir(dir);
    const runMetrics = [];
    const lhrFiles = [];

    for (let n = 1; n <= runs; n++) {
      const file = path.join(dir, `run-${n}.json`);
      done++;
      if (resume && exists(file)) {
        const lhr = readJson(file);
        runMetrics.push(extractMetrics(lhr));
        lhrFiles.push({ file, lhr });
        console.log(`[${done}/${total}] ${profileName} ${page.id} #${n} (z pliku)`);
        continue;
      }
      const target = profile.bustServerCache
        ? `${url(page)}${url(page).includes('?') ? '&' : '?'}nocache=${Date.now()}${n}`
        : url(page);

      let lhr = null;
      for (let attempt = 1; attempt <= 2 && !lhr; attempt++) {
        try {
          const [r] = await measure(target, profile);
          lhr = JSON.parse(r.report);
          if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
        } catch (e) {
          console.warn(`  ! błąd (próba ${attempt}): ${e.message}`);
          lhr = null;
          await sleep(5000);
        }
      }
      if (!lhr) {
        console.warn(`[${done}/${total}] ${profileName} ${page.id} #${n} POMINIĘTO`);
        continue;
      }

      fs.writeFileSync(file, JSON.stringify(lhr));
      env ??= {
        lighthouse: lhr.lighthouseVersion,
        chrome: lhr.environment?.hostUserAgent,
        benchmarkIndex: lhr.environment?.benchmarkIndex,
        platform: process.platform,
        node: process.version,
        date: new Date().toISOString(),
      };
      const m = extractMetrics(lhr);
      runMetrics.push(m);
      lhrFiles.push({ file, lhr });
      console.log(
        `[${done}/${total}] ${profileName} ${page.id} #${n}: score=${Math.round((m.score ?? 0) * 100)} LCP=${Math.round(m.lcp)}ms TBT=${Math.round(m.tbt)}ms CLS=${m.cls?.toFixed(3)} TTFB=${Math.round(m.ttfb ?? 0)}ms`,
      );
      await sleep(PAUSE_MS);
    }

    if (!runMetrics.length) continue;

    const stats = {};
    for (const k of METRIC_KEYS) stats[k] = summarize(runMetrics.map((m) => m[k]).filter((v) => v !== null));

    // raport HTML dla przebiegu najbliższego medianie score
    const medScore = stats.score.median;
    const pick = lhrFiles.reduce((best, cur) =>
      Math.abs((cur.lhr.categories.performance.score ?? 0) - medScore) < Math.abs((best.lhr.categories.performance.score ?? 0) - medScore) ? cur : best,
    );
    fs.writeFileSync(path.join(dir, 'median-report.html'), ReportGenerator.generateReportHtml(pick.lhr));

    summaryRows.push({
      profile: profileName,
      page: page.id,
      url: url(page),
      runs: runMetrics.length,
      medianRun: path.basename(pick.file),
      lcpElement: runMetrics.find((m) => m.lcpElement)?.lcpElement ?? null,
      metrics: stats,
    });
  }
}

// Przy --pages/--profiles/--quick dopisujemy do istniejącego pliku zamiast nadpisywać.
const summaryFile = path.join(OUT, 'summary.json');
let merged = summaryRows;
if (exists(summaryFile)) {
  const old = readJson(summaryFile);
  const key = (r) => `${r.profile}|${r.page}`;
  const fresh = new Set(summaryRows.map(key));
  merged = [...(old.rows ?? []).filter((r) => !fresh.has(key(r))), ...summaryRows];
  env = env ?? old.environment;
}
writeJson(summaryFile, { environment: env, runsPerCombo: runs, rows: merged });
console.log(`\nGotowe. Wyniki: ${summaryFile}`);
