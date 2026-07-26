import { generateEvalCases } from './cases';
import { writeColorChartIfNeeded } from './generate-source';
import { exportAllCases, writeGoldensFromExports } from './run-browser-exports';

async function main() {
  await writeColorChartIfNeeded();
  generateEvalCases();
  const results = await exportAllCases();
  await writeGoldensFromExports(results);
  console.log(`Wrote ${results.length} golden PNGs`);
  for (const result of results) {
    console.log(`  ${result.name}: ${result.width}x${result.height} (${result.png.byteLength} bytes)`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
