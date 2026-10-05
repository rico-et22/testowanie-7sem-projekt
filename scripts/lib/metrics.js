// Wyciąganie metryk z wyniku Lighthouse (lhr).
const num = (lhr, id) => lhr.audits[id]?.numericValue ?? null;

export function extractMetrics(lhr) {
  const a = lhr.audits;
  const items = a['resource-summary']?.details?.items ?? [];
  const bytes = (t) => items.find((i) => i.resourceType === t)?.transferSize ?? 0;
  const count = (t) => items.find((i) => i.resourceType === t)?.requestCount ?? 0;
  const thirdParty = a['third-party-summary']?.details?.items ?? [];
  const lcpEl = a['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node;

  return {
    score: lhr.categories.performance?.score ?? null,
    fcp: num(lhr, 'first-contentful-paint'),
    lcp: num(lhr, 'largest-contentful-paint'),
    tbt: num(lhr, 'total-blocking-time'),
    cls: num(lhr, 'cumulative-layout-shift'),
    si: num(lhr, 'speed-index'),
    tti: num(lhr, 'interactive'),
    ttfb: num(lhr, 'server-response-time'),
    requests: count('total'),
    bytesTotal: bytes('total'),
    bytesScript: bytes('script'),
    bytesImage: bytes('image'),
    bytesFont: bytes('font'),
    bytesStylesheet: bytes('stylesheet'),
    bytesDocument: bytes('document'),
    bytesThirdParty: bytes('third-party'),
    thirdPartyEntities: thirdParty.length,
    unusedJsBytes: a['unused-javascript']?.details?.overallSavingsBytes ?? 0,
    unusedCssBytes: a['unused-css-rules']?.details?.overallSavingsBytes ?? 0,
    renderBlockingMs: a['render-blocking-resources']?.details?.overallSavingsMs ?? 0,
    imageSavingsBytes:
      (a['uses-responsive-images']?.details?.overallSavingsBytes ?? 0) +
      (a['modern-image-formats']?.details?.overallSavingsBytes ?? 0) +
      (a['uses-optimized-images']?.details?.overallSavingsBytes ?? 0),
    lcpElement: lcpEl?.snippet ?? null,
    finalUrl: lhr.finalDisplayedUrl ?? lhr.finalUrl,
    runWarnings: (lhr.runWarnings ?? []).join(' | ') || null,
  };
}

export const METRIC_KEYS = ['score', 'fcp', 'lcp', 'tbt', 'cls', 'si', 'tti', 'ttfb', 'requests', 'bytesTotal', 'bytesScript', 'bytesImage', 'bytesFont', 'bytesStylesheet', 'bytesThirdParty', 'unusedJsBytes', 'unusedCssBytes', 'renderBlockingMs', 'imageSavingsBytes'];
