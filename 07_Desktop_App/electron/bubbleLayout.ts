export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type BubblePlacement = 'top' | 'left' | 'right' | 'bottom';

export interface BubbleLayoutResult {
  x: number;
  y: number;
  width: number;
  height: number;
  placement: BubblePlacement;
  /** Tail offset along the anchored edge in pixels (for CSS pointer alignment) */
  tailOffsetPx: number;
}

/**
 * Computes screen bounds for the detached floating speech bubble window so it sits snugly
 * right above Rin Tohsaka's hair crown without EVER overlapping her head or face:
 *   Measured from actual Live2D rig framing (1664x2496, yTop=148 on 460x660 stage):
 *     - full view: hair crown sits at ~19.9% from petBounds.y
 *     - bust view: hair crown sits at ~24.5% from petBounds.y
 *   1. Preferred: floating right ABOVE Rin's hair crown (~8-12px clearance, pointing down).
 *   2. If near the top edge of the display: flips cleanly to the LEFT of her head (pointing right).
 *   3. If near the top-left corner: flips cleanly to the RIGHT of her head (pointing left).
 *   4. Extreme constrained viewport fallback: bottom of the pet window (below chin/chest, never head).
 */
export function computeBubbleBounds(
  petBounds: Rect,
  workArea: Rect,
  bubbleWidth: number,
  bubbleHeight: number,
  viewMode: 'full' | 'bust' = 'full',
): BubbleLayoutResult {
  const margin = 8;
  const gap = 2;
  const w = Math.max(220, Math.min(bubbleWidth, Math.max(220, workArea.width - margin * 2)));
  const h = Math.max(64, Math.min(bubbleHeight, Math.max(80, workArea.height - margin * 2)));

  // Exact measured top of Rin's hair crown inside the pet window
  const headTopOffset = viewMode === 'bust'
    ? Math.round(petBounds.height * 0.235)
    : Math.round(petBounds.height * 0.19);
  const headTopY = petBounds.y + headTopOffset;
  const petCenterX = petBounds.x + petBounds.width / 2;

  const clampX = (rawX: number) =>
    Math.round(Math.max(workArea.x + margin, Math.min(workArea.x + workArea.width - w - margin, rawX)));
  const clampY = (rawY: number) =>
    Math.round(Math.max(workArea.y + margin, Math.min(workArea.y + workArea.height - h - margin, rawY)));

  // 1. Preferred: snugly right ABOVE Rin's hair crown
  const topY = headTopY - h - gap;
  if (topY >= workArea.y + margin) {
    const x = clampX(petCenterX - w / 2);
    const tailOffsetPx = Math.round(Math.max(26, Math.min(w - 26, petCenterX - x)));
    return { x, y: Math.round(topY), width: w, height: h, placement: 'top', tailOffsetPx };
  }

  // Horizontal bounds around Rin's actual head/hair silhouette (~22%..78% of pet window width)
  const headLeftX = petBounds.x + Math.round(petBounds.width * 0.20);
  const headRightX = petBounds.x + Math.round(petBounds.width * 0.80);

  // 2. Near top edge: place snugly to the LEFT of her head
  if (headLeftX - workArea.x >= w + margin + 6) {
    const x = Math.round(headLeftX - w - 6);
    const y = clampY(headTopY + 4);
    const tailOffsetPx = Math.round(Math.max(22, Math.min(h - 22, headTopY + 38 - y)));
    return { x, y, width: w, height: h, placement: 'left', tailOffsetPx };
  }

  // 3. Near top-left corner: place snugly to the RIGHT of her head
  const rightStart = headRightX + 6;
  if (workArea.x + workArea.width - rightStart >= w + margin) {
    const x = Math.round(rightStart);
    const y = clampY(headTopY + 4);
    const tailOffsetPx = Math.round(Math.max(22, Math.min(h - 22, headTopY + 38 - y)));
    return { x, y, width: w, height: h, placement: 'right', tailOffsetPx };
  }

  // 4. Constrained fallback: anchor to bottom of pet window (never covers head/face)
  const x = clampX(petCenterX - w / 2);
  const y = clampY(petBounds.y + petBounds.height - h - margin);
  return { x, y, width: w, height: h, placement: 'bottom', tailOffsetPx: Math.round(w / 2) };
}
