import { describe, expect, it } from 'vitest';
import { Gaze } from '../src/engine/gaze';

describe('cursor gaze', () => {
  it('uses the eye midpoint in window coordinates and inverts screen Y', () => {
    const gaze = new Gaze();
    for (const [x, y, dx, dy] of [[150, 90, 0, 0], [250, 90, 1, 0], [50, 90, -1, 0],
      [150, -20, 0, 1], [150, 200, 0, -1]]) {
      gaze.update(1, { x: 0, y: 0, cursor: { x, y } }, 150, 90, 24);
      expect(gaze.x).toBeCloseTo(dx);
      expect(gaze.y).toBeCloseTo(dy);
    }
  });

  it('smooths reversals and limits diagonal motion even outside the window', () => {
    const gaze = new Gaze();
    gaze.update(1, { x: 0, y: 0, cursor: { x: -3000, y: 3000 } }, 0, 0, 30);
    expect(Math.hypot(gaze.x, gaze.y)).toBeCloseTo(1);
    expect(gaze.x).toBeLessThan(0);
    expect(gaze.y).toBeLessThan(0);
    gaze.update(1 / 60, { x: 1, y: 1 }, 0, 0, 30);
    expect(gaze.x).toBeLessThan(0);
    gaze.update(1, { x: 0.6, y: 0.2 }, 0, 0, 30);
    expect(gaze.x).toBeCloseTo(0.6);
    expect(gaze.y).toBeCloseTo(0.2);
  });
});
