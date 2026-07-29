const PIXELS_PER_YIELD = 262_144;

export function pixelsPerYieldChunk(): number {
  return PIXELS_PER_YIELD;
}

export async function yieldToMain(): Promise<void> {
  const sched = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof sched?.yield === 'function') {
    await sched.yield();
    return;
  }
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}
