import fs from 'node:fs';
import { listEvalCases } from './cases';
import { diffPngBuffers, passesPixelDiff, PIXEL_MAX_ABS, PIXEL_MEAN_ABS } from './pixel-diff';
import { exportAllCases } from './run-browser-exports';

async function main() {
  const cases = listEvalCases();
  if (cases.length === 0) {
    throw new Error('No eval cases found');
  }

  for (const meta of cases) {
    if (!fs.existsSync(meta.goldenPath)) {
      throw new Error(`Missing golden for ${meta.name}. Run eval:baseline first.`);
    }
  }

  const results = await exportAllCases();
  let failed = 0;

  for (const result of results) {
    const meta = cases.find((item) => item.name === result.name);
    if (!meta) continue;
    const expected = fs.readFileSync(meta.goldenPath);
    const diff = await diffPngBuffers(result.png, expected);
    const ok = passesPixelDiff(diff);
    const status = ok ? 'PASS' : 'FAIL';
    console.log(
      `${status} ${result.name}: maxAbs=${diff.maxAbs.toFixed(2)} meanAbs=${diff.meanAbs.toFixed(4)} size=${diff.width}x${diff.height}`
    );
    if (!ok) failed += 1;
  }

  if (failed > 0) {
    console.error(
      `\n${failed} case(s) failed (thresholds: maxAbs<=${PIXEL_MAX_ABS}, meanAbs<=${PIXEL_MEAN_ABS})`
    );
    process.exit(1);
  }

  console.log(`\nAll ${results.length} pixel cases passed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
