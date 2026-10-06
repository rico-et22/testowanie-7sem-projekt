import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RESULTS = path.join(ROOT, 'results');

export const ensureDir = (d) => fs.mkdirSync(d, { recursive: true });

export const writeJson = (file, data) => {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
};

export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

export const exists = (p) => fs.existsSync(p);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const writeCsv = (file, rows) => {
  if (!rows.length) return;
  ensureDir(path.dirname(file));
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  fs.writeFileSync(file, [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n'));
};

// Prosty parser argumentów: --resume, --runs=3
export const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v === undefined ? true : v];
  }),
);
