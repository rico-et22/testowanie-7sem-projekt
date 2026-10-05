// Audyt HTTP/zasobów: HAR + analiza protokołów, kompresji, cache, obrazów, third-party.
// Użycie: node scripts/http-audit.js [--pages=home,gallery]
import path from 'node:path';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { harFromMessages } from 'chrome-har';
import { pages, url } from '../config/pages.js';
import { chromePath, CHROME_FLAGS } from './lib/chrome.js';
import { RESULTS, args, ensureDir, sleep, writeCsv, writeJson } from './lib/fs.js';

const OUT = path.join(RESULTS, 'http');
ensureDir(OUT);
const selPages = args.pages ? pages.filter((p) => args.pages.split(',').includes(p.id)) : pages;
const DAY = 86400;
const TEXT_TYPES = new Set(['Document', 'Stylesheet', 'Script', 'XHR', 'Fetch']);
const STATIC_TYPES = new Set(['Stylesheet', 'Script', 'Image', 'Font']);

const firstParty = (host) => host === 'absolwent.wsiz.edu.pl' || host.endsWith('.wsiz.edu.pl');
const isCdn = (host) => host.endsWith('rocketcdn.me');

function cacheTtl(h) {
  const cc = h['cache-control'];
  if (cc) {
    const m = /max-age=(\d+)/i.exec(cc);
    if (m) return Number(m[1]);
    if (/no-store|no-cache/i.test(cc)) return 0;
  }
  if (h.expires) {
    const t = (Date.parse(h.expires) - Date.now()) / 1000;
    if (!Number.isNaN(t)) return Math.max(0, Math.round(t));
  }
  return null; // brak informacji o cache
}

async function auditPage(browser, page) {
  const tab = await browser.newPage();
  await tab.setViewport({ width: 1350, height: 940 });
  const cdp = await tab.createCDPSession();
  const messages = [];
  const reqs = new Map();

  await cdp.send('Network.enable');
  await cdp.send('Page.enable');
  for (const ev of [
    'Page.frameStartedLoading', 'Page.frameNavigated', 'Page.loadEventFired', 'Page.domContentEventFired',
    'Network.requestWillBeSent', 'Network.requestWillBeSentExtraInfo', 'Network.responseReceived',
    'Network.responseReceivedExtraInfo', 'Network.dataReceived', 'Network.loadingFinished', 'Network.loadingFailed',
  ]) {
    cdp.on(ev, (params) => messages.push({ method: ev, params }));
  }
  cdp.on('Network.responseReceived', (e) => {
    const u = new URL(e.response.url);
    reqs.set(e.requestId, {
      url: e.response.url,
      host: u.hostname,
      type: e.type,
      status: e.response.status,
      mime: e.response.mimeType,
      protocol: e.response.protocol ?? 'unknown',
      headers: Object.fromEntries(Object.entries(e.response.headers).map(([k, v]) => [k.toLowerCase(), v])),
      encoded: 0,
      decoded: 0,
      fromCache: e.response.fromDiskCache || e.response.fromServiceWorker || false,
    });
  });
  cdp.on('Network.dataReceived', (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.decoded += e.dataLength;
  });
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.encoded = e.encodedDataLength;
  });

  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true }); // zimny start
  await tab.goto(url(page), { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(1000);
  const atLoad = snapshot(reqs);

  // przewinięcie całej strony, żeby załadować zasoby lazy
  await tab.evaluate(async () => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 250));
    }
    window.scrollTo(0, 0);
  });
  await tab.waitForNetworkIdle({ idleTime: 1500, timeout: 20000 }).catch(() => {});
  const afterScroll = snapshot(reqs);

  const imgs = await tab.evaluate(() =>
    [...document.images]
      .filter((i) => i.currentSrc && i.clientWidth > 0)
      .map((i) => ({ src: i.currentSrc, natural: [i.naturalWidth, i.naturalHeight], shown: [i.clientWidth, i.clientHeight] })),
  );

  const har = harFromMessages(messages, { includeTextFromResponseBody: false });
  fs.writeFileSync(path.join(OUT, `${page.id}.har`), JSON.stringify(har));
  await tab.close();

  return analyze(page, [...reqs.values()], imgs, atLoad, afterScroll);
}

function snapshot(reqs) {
  const all = [...reqs.values()];
  return { requests: all.length, bytes: all.reduce((s, r) => s + r.encoded, 0) };
}

function analyze(page, all, imgs, atLoad, afterScroll) {
  const doc = all.find((r) => r.type === 'Document' && r.url.replace(/\/$/, '') === url(page).replace(/\/$/, '')) ?? all.find((r) => r.type === 'Document');

  const protocols = {};
  for (const r of all) {
    protocols[r.host] ??= {};
    protocols[r.host][r.protocol] = (protocols[r.host][r.protocol] ?? 0) + 1;
  }

  const uncompressed = all
    .filter((r) => TEXT_TYPES.has(r.type) && r.decoded > 1024 && !r.headers['content-encoding'])
    .map((r) => ({ url: r.url, type: r.type, bytes: r.decoded }));

  const weakCache = all
    .filter((r) => STATIC_TYPES.has(r.type) && r.status === 200)
    .map((r) => ({ url: r.url, type: r.type, ttlDays: cacheTtl(r.headers) === null ? null : +(cacheTtl(r.headers) / DAY).toFixed(1), bytes: r.encoded }))
    .filter((r) => r.ttlDays === null || r.ttlDays < 30);

  const byType = {};
  for (const r of all) {
    byType[r.type] ??= { count: 0, bytes: 0 };
    byType[r.type].count++;
    byType[r.type].bytes += r.encoded;
  }

  const domains = {};
  for (const r of all) {
    const cls = firstParty(r.host) ? 'first-party' : isCdn(r.host) ? 'cdn' : 'third-party';
    domains[r.host] ??= { class: cls, count: 0, bytes: 0 };
    domains[r.host].count++;
    domains[r.host].bytes += r.encoded;
  }

  const formats = {};
  for (const r of all.filter((r) => r.type === 'Image')) {
    const f = (r.mime || 'unknown').replace('image/', '');
    formats[f] ??= { count: 0, bytes: 0 };
    formats[f].count++;
    formats[f].bytes += r.encoded;
  }
  const legacyImgBytes = all.filter((r) => r.type === 'Image' && /png|jpeg|gif/.test(r.mime)).reduce((s, r) => s + r.encoded, 0);

  const oversized = imgs
    .filter((i) => i.natural[0] > i.shown[0] * 2 && i.natural[0] > 600)
    .map((i) => ({ src: i.src, natural: i.natural.join('x'), shown: i.shown.join('x'), ratio: +(i.natural[0] / i.shown[0]).toFixed(1) }));

  const h = doc?.headers ?? {};
  const securityHeaders = Object.fromEntries(
    ['strict-transport-security', 'content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cache-control', 'content-encoding', 'vary'].map((k) => [k, h[k] ?? null]),
  );

  return {
    page: page.id,
    url: url(page),
    documentProtocol: doc?.protocol,
    totals: { atLoad, afterScroll, requests: all.length, bytes: all.reduce((s, r) => s + r.encoded, 0) },
    byType,
    protocols,
    domains,
    imageFormats: formats,
    legacyImageBytes: legacyImgBytes,
    topHeaviest: [...all].sort((a, b) => b.encoded - a.encoded).slice(0, 10).map((r) => ({ url: r.url, type: r.type, bytes: r.encoded, protocol: r.protocol })),
    uncompressedText: uncompressed,
    weakCache: weakCache,
    oversizedImages: oversized,
    documentHeaders: securityHeaders,
    resources: all.map((r) => ({ page: page.id, url: r.url, host: r.host, type: r.type, status: r.status, mime: r.mime, protocol: r.protocol, encodedBytes: r.encoded, decodedBytes: r.decoded, contentEncoding: r.headers['content-encoding'] ?? '', cacheControl: r.headers['cache-control'] ?? '' })),
  };
}

const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'new', args: CHROME_FLAGS });
const audits = [];
try {
  for (const p of selPages) {
    console.log(`Audyt: ${p.id}`);
    try {
      const a = await auditPage(browser, p);
      audits.push(a);
      console.log(`  ${a.documentProtocol}, ${a.totals.requests} żądań, ${(a.totals.bytes / 1024).toFixed(0)} KB, bez kompresji: ${a.uncompressedText.length}, słaby cache: ${a.weakCache.length}`);
    } catch (e) {
      console.warn(`  ! ${p.id}: ${e.message}`);
    }
    await sleep(3000);
  }
} finally {
  await browser.close();
}

writeCsv(path.join(OUT, 'resources.csv'), audits.flatMap((a) => a.resources));
writeJson(path.join(OUT, 'audit.json'), { date: new Date().toISOString(), pages: audits.map(({ resources, ...rest }) => rest) });
console.log('Zapisano results/http/{audit.json,resources.csv,*.har}');
