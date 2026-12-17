import { describe, expect, it } from 'vitest';
import { computeBubbleBounds } from '../electron/bubbleLayout';

describe('Detached Speech Bubble Non-Overlapping Layout', () => {
  const workArea = { x: 0, y: 25, width: 1512, height: 920 };

  it('places the bubble snugly right ABOVE Rin hair crown without gap or head overlap (bust mode)', () => {
    const pet = { x: 1120, y: 410, width: 368, height: 528 };
    const layout = computeBubbleBounds(pet, workArea, 316, 130, 'bust');

    expect(layout.placement).toBe('top');
    const actualHairTopY = pet.y + Math.round(pet.height * 0.245); // measured ~24.5% in bust mode
    const gapToHair = actualHairTopY - (layout.y + layout.height);
    // Must stay strictly above her hair crown AND close (<= 16px gap, not 130px!)
    expect(gapToHair).toBeGreaterThanOrEqual(2);
    expect(gapToHair).toBeLessThanOrEqual(16);
    expect(layout.y).toBeGreaterThanOrEqual(workArea.y + 8);
    expect(layout.x + layout.width).toBeLessThanOrEqual(workArea.x + workArea.width - 8);
  });

  it('places the bubble snugly right ABOVE Rin hair crown in full-body mode', () => {
    const pet = { x: 1020, y: 260, width: 460, height: 660 };
    const layout = computeBubbleBounds(pet, workArea, 316, 120, 'full');

    expect(layout.placement).toBe('top');
    const actualHairTopY = pet.y + Math.round(pet.height * 0.199); // measured ~19.9% in full mode
    const gapToHair = actualHairTopY - (layout.y + layout.height);
    expect(gapToHair).toBeGreaterThanOrEqual(2);
    expect(gapToHair).toBeLessThanOrEqual(16);
  });

  it('flips cleanly to the LEFT of Rin head when she is dragged to the top-right corner', () => {
    const pet = { x: 1120, y: 25, width: 368, height: 528 };
    const layout = computeBubbleBounds(pet, workArea, 316, 210, 'bust');

    expect(layout.placement).toBe('left');
    const headLeftX = pet.x + Math.round(pet.width * 0.20);
    expect(layout.x + layout.width).toBeLessThan(headLeftX);
    expect(layout.x).toBeGreaterThanOrEqual(workArea.x + 8);
  });

  it('flips cleanly to the RIGHT of Rin head when she is in the top-left corner', () => {
    const pet = { x: 12, y: 25, width: 368, height: 528 };
    const layout = computeBubbleBounds(pet, workArea, 316, 210, 'full');

    expect(layout.placement).toBe('right');
    const headRightX = pet.x + Math.round(pet.width * 0.80);
    expect(layout.x).toBeGreaterThan(headRightX);
    expect(layout.x + layout.width).toBeLessThanOrEqual(workArea.x + workArea.width - 8);
  });

  it('falls back to bottom anchor (never head) on an ultra-narrow viewport', () => {
    const tinyWork = { x: 0, y: 0, width: 420, height: 560 };
    const pet = { x: 20, y: 10, width: 380, height: 540 };
    const layout = computeBubbleBounds(pet, tinyWork, 316, 180, 'bust');

    expect(layout.placement).toBe('bottom');
    expect(layout.y).toBeGreaterThan(pet.y + pet.height * 0.55);
  });
});
