import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { listEvalCases } from '../../scripts/photo-editor-eval/cases';
import { diffPngBuffers, passesPixelDiff } from '../../scripts/photo-editor-eval/pixel-diff';
import { exportAllCases } from '../../scripts/photo-editor-eval/run-browser-exports';

test('photo editor pixel goldens match baseline', async () => {
  const cases = listEvalCases();
  expect(cases.length).toBeGreaterThan(0);

  for (const meta of cases) {
    expect(fs.existsSync(meta.goldenPath), `missing golden ${meta.name}`).toBe(true);
  }

  const results = await exportAllCases();
  expect(results.length).toBe(cases.length);

  for (const result of results) {
    const meta = cases.find((item) => item.name === result.name);
    expect(meta).toBeTruthy();
    const expected = fs.readFileSync(meta!.goldenPath);
    const diff = await diffPngBuffers(result.png, expected);
    expect(
      passesPixelDiff(diff),
      `${result.name} maxAbs=${diff.maxAbs} meanAbs=${diff.meanAbs}`
    ).toBe(true);
  }
});
