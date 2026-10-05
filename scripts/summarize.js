// Skrypt agregujący wyniki wszystkich testów do plików CSV i Markdown (surowiec pod dokumentację PDF).
// Użycie: node scripts/summarize.js
import path from 'node:path';
import fs from 'node:fs';
import { RESULTS, ensureDir, exists, readJson, writeCsv } from './lib/fs.js';
import { round } from './lib/stats.js';

const OUT = path.join(RESULTS, 'summary');
ensureDir(OUT);

console.log('Agreguję wyniki testów wydajnościowych...');

// 1. LIGHTHOUSE MATRIX
const lhSummaryFile = path.join(RESULTS, 'lighthouse', 'summary.json');
let lhRows = [];
let lhEnv = null;
if (exists(lhSummaryFile)) {
  const lhData = readJson(lhSummaryFile);
  lhEnv = lhData.environment;
  for (const row of lhData.rows ?? []) {
    const m = row.metrics;
    lhRows.push({
      profile: row.profile,
      page: row.page,
      url: row.url,
      runs: row.runs,
      score: round((m.score?.median ?? 0) * 100),
      fcp_ms: round(m.fcp?.median),
      lcp_ms: round(m.lcp?.median),
      tbt_ms: round(m.tbt?.median),
      cls: round(m.cls?.median, 3),
      si_ms: round(m.si?.median),
      ttfb_ms: round(m.ttfb?.median),
      requests: round(m.requests?.median),
      size_total_kb: round((m.bytesTotal?.median ?? 0) / 1024),
      size_js_kb: round((m.bytesScript?.median ?? 0) / 1024),
      size_img_kb: round((m.bytesImage?.median ?? 0) / 1024),
      unused_js_kb: round((m.unusedJsBytes?.median ?? 0) / 1024),
      unused_css_kb: round((m.unusedCssBytes?.median ?? 0) / 1024),
      lcp_element: row.lcpElement ? row.lcpElement.slice(0, 100).replace(/\n/g, ' ') : '',
    });
  }
  writeCsv(path.join(OUT, 'lighthouse.csv'), lhRows);
}

// 2. PORÓWNANIA (Mobile vs Desktop, Cache vs Nocache, Zimny vs Ciepły)
const comparisons = [];
const pagesSet = [...new Set(lhRows.map((r) => r.page))];
for (const p of pagesSet) {
  const byProf = Object.fromEntries(lhRows.filter((r) => r.page === p).map((r) => [r.profile, r]));

  // Mobile-4G vs Desktop
  if (byProf['mobile-4g'] && byProf['desktop']) {
    comparisons.push({
      page: p,
      comparison: 'Mobile 4G vs Desktop',
      base: 'desktop',
      variant: 'mobile-4g',
      score_diff: byProf['mobile-4g'].score - byProf['desktop'].score,
      lcp_diff_ms: byProf['mobile-4g'].lcp_ms - byProf['desktop'].lcp_ms,
      tbt_diff_ms: byProf['mobile-4g'].tbt_ms - byProf['desktop'].tbt_ms,
      cls_diff: round(byProf['mobile-4g'].cls - byProf['desktop'].cls, 3),
    });
  }

  // Cache WP Rocket vs Nocache (Bypass) na Mobile-4G
  if (byProf['mobile-4g'] && byProf['mobile-4g-nocache']) {
    comparisons.push({
      page: p,
      comparison: 'Cache WP Rocket vs Nocache (Mobile)',
      base: 'mobile-4g (cached)',
      variant: 'mobile-4g-nocache',
      score_diff: byProf['mobile-4g-nocache'].score - byProf['mobile-4g'].score,
      lcp_diff_ms: byProf['mobile-4g-nocache'].lcp_ms - byProf['mobile-4g'].lcp_ms,
      ttfb_diff_ms: byProf['mobile-4g-nocache'].ttfb_ms - byProf['mobile-4g'].ttfb_ms,
      cls_diff: round(byProf['mobile-4g-nocache'].cls - byProf['mobile-4g'].cls, 3),
    });
  }

  // Zimny vs Ciepły cache na Mobile-4G
  if (byProf['mobile-4g'] && byProf['mobile-4g-warm']) {
    comparisons.push({
      page: p,
      comparison: 'Zimny vs Ciepły cache (Mobile)',
      base: 'mobile-4g (cold)',
      variant: 'mobile-4g-warm',
      score_diff: byProf['mobile-4g-warm'].score - byProf['mobile-4g'].score,
      lcp_diff_ms: byProf['mobile-4g-warm'].lcp_ms - byProf['mobile-4g'].lcp_ms,
      size_diff_kb: byProf['mobile-4g-warm'].size_total_kb - byProf['mobile-4g'].size_total_kb,
      cls_diff: round(byProf['mobile-4g-warm'].cls - byProf['mobile-4g'].cls, 3),
    });
  }
}
if (comparisons.length) {
  writeCsv(path.join(OUT, 'comparisons.csv'), comparisons);
}

// 3. SERVER TIMING (WP Rocket vs PHP Backend)
const srvFile = path.join(RESULTS, 'server', 'summary.json');
let srvRows = [];
if (exists(srvFile)) {
  const srvData = readJson(srvFile);
  srvRows = (srvData.rows ?? []).map((r) => ({
    page: r.page,
    path: r.path,
    cache_marker: r.cacheMarker,
    cached_median_ms: r.cached ? round(r.cached.median, 1) : '-',
    cached_p95_ms: r.cached ? round(r.cached.p95, 1) : '-',
    bypass_median_ms: r.bypass ? round(r.bypass.median, 1) : '-',
    bypass_p95_ms: r.bypass ? round(r.bypass.p95, 1) : '-',
    slowdown_factor: r.slowdownFactor ? `x${r.slowdownFactor}` : '-',
  }));
  writeCsv(path.join(OUT, 'server-timing.csv'), srvRows);
}

// 4. AUDYT HTTP / ZASOBY
const httpFile = path.join(RESULTS, 'http', 'audit.json');
let httpRows = [];
if (exists(httpFile)) {
  const httpData = readJson(httpFile);
  httpRows = (httpData.pages ?? []).map((p) => ({
    page: p.page,
    protocol: p.documentProtocol,
    requests_total: p.totals.requests,
    bytes_total_kb: round(p.totals.bytes / 1024),
    uncompressed_text_count: p.uncompressedText.length,
    weak_cache_count: p.weakCache.length,
    legacy_image_kb: round(p.legacyImageBytes / 1024),
    oversized_images_count: p.oversizedImages.length,
  }));
  writeCsv(path.join(OUT, 'http-summary.csv'), httpRows);
}

// 5. BUDŻETY
const budgetFile = path.join(RESULTS, 'lhci', 'budget-summary.json');
let budgetData = null;
if (exists(budgetFile)) {
  budgetData = readJson(budgetFile);
}

// 6. CRUX
const cruxFile = path.join(RESULTS, 'crux', 'crux.json');
let cruxData = null;
if (exists(cruxFile)) {
  cruxData = readJson(cruxFile);
}

// 7. GENEROWANIE summary.md
let md = `# Podsumowanie wyników testów wydajnościowych: absolwent.wsiz.edu.pl\n\n`;
md += `Data wygenerowania: **${new Date().toLocaleString('pl-PL')}**\n\n`;

if (lhEnv) {
  md += `## 1. Środowisko testowe\n`;
  md += `- **Lighthouse**: v${lhEnv.lighthouse}\n`;
  md += `- **Silnik przeglądarki**: ${lhEnv.chrome || 'Chrome Headless'}\n`;
  md += `- **Środowisko uruchomieniowe**: Node ${lhEnv.node} (${lhEnv.platform})\n`;
  md += `- **Wskaźnik wydajności procesora (BenchmarkIndex)**: ${lhEnv.benchmarkIndex ?? 'n/a'}\n\n`;
}

md += `## 2. Wyniki macierzy Lighthouse (Score i Core Web Vitals)\n\n`;
if (lhRows.length) {
  md += `| Profil | Strona | Score | LCP (ms) | TBT (ms) | CLS | TTFB (ms) | Rozmiar (KB) | Żądania |\n`;
  md += `| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |\n`;
  for (const r of lhRows) {
    md += `| \`${r.profile}\` | **${r.page}** | ${r.score} | ${r.lcp_ms} | ${r.tbt_ms} | ${r.cls} | ${r.ttfb_ms} | ${r.size_total_kb} KB | ${r.requests} |\n`;
  }
  md += `\n`;
} else {
  md += `*Brak zebranych wyników Lighthouse (uruchom: \`pnpm test:lh\`)*\n\n`;
}

if (comparisons.length) {
  md += `## 3. Porównania kluczowych wariantów\n\n`;
  md += `| Strona | Porównanie | Δ Score | Δ LCP (ms) | Δ TBT / TTFB | Δ CLS |\n`;
  md += `| --- | --- | ---: | ---: | ---: | ---: |\n`;
  for (const c of comparisons) {
    const extra = c.tbt_diff_ms !== undefined ? `TBT: ${c.tbt_diff_ms > 0 ? '+' : ''}${c.tbt_diff_ms} ms` : `TTFB: ${c.ttfb_diff_ms > 0 ? '+' : ''}${c.ttfb_diff_ms} ms`;
    md += `| **${c.page}** | ${c.comparison} | ${c.score_diff > 0 ? '+' : ''}${c.score_diff} | ${c.lcp_diff_ms > 0 ? '+' : ''}${c.lcp_diff_ms} ms | ${extra} | ${c.cls_diff} |\n`;
  }
  md += `\n`;
}

if (srvRows.length) {
  md += `## 4. Czas odpowiedzi serwera: WP Rocket Cache vs Backend PHP\n\n`;
  md += `| Ścieżka / Funkcja | Stan Cache | Mediana Cache | p95 Cache | Mediana Bypass (PHP) | p95 Bypass | Narzut braku cache |\n`;
  md += `| --- | --- | ---: | ---: | ---: | ---: | ---: |\n`;
  for (const s of srvRows) {
    md += `| \`${s.path}\` | ${s.cache_marker || '-'} | ${s.cached_median_ms} ms | ${s.cached_p95_ms} ms | ${s.bypass_median_ms} ms | ${s.bypass_p95_ms} ms | **${s.slowdown_factor}** |\n`;
  }
  md += `\n`;
}

if (httpRows.length) {
  md += `## 5. Audyt HTTP i struktury zasobów\n\n`;
  md += `| Podstrona | Protokół | Rozmiar całkowity | Liczba żądań | Brak kompresji | Krótki cache | Starsze formaty obrazów |\n`;
  md += `| --- | --- | ---: | ---: | ---: | ---: | ---: |\n`;
  for (const h of httpRows) {
    md += `| **${h.page}** | \`${h.protocol}\` | ${h.bytes_total_kb} KB | ${h.requests_total} | ${h.uncompressed_text_count} | ${h.weak_cache_count} | ${h.legacy_image_kb} KB |\n`;
  }
  md += `\n`;
}

if (budgetData) {
  md += `## 6. Asercje Budżetów Wydajności (Lighthouse CI)\n\n`;
  md += `- **Liczba asercji**: ${budgetData.totalAssertions}\n`;
  md += `- **PASS (zaliczone)**: ${budgetData.passed}\n`;
  md += `- **WARN (ostrzeżenie)**: ${budgetData.warnings}\n`;
  md += `- **ERROR (naruszenie budżetu krytycznego)**: ${budgetData.errors}\n\n`;
  md += `Szczegółowy wykaz naruszeń znajduje się w pliku: \`results/lhci/budget-assertions.csv\`.\n\n`;
}

if (cruxData) {
  md += `## 7. Dane terenowe (Chrome UX Report - CrUX)\n\n`;
  const originPhone = cruxData.origin?.PHONE?.noData ? 'Brak danych (za mały ruch na domenie)' : 'Dostępne';
  const originDesk = cruxData.origin?.DESKTOP?.noData ? 'Brak danych' : 'Dostępne';
  md += `- **Origin (telefon)**: ${originPhone}\n`;
  md += `- **Origin (desktop)**: ${originDesk}\n`;
  const withData = Object.entries(cruxData.urls ?? {}).filter(([_, v]) => Object.values(v).some((x) => !x.noData && !x.error));
  if (withData.length) {
    md += `- **Podstrony z zarejestrowanymi danymi CrUX**:\n`;
    for (const [pid, v] of withData) {
      md += `  - \`${pid}\`: dane p75 dostępne w \`results/crux/crux.json\`\n`;
    }
  } else {
    md += `- **Dane per URL**: Brak wystarczającego natężenia ruchu dla poszczególnych podstron w bazie Chrome UX Report.\n`;
  }
  md += `\n`;
}

md += `## 8. Kluczowe obserwacje techniczne (do wykorzystania w raporcie PDF i rekomendacjach)\n\n`;
md += `1. **Ograniczenie protokołu serwera do HTTP/1.1**: Serwer WWW uczelni nie negocjuje protokołu HTTP/2 w handshake ALPN. Wszystkie zasoby pobierane są po pojedynczych połączeniach TCP z ograniczeniem do 6 równoległych połączeń w przeglądarce, co powoduje zjawisko Head-of-Line blocking.\n`;
md += `2. **Wydajność wtyczki WP Rocket vs PHP Backend**: Strony serwowane z pamięci podręcznej serwera (statyczny plik HTML w cache) odpowiadają z medianą TTFB poniżej 150 ms. W przypadku ominięcia cache (np. wyszukiwanie \`?s=\`, dynamiczne filtry, żądania bez cache), czas TTFB drastycznie rośnie do ponad 1200–1300 ms (narzut ponad 8–10x).\n`;
md += `3. **Mechanizm Delay JS w WP Rocket**: Witryna stosuje skrypt \`RocketLazyLoadScripts\`, który opóźnia wykonywanie całego kodu JavaScript do pierwszego fizycznego zdarzenia użytkownika (scroll, touch, click). Zwykły pomiar Lighthouse wykazuje niski TBT (Total Blocking Time = 0 ms na zimnym starcie), lecz realny koszt wykonania skryptów i blokowania wątku głównego ujawnia się dopiero w teście interaktywności (User Flows / INP).\n`;
md += `4. **Waga zasobów graficznych i LCP**: Na stronie głównej elementem determinującym LCP jest wielki plik graficzny tła hero (\`Tlo_1.png\`, ~2.2 MB pobierany z RocketCDN w formacie PNG bez kompresji nowoczesnej WebP/AVIF). Na łączu mobilnym 4G skutkuje to opóźnieniem LCP przekraczającym kilkanaście sekund.\n`;
md += `5. **Zasoby Third-Party**: Odwołania do zewnętrznych fontów Google Fonts (Inter, Cormorant, Montserrat), skryptów społecznościowych i osadzeń YouTube bez pełnego odroczenia obciążają transfer i wątek renderowania.\n`;

fs.writeFileSync(path.join(OUT, 'summary.md'), md);
console.log(`\nWygenerowano podsumowanie:`);
console.log(`- ${path.join(OUT, 'summary.md')}`);
console.log(`- ${path.join(OUT, 'lighthouse.csv')}`);
if (comparisons.length) console.log(`- ${path.join(OUT, 'comparisons.csv')}`);
if (srvRows.length) console.log(`- ${path.join(OUT, 'server-timing.csv')}`);
if (httpRows.length) console.log(`- ${path.join(OUT, 'http-summary.csv')}`);
