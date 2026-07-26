import { generateEvalCases } from './cases';
import { writeColorChartIfNeeded } from './generate-source';

async function main() {
  await writeColorChartIfNeeded(true);
  generateEvalCases();
  console.log('Generated photo-editor fixtures');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
