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

// Reserve the full model silhouette, including gestures above the head.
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

  const headTopOffset = Math.round(petBounds.height * (viewMode === 'bust' ? 0.01 : 0.015));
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

  const headLeftX = petBounds.x;
  const headRightX = petBounds.x + petBounds.width;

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
