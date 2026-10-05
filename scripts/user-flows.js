// User flows (Puppeteer + Lighthouse startFlow): pomiary interaktywności i INP
// Użycie: node scripts/user-flows.js [--profile=mobile-4g|desktop] [--flow=first-visit,search]
import path from 'node:path';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { startFlow } from 'lighthouse';
import { BASE_URL } from '../config/pages.js';
import { chromePath, CHROME_FLAGS } from './lib/chrome.js';
import { RESULTS, args, ensureDir, sleep, writeJson } from './lib/fs.js';

const OUT = path.join(RESULTS, 'flows');
ensureDir(OUT);

const PROFILES = {
  'mobile-4g': {
    name: 'mobile-4g',
    viewport: { width: 412, height: 823, isMobile: true, hasTouch: true },
    configContext: {
      settingsOverrides: {
        formFactor: 'mobile',
        screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
        throttlingMethod: 'simulate',
        throttling: { rttMs: 150, throughputKbps: 1638.4, cpuSlowdownMultiplier: 4 },
      },
    },
  },
  desktop: {
    name: 'desktop',
    viewport: { width: 1350, height: 940, isMobile: false, hasTouch: false },
    configContext: {
      settingsOverrides: {
        formFactor: 'desktop',
        screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
        throttlingMethod: 'simulate',
        throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 },
      },
    },
  },
};

const selProfiles = args.profile ? [PROFILES[args.profile]].filter(Boolean) : [PROFILES['mobile-4g'], PROFILES['desktop']];
const filterFlow = args.flow ? args.flow.split(',') : null;

async function runFlowFirstVisit(tab, flow, prof) {
  // 1. Nawigacja początkowa
  await flow.navigate(BASE_URL, { stepName: '1. Załadowanie strony głównej (cold start)' });

  // 2. Interakcja: Akceptacja Cookie + Otwarcie Menu + Przewinięcie (odpalenie opóźnionego JS)
  await flow.startTimespan({ stepName: '2. Interakcja: Cookie Notice, Menu, Scroll' });

  // Akceptacja cookie
  try {
    const cookieBtn = await tab.waitForSelector('#cn-accept-cookie', { timeout: 3000 });
    if (cookieBtn) await cookieBtn.click();
  } catch {}

  // Otwarcie menu mobilnego (jeśli na mobile) lub rozszerzonego
  try {
    const menuBtn = await tab.$('#rmp_menu_trigger-360, .rmp_menu_trigger, .navbar-toggler');
    if (menuBtn && prof.name.startsWith('mobile')) {
      await menuBtn.click();
      await sleep(500);
      await menuBtn.click(); // zamknij z powrotem
    }
  } catch {}

  // Scroll w dół i powrót
  await tab.evaluate(async () => {
    window.scrollBy({ top: 800, behavior: 'smooth' });
    await new Promise((r) => setTimeout(r, 600));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await new Promise((r) => setTimeout(r, 400));
  });

  await sleep(1000);
  await flow.endTimespan();
}

async function runFlowSearch(tab, flow) {
  // 1. Wejście na stronę
  await flow.navigate(BASE_URL, { stepName: '1. Wejście na stronę główną' });

  // 2. Interakcja: wyszukanie hasła
  await flow.startTimespan({ stepName: '2. Wpisanie zapytania i submit wyszukiwarki' });

  // Jeśli wyszukiwarka jest ukryta za ikoną lupy, kliknij
  try {
    const toggle = await tab.$('.site-search-toggle');
    if (toggle && await toggle.isIntersectingViewport()) {
      await toggle.click();
      await sleep(300);
    }
  } catch {}

  const input = await tab.$('input[name="s"]');
  if (input) {
    await input.focus();
    await input.type('absolwent', { delay: 40 });
    await sleep(200);
  }

  // Wciśnięcie Enter w wyszukiwarce lub klik submit
  const submitBtn = await tab.$('.searchform-submit, button[type="submit"]');
  if (submitBtn && await submitBtn.isIntersectingViewport()) {
    await Promise.all([
      tab.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
      submitBtn.click(),
    ]);
  } else if (input) {
    await Promise.all([
      tab.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
      input.press('Enter'),
    ]);
  }

  await sleep(1000);
  await flow.endTimespan();
}

async function runFlowDiscounts(tab, flow) {
  // 1. Nawigacja do programów rabatowych
  await flow.navigate(`${BASE_URL}/programy-rabatowe/`, { stepName: '1. Otwarcie podstrony programów rabatowych' });

  // 2. Interakcja z filtrem Toolset
  await flow.startTimespan({ stepName: '2. Zmiana filtra kategorii i pobranie wyników' });

  const select = await tab.$('select#wpv-wpcf-kategoria-v2, select[name="wpv-wpcf-kategoria"]');
  if (select) {
    // Wybierz inną opcję niż domyślna
    const options = await select.$$eval('option', (opts) => opts.map((o) => o.value).filter(Boolean));
    if (options.length > 0) {
      await select.select(options[0]);
      await sleep(400);
    }
  }

  const submit = await tab.$('input.js-wpv-submit-trigger, input[name="wpv_filter_submit"]');
  if (submit) {
    await submit.click();
    await sleep(1500);
  }

  await flow.endTimespan();
}

async function runFlowGallery(tab, flow) {
  // 1. Nawigacja do galerii zdjęć
  await flow.navigate(`${BASE_URL}/galeria-zdjec/`, { stepName: '1. Otwarcie galerii zdjęć' });

  // 2. Przewijanie i wyzwalanie Lazy-Loading
  await flow.startTimespan({ stepName: '2. Przewijanie galerii i ładowanie obrazów lazy' });

  await tab.evaluate(async () => {
    for (let i = 0; i < 4; i++) {
      window.scrollBy({ top: 600, behavior: 'smooth' });
      await new Promise((r) => setTimeout(r, 500));
    }
  });

  await sleep(1000);
  await flow.endTimespan();
}

async function runFlowInternalNav(tab, flow) {
  // 1. Start ze strony głównej
  await flow.navigate(BASE_URL, { stepName: '1. Strona główna' });

  // 2. Przejście do Aktualności
  await flow.startTimespan({ stepName: '2. Kliknięcie linku Aktualności w menu' });
  const newsLink = await tab.$('a[href*="/aktualnosci/"]');
  if (newsLink) {
    await Promise.all([
      tab.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
      newsLink.click(),
    ]);
  } else {
    await tab.goto(`${BASE_URL}/aktualnosci/`, { waitUntil: 'networkidle2' });
  }
  await sleep(1000);
  await flow.endTimespan();

  // 3. Przejście do pierwszego artykułu
  await flow.startTimespan({ stepName: '3. Otwarcie pierwszego artykułu (warm cache)' });
  const firstPost = await tab.$('.entry-title a, article a[href*="/aktualnosci/"]');
  if (firstPost) {
    await Promise.all([
      tab.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
      firstPost.click(),
    ]);
  }
  await sleep(1000);
  await flow.endTimespan();
}

const FLOWS = [
  { id: 'first-visit', name: 'Pierwsza wizyta i interakcja', fn: runFlowFirstVisit },
  { id: 'search', name: 'Wyszukiwarka', fn: runFlowSearch },
  { id: 'discounts', name: 'Filtrowanie rabatów', fn: runFlowDiscounts },
  { id: 'gallery', name: 'Przeglądanie galerii zdjęć', fn: runFlowGallery },
  { id: 'internal-nav', name: 'Nawigacja wewnętrzna', fn: runFlowInternalNav },
];

for (const prof of selProfiles) {
  const profDir = path.join(OUT, prof.name);
  ensureDir(profDir);

  for (const f of FLOWS) {
    if (filterFlow && !filterFlow.includes(f.id)) continue;
    console.log(`\nFlow: ${prof.name} -> ${f.name} (${f.id})`);

    const browser = await puppeteer.launch({
      executablePath: chromePath(),
      headless: 'new',
      args: CHROME_FLAGS,
      defaultViewport: prof.viewport,
    });

    try {
      const tab = await browser.newPage();
      await tab.setViewport(prof.viewport);

      const flow = await startFlow(tab, {
        name: `${f.name} (${prof.name})`,
        configContext: prof.configContext,
      });

      await f.fn(tab, flow, prof);

      const html = await flow.generateReport();
      const flowResult = await flow.createFlowResult();

      fs.writeFileSync(path.join(profDir, `${f.id}.report.html`), html);

      // Zapisujemy wyciąg kroków i metryk (INP, CLS, LCP, TBT)
      const stepsSummary = flowResult.steps.map((st) => {
        const a = st.lhr.audits;
        return {
          stepName: st.name,
          mode: st.lhr.gatherMode,
          score: st.lhr.categories?.performance?.score ?? null,
          lcp: a['largest-contentful-paint']?.numericValue ?? null,
          cls: a['cumulative-layout-shift']?.numericValue ?? null,
          tbt: a['total-blocking-time']?.numericValue ?? null,
          inp: a['interaction-to-next-paint']?.numericValue ?? null,
        };
      });

      writeJson(path.join(profDir, `${f.id}.summary.json`), {
        flow: f.id,
        name: f.name,
        profile: prof.name,
        date: new Date().toISOString(),
        steps: stepsSummary,
      });

      console.log(`  Kroki flow:`);
      for (const st of stepsSummary) {
        console.log(`    - [${st.mode}] ${st.stepName}: score=${st.score ? Math.round(st.score * 100) : '-'} LCP=${st.lcp ? Math.round(st.lcp) + 'ms' : '-'} TBT=${st.tbt ? Math.round(st.tbt) + 'ms' : '-'} INP=${st.inp ? Math.round(st.inp) + 'ms' : '-'}`);
      }
    } catch (e) {
      console.warn(`  ! Błąd podczas flow ${f.id}:`, e.message);
    } finally {
      await browser.close();
      await sleep(2000);
    }
  }
}

console.log('\nZakończono user-flows. Wyniki zapisane w results/flows/');
