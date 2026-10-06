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
    protocol_mix: Object.entries(Object.values(p.protocols ?? {}).reduce((acc, byProto) => {
      for (const [k, v] of Object.entries(byProto)) acc[k] = (acc[k] ?? 0) + v;
      return acc;
    }, {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ×${v}`).join(', '),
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
  md += `| Podstrona | Protokół dokumentu HTML | Żądania wg protokołu (wszystkie zasoby) | Rozmiar całkowity | Liczba żądań | Brak kompresji | Krótki cache | Starsze formaty obrazów |\n`;
  md += `| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |\n`;
  for (const h of httpRows) {
    md += `| **${h.page}** | \`${h.protocol}\` | ${h.protocol_mix} | ${h.bytes_total_kb} KB | ${h.requests_total} | ${h.uncompressed_text_count} | ${h.weak_cache_count} | ${h.legacy_image_kb} KB |\n`;
  }
  md += `\n> „Protokół dokumentu HTML” dotyczy tylko dokumentu głównego. Starsze formaty obrazów (PNG/JPEG/GIF) na stronie głównej idą z RocketCDN po HTTP/2, a na pozostałych podstronach z origin po HTTP/1.1.\n`;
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
md += `1. **HTTP/1.1 na origin, HTTP/2–3 tylko na zasobach zewnętrznych**: Dokumenty HTML i zasoby z domeny \`absolwent.wsiz.edu.pl\` (skrypty, obrazy podstron) są serwowane po HTTP/1.1 (limit ~6 równoległych połączeń TCP, ryzyko Head-of-Line blocking przy 30–85 żądaniach). Zasoby z RocketCDN (obrazy strony głównej) działają po HTTP/2, a Google Fonts po HTTP/3. Włączenie HTTP/2 na serwerze uczelni lub przeniesienie całych zasobów statycznych na CDN poprawiłoby ładowanie podstron.\n`;
md += `2. **WP Rocket vs PHP Backend**: Strony z cache WP Rocket odpowiadają z medianą TTFB ok. 100–130 ms. Po ominięciu cache (\`?nocache=\`, wyszukiwarka \`?s=\`, REST API \`/wp-json/\`) mediana TTFB rośnie do ok. 1100–1700 ms, czyli ok. 11–17x wolniej. Uwaga: pierwsze żądanie do strony głównej po wygaśnięciu cache bywa wolne (p95 = ok. 1650 ms; w części przebiegów Lighthouse TTFB strony głównej wynosił ok. 1450–1560 ms), co wskazuje na okresowe wygasanie/przebudowę cache.\n`;
md += `3. **Mechanizm Delay JS w WP Rocket**: Witryna stosuje \`RocketLazyLoadScripts\`, który odracza wykonanie JavaScriptu do pierwszej interakcji. W Lighthouse TBT wynosi 0 ms (także w User Flows), a INP w testach interakcji jest bardzo dobry (ok. 12–40 ms, próg "good" to 200 ms). Zgodnie z danymi, Delay JS nie powoduje więc w testowanych scenariuszach problemów z interaktywnością; zaletą jest brak blokowania wątku głównego przy ładowaniu (czas wykonania skryptów ok. 20–120 ms).\n`;
md += `4. **Waga obrazów tła i LCP**: Elementem LCP na stronie głównej oraz na listach (aktualności, sukcesy, rabaty, galeria) jest kontener \`div.full-bg\` z obrazem tła w CSS (\`Tlo_1.png\` ok. 2,3 MB na stronie głównej, \`Tlo_4.png\` ok. 1,7 MB na liście aktualności itd.), wszystko w PNG bez WebP/AVIF. Przy profilu mobile-4g daje to LCP ok. 12–16 s (30–39 s przy 3G). Strony z tekstowym LCP (news-post, success-item) osiągają 2–4 s. Po ciepłym cache LCP spada do ok. 0,1–3 s.\n`;
md += `5. **Zasoby Third-Party**: Jedynym zewnętrznym dostawcą poza RocketCDN są Google Fonts (ok. 200–340 KB fontów woff2, łącznie 33 żądania we wszystkich podstronach). W zarejestrowanych HAR nie stwierdzono skryptów społecznościowych, analitycznych ani osadzeń YouTube; blocking time third-party wynosi 0 ms.\n`;
md += `6. **Zachowanie przy przewijaniu (lazy load)**: Po scrollu strona główna pobiera ok. 6,9 MB w 55 żądaniach wobec ok. 2,9 MB w 44 żądaniach przy załadowaniu, a profile nocache (omijające optymalizacje) pobierają do 8,6 MB i ok. 90–125 żądań.\n`;
md += `7. **Uwaga metodologiczna**: W User Flows profil "desktop" daje LCP ok. 12–16 s, wyraźnie więcej niż w macierzy Lighthouse (ok. 2–4 s), co wymaga weryfikacji konfiguracji throttlingu we flows (wyniki INP/TBT z flows pozostają miarodajne).\n`;

md += `\n## 9. Rekomendacje (wg priorytetu wpływu na wydajność)\n\n`;
md += `| # | Rekomendacja | Problem w danych | Oczekiwany efekt |\n`;
md += `| --- | --- | --- | --- |\n`;
md += `| 1 | **Konwersja obrazów tła (\`Tlo_1..6.png\`) do WebP/AVIF** i zmniejszenie wymiarów (docelowo < 200 KB) | LCP 12–16 s (4G), 30–39 s (3G); tła 1,7–2,5 MB w PNG | Największy zysk: LCP strony głównej i list poniżej ok. 2,5–4 s na 4G |\n`;
md += `| 2 | **Priorytetyzacja elementu LCP**: preload obrazu tła (\`<link rel="preload" as="image" fetchpriority="high">\`) i wyłączenie lazy-load tła dla pierwszego ekranu | LCP to \`div.full-bg\` z tłem CSS, wykrywane późno (resource load delay ok. 110 ms) | Skrócenie opóźnienia startu pobierania LCP |\n`;
md += `| 3 | **Włączenie HTTP/2 (lub HTTP/3)** na serwerze uczelni albo **objęcie RocketCDN wszystkich podstron** (obecnie CDN obsługuje obrazy tylko strony głównej) | Dokument i zasoby z origin po HTTP/1.1 (podstrony: 30–85 żądań); obrazy podstron (do ok. 2,8 MB) nie idą przez CDN | Lepsze równoległe pobieranie, krótsze ładowanie podstron |\n`;
md += `| 4 | **Cache preload i dłuższy czas życia cache w WP Rocket**; wyłączenie z unieważniania często odwiedzanych stron | TTFB bez cache 1100–1700 ms (11–17x); p95 strony głównej ok. 1650 ms | Stabilny TTFB ok. 100–130 ms także po wygaśnięciu cache |\n`;
md += `| 5 | **Cache dla wyszukiwarki i REST API** (np. cache obiektowy Redis/Memcached, cache zapytań Toolset) | \`?s=\` i \`/wp-json/\` zawsze omijają cache: ok. 1100–1150 ms | Szybsze dynamiczne odpowiedzi |\n`;
md += `| 6 | **Responsywne obrazy** (\`srcset\`/\`sizes\`) i lazy-load poza pierwszym ekranem | Strona główna: ok. 6,9 MB po scrollu; listy 2–3,4 MB | Mniejszy transfer, szczególnie na mobile |\n`;
md += `| 7 | **Optymalizacja fontów Google Fonts**: hosting lokalny, \`font-display: swap\`, ograniczenie liczby krojów/wag | 33 żądania fontów, ok. 200–340 KB na stronę | Mniej zewnętrznych połączeń, szybszy tekst |\n`;
md += `| 8 | **Wydłużenie cache-control dla zasobów z origin** | Krótki cache dla 12–80 zasobów na podstronę (sekcja 5) | Szybsze ponowne odwiedziny |\n`;
md += `| 9 | **Zachowanie Delay JS** w obecnej konfiguracji | TBT 0 ms, INP 12–40 ms | Brak zmian; nie jest wąskim gardłem |\n`;
md += `| 10 | **Monitoring ciągły** (CrUX/RUM, Lighthouse CI z budżetami z \`config/budgets.js\`) | Brak danych CrUX dla origin; 8 naruszeń budżetów krytycznych | Wykrywanie regresji po wdrożeniu poprawek |\n`;

fs.writeFileSync(path.join(OUT, 'summary.md'), md);
console.log(`\nWygenerowano podsumowanie:`);
console.log(`- ${path.join(OUT, 'summary.md')}`);
console.log(`- ${path.join(OUT, 'lighthouse.csv')}`);
if (comparisons.length) console.log(`- ${path.join(OUT, 'comparisons.csv')}`);
if (srvRows.length) console.log(`- ${path.join(OUT, 'server-timing.csv')}`);
if (httpRows.length) console.log(`- ${path.join(OUT, 'http-summary.csv')}`);
