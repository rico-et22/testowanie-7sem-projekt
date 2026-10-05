// Wspólne progi: Core Web Vitals "good" + budżety zasobów.
// Wartości czasowe w ms, rozmiary w bajtach.
const KB = 1024;

export const budgets = {
  // metryki (audit id → { max, level })
  metrics: {
    'largest-contentful-paint': { max: 2500, warnMax: 4000, label: 'LCP' },
    'first-contentful-paint': { max: 1800, warnMax: 3000, label: 'FCP' },
    'total-blocking-time': { max: 200, warnMax: 600, label: 'TBT' },
    'cumulative-layout-shift': { max: 0.1, warnMax: 0.25, label: 'CLS' },
    'speed-index': { max: 3400, warnMax: 5800, label: 'Speed Index' },
    'server-response-time': { max: 600, warnMax: 1000, label: 'TTFB' },
  },
  score: { error: 0.9, warn: 0.75 },
  // budżety zasobów (typ → bajty); 'total' = waga strony, 'requests' = liczba żądań
  resources: {
    total: 1600 * KB,
    script: 350 * KB,
    image: 800 * KB,
    font: 150 * KB,
    stylesheet: 200 * KB,
    requests: 70,
    thirdParty: 10, // liczba domen
  },
};
