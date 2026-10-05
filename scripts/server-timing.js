// Czas odpowiedzi serwera: cache WP Rocket vs ominięcie cache (PHP/MySQL).
// Użycie: node scripts/server-timing.js [--n=10] [--pause=2000]
import https from 'node:https';
import path from 'node:path';
import { pages, url, BASE_URL } from '../config/pages.js';
import { RESULTS, args, sleep, writeCsv, writeJson } from './lib/fs.js';
import { summarize, percentile, round } from './lib/stats.js';

const N = Number(args.n ?? 10);
const PAUSE = Number(args.pause ?? 2000);

// Jedno żądanie z rozbiciem na fazy (ms). Pobiera sam HTML.
function timedGet(target) {
  return new Promise((resolve, reject) => {
    const t0 = process.hrtime.bigint();
    const ms = () => Number(process.hrtime.bigint() - t0) / 1e6;
    const t = {};
    const req = https.get(
      target,
      { headers: { 'Accept-Encoding': 'gzip', 'User-Agent': 'WSIZ-perf-test/1.0 (projekt studencki)' }, agent: false },
      (res) => {
        t.ttfb = ms();
        let size = 0;
        let head = '';
        res.on('data', (c) => {
          size += c.length;
          if (head.length < 4096 && res.headers['content-encoding'] !== 'gzip') head += c.toString('utf8');
        });
        res.on('end', () => {
          t.total = ms();
          resolve({ status: res.statusCode, size, encoding: res.headers['content-encoding'] ?? 'none', http: res.httpVersion, ...t });
        });
      },
    );
    req.on('socket', (s) => {
      s.on('lookup', () => (t.dns = ms()));
      s.on('connect', () => (t.tcp = ms()));
      s.on('secureConnect', () => (t.tls = ms()));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
  });
}

// Czy HTML pochodzi z cache WP Rocket (komentarz "Debug: cached@" na końcu dokumentu)?
function fetchHtmlTail(target) {
  return new Promise((resolve, reject) => {
    https
      .get(target, { headers: { 'User-Agent': 'WSIZ-perf-test/1.0 (projekt studencki)' } }, (res) => {
        let buf = '';
        res.on('data', (c) => (buf += c));
        res.on('end', () => resolve(buf.slice(-400)));
      })
      .on('error', reject);
  });
}

const targets = [
  ...pages.map((p) => ({ id: p.id, path: p.path })),
  { id: 'search', path: '/?s=absolwent' },
  { id: 'wp-json-posts', path: '/wp-json/wp/v2/posts' },
];

const rows = [];
const summary = [];

for (const t of targets) {
  const base = BASE_URL + t.path;
  const isDynamic = t.id === 'search' || t.id === 'wp-json-posts';
  const cached = [];
  const bypass = [];
  console.log(`\n${t.id}`);

  for (let i = 0; i < N; i++) {
    try {
      if (!isDynamic) {
        const r = await timedGet(base);
        cached.push(r.ttfb);
        rows.push({ page: t.id, variant: 'cached', i, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? round(v, 1) : v])) });
        await sleep(PAUSE);
      }
      const bust = `${base}${base.includes('?') ? '&' : '?'}nocache=${Date.now()}${i}`;
      const r2 = await timedGet(bust);
      bypass.push(r2.ttfb);
      rows.push({ page: t.id, variant: isDynamic ? 'dynamic' : 'bypass', i, ...Object.fromEntries(Object.entries(r2).map(([k, v]) => [k, typeof v === 'number' ? round(v, 1) : v])) });
    } catch (e) {
      console.warn(`  ! ${e.message}`);
    }
    await sleep(PAUSE);
  }

  let cacheHeader = null;
  if (!isDynamic) {
    const tail = await fetchHtmlTail(base).catch(() => '');
    cacheHeader = /Debug: cached@/.test(tail) ? 'HIT (WP Rocket)' : 'brak znacznika cache';
  }
  const fmt = (arr) => ({ ...summarize(arr), p90: percentile(arr, 90), p95: percentile(arr, 95) });
  const s = {
    page: t.id,
    path: t.path,
    cacheMarker: cacheHeader,
    cached: cached.length ? fmt(cached) : null,
    bypass: bypass.length ? fmt(bypass) : null,
  };
  if (s.cached && s.bypass) s.slowdownFactor = round(s.bypass.median / s.cached.median, 1);
  summary.push(s);
  console.log(
    `  cached median=${s.cached ? round(s.cached.median) : '-'}ms  bypass/dynamic median=${s.bypass ? round(s.bypass.median) : '-'}ms` +
      (s.slowdownFactor ? `  (x${s.slowdownFactor})` : ''),
  );
}

writeCsv(path.join(RESULTS, 'server', 'timing.csv'), rows);
writeJson(path.join(RESULTS, 'server', 'summary.json'), { date: new Date().toISOString(), requestsPerVariant: N, pauseMs: PAUSE, rows: summary });
console.log('\nZapisano results/server/{timing.csv,summary.json}');
