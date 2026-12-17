// Cursor is in window CSS pixels. Normalized inputs are also used by the local look-at API.
export type GazeTarget = { x: number; y: number; cursor?: { x: number; y: number } };

export class Gaze {
  x = 0;
  y = 0;

  update(dt: number, target: GazeTarget, eyeX: number, eyeY: number, separation: number) {
    let { x, y } = target;
    if (target.cursor) {
      const radius = Math.max(80, Math.min(240, separation * 3.5));
      x = (target.cursor.x - eyeX) / radius;
      y = (eyeY - target.cursor.y) / radius;
    }
    // Keep diagonal motion inside the same ellipse as horizontal and vertical motion.
    const length = Math.max(1, Math.hypot(x, y));
    const blend = 1 - Math.exp(-dt * 16);
    this.x += (x / length - this.x) * blend;
    this.y += (y / length - this.y) * blend;
  }
}
