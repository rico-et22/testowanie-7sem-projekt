export const median = (arr) => {
  const a = arr.filter((x) => typeof x === 'number' && !Number.isNaN(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

export const mean = (arr) => {
  const a = arr.filter((x) => typeof x === 'number' && !Number.isNaN(x));
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
};

export const stdev = (arr) => {
  const a = arr.filter((x) => typeof x === 'number' && !Number.isNaN(x));
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};

export const percentile = (arr, p) => {
  const a = arr.filter((x) => typeof x === 'number').sort((x, y) => x - y);
  if (!a.length) return null;
  const idx = Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1);
  return a[Math.max(0, idx)];
};

export const summarize = (arr) => ({
  n: arr.length,
  median: median(arr),
  min: arr.length ? Math.min(...arr) : null,
  max: arr.length ? Math.max(...arr) : null,
  stdev: stdev(arr),
});

export const round = (x, d = 0) => (typeof x === 'number' ? Math.round(x * 10 ** d) / 10 ** d : x);
