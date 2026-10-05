import fs from 'node:fs';
import { launch } from 'chrome-launcher';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

export const chromePath = () => {
  const p = CANDIDATES.find((c) => fs.existsSync(c));
  if (!p) throw new Error('Nie znaleziono Chrome. Ustaw zmienną CHROME_PATH.');
  return p;
};

export const CHROME_FLAGS = ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'];

export const launchChrome = () => launch({ chromePath: chromePath(), chromeFlags: CHROME_FLAGS });
