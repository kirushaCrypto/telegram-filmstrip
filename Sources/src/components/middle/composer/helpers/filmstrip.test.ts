import { describe, expect, test } from 'vitest';

import { extractStrip, getStripLayout, moveMarker } from './filmstrip';

describe('Filmstrip', () => {
  test('preserves full frames in both orientations', () => {
    expect(getStripLayout(960, 540)).toMatchObject({ width: 960, height: 1636, dx: 0, dy: 548 });
    expect(getStripLayout(540, 960)).toMatchObject({ height: 960, width: 1636, dx: 548, dy: 0 });
    expect(getStripLayout(3840, 2160).height).toBeLessThanOrEqual(1920);
    expect(() => getStripLayout(0, 0)).toThrow();
  });
  test('keeps markers ordered and inside the video', () => {
    expect(moveMarker([1, 30, 60], 1, 100)).toEqual([1, 59, 60]);
    expect(moveMarker([1, 30, 60], 0, -5)).toEqual([0, 30, 60]);
    expect(moveMarker([1, 30, 60], 2, 1000)).toEqual([1, 30, 999]);
  });
  test('requires local media and rejects cancelled work', async () => {
    const c = new AbortController();
    await expect(extractStrip('https://example.invalid/a.mp4', [1, 2, 3], c.signal)).rejects.toThrow();
    c.abort();
    await expect(extractStrip('blob:test', [1, 2, 3], c.signal)).rejects.toThrow();
  });
});
