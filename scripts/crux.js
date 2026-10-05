// Dane terenowe (CrUX): origin i wybrane URL-e, telefon/desktop + historia origin.
// Wymaga CRUX_API_KEY w .env. Bez klucza: ostrzeżenie i wyjście bez błędu.
import 'dotenv/config';
import path from 'node:path';
import { pages, url, BASE_URL } from '../config/pages.js';
import { RESULTS, sleep, writeJson } from './lib/fs.js';

const KEY = process.env.CRUX_API_KEY;
if (!KEY) {
  console.warn('Brak CRUX_API_KEY w .env: pomijam test CrUX.');
  process.exit(0);
}

const API = 'https://chromeuxreport.googleapis.com/v1';
const METRICS = [
  'largest_contentful_paint',
  'interaction_to_next_paint',
  'cumulative_layout_shift',
  'first_contentful_paint',
  'experimental_time_to_first_byte',
];

async function post(endpoint, body) {
  const res = await fetch(`${API}/${endpoint}?key=${KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (res.status === 404) return { noData: true, message: json.error?.message };
  if (!res.ok) throw new Error(`${res.status}: ${json.error?.message}`);
  return json;
}

const simplify = (rec) => {
  if (rec.noData) return rec;
  const out = { period: rec.record.collectionPeriod, metrics: {} };
  for (const [name, m] of Object.entries(rec.record.metrics ?? {})) {
    out.metrics[name] = {
      p75: m.percentiles?.p75,
      good: m.histogram?.[0]?.density,
      needsImprovement: m.histogram?.[1]?.density,
      poor: m.histogram?.[2]?.density,
    };
  }
  return out;
};

const results = { date: new Date().toISOString(), origin: {}, urls: {}, history: {} };
const forms = ['PHONE', 'DESKTOP'];

for (const ff of forms) {
  const body = { origin: BASE_URL, formFactor: ff, metrics: METRICS };
  try {
    results.origin[ff] = simplify(await post('records:queryRecord', body));
    console.log(`origin ${ff}:`, results.origin[ff].noData ? 'brak danych' : 'OK');
  } catch (e) {
    console.warn(`origin ${ff}: ${e.message}`);
    results.origin[ff] = { error: e.message };
  }
  try {
    const h = await post('records:queryHistoryRecord', { origin: BASE_URL, formFactor: ff, metrics: METRICS });
    results.history[ff] = h.noData
      ? h
      : {
          periods: h.record.collectionPeriods,
          series: Object.fromEntries(
            Object.entries(h.record.metrics ?? {}).map(([k, v]) => [k, v.percentilesTimeseries?.p75s]),
          ),
        };
  } catch (e) {
    results.history[ff] = { error: e.message };
  }
  await sleep(300);
}

for (const p of pages) {
  results.urls[p.id] = {};
  for (const ff of forms) {
    try {
      results.urls[p.id][ff] = simplify(await post('records:queryRecord', { url: url(p), formFactor: ff, metrics: METRICS }));
    } catch (e) {
      results.urls[p.id][ff] = { error: e.message };
    }
    await sleep(300);
  }
  const has = Object.values(results.urls[p.id]).some((r) => !r.noData && !r.error);
  console.log(`${p.id}: ${has ? 'są dane' : 'brak danych'}`);
}

writeJson(path.join(RESULTS, 'crux', 'crux.json'), results);
console.log('Zapisano results/crux/crux.json');
