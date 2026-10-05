// Profile Lighthouse: urządzenie/sieć × cache przeglądarki × cache serwera.
const mobile4g = {
  formFactor: 'mobile',
  throttlingMethod: 'simulate',
  throttling: { rttMs: 150, throughputKbps: 1638.4, requestLatencyMs: 562.5, downloadThroughputKbps: 1474.56, uploadThroughputKbps: 675, cpuSlowdownMultiplier: 4 },
  screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75, disabled: false },
};
const mobile3g = {
  ...mobile4g,
  throttling: { rttMs: 300, throughputKbps: 700, requestLatencyMs: 1125, downloadThroughputKbps: 630, uploadThroughputKbps: 630, cpuSlowdownMultiplier: 4 },
};
const desktop = {
  formFactor: 'desktop',
  throttlingMethod: 'simulate',
  throttling: { rttMs: 40, throughputKbps: 10240, requestLatencyMs: 0, downloadThroughputKbps: 0, uploadThroughputKbps: 0, cpuSlowdownMultiplier: 1 },
  screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
};
const desktopNoThrottle = {
  ...desktop,
  throttlingMethod: 'provided', // realne łącze i CPU, bez symulacji
};

// warm: ciepły cache przeglądarki (przebieg „priming” + disableStorageReset)
// bustServerCache: ominięcie page cache WP Rocket (?nocache=<losowe>)
export const profiles = {
  'mobile-4g': { settings: mobile4g },
  'mobile-3g': { settings: mobile3g },
  desktop: { settings: desktop },
  'desktop-nothrottle': { settings: desktopNoThrottle },
  'mobile-4g-warm': { settings: mobile4g, warm: true },
  'desktop-warm': { settings: desktop, warm: true },
  'mobile-4g-nocache': { settings: mobile4g, bustServerCache: true },
  'desktop-nocache': { settings: desktop, bustServerCache: true },
};

// Wszystkie 8 profili; w trybie --quick zmniejszana jest liczba stron i przebiegów.
export const profileNames = Object.keys(profiles);
