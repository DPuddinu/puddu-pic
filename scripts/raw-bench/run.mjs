import { chromium } from '@playwright/test';

const RAF = process.env.RAF ?? '/DSCF7722.RAF';

const base = {
  outputBps: 16,
  outputColor: 1,
  useCameraWb: true,
  useCameraMatrix: 3,
  noAutoBright: true,
  highlight: 2,
  gamm: [1, 1],
  bright: 1,
};

const variants = [
  ['current (userQual 3)', { ...base, userQual: 3 }, { wantMeta: true, wantThumb: true }],
  ['userQual 2', { ...base, userQual: 2 }, {}],
  ['userQual 1', { ...base, userQual: 1 }, {}],
  ['userQual 0 (linear)', { ...base, userQual: 0 }, {}],
  ['halfSize + userQual 3', { ...base, userQual: 3, halfSize: true }, {}],
  ['halfSize + userQual 0', { ...base, userQual: 0, halfSize: true }, {}],
  ['thumbnail only', { ...base, userQual: 3 }, { wantThumb: true, wantImage: false }],
];

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('console', (msg) => {
  if (msg.type() === 'error') console.log('[page error]', msg.text());
});
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.goto('http://localhost:4322/', { waitUntil: 'load' });
await page.waitForFunction(() => window.bench !== undefined, null, { timeout: 60_000 });

console.log('env:', await page.evaluate(() => window.benchEnv));

for (const [label, settings, opts] of variants) {
  const result = await page.evaluate(
    ([raf, l, s, o]) => window.bench.variant(raf, l, s, o),
    [RAF, label, settings, opts]
  );
  console.log(JSON.stringify(result));
}

await browser.close();
