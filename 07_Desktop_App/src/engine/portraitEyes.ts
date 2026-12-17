import { SimplePlane, Texture } from 'pixi.js';
import { Gaze, type GazeTarget } from './gaze';

// Centers in source pixels, measured separately for each bundled portrait.
const poses: Record<string, number[]> = {
  'builtin-outfit1': [603, 1328, 194, 146, 249, 128],
  'builtin-outfit2': [1129, 1204, 832, 171, 876, 142],
  'builtin-outfit3': [1776, 1837, 811, 561, 857, 541],
};

export function portraitEyes(texture: Texture, id: string) {
  const pose = poses[id];
  if (!pose || texture.width !== pose[0] || texture.height !== pose[1]) return;
  const [width, height, lx, ly, rx, ry] = pose;
  const gaze = new Gaze();

  // Subdivide only around the eyes. Keep the outer contour and eyelids fixed.
  const grid = (a: number, b: number, edge: number) => {
    const values = new Set([0, edge]);
    for (const center of [a, b]) {
      for (let i = -16; i <= 16; i += 2) values.add(center + i);
    }
    return [...values].sort((x, y) => x - y);
  };
  const xs = grid(lx, rx, width);
  const ys = grid(ly, ry, height);
  const plane = new SimplePlane(texture, xs.length, ys.length);
  const vertices = plane.geometry.getBuffer('aVertexPosition');
  const uv = plane.geometry.getBuffer('aTextureCoord');
  const moving: { i: number; x: number; y: number; weight: number }[] = [];
  let i = 0;
  for (const y of ys) {
    for (const x of xs) {
      vertices.data[i] = x;
      vertices.data[i + 1] = y;
      uv.data[i] = x / width;
      uv.data[i + 1] = y / height;
      const dist = Math.min(Math.hypot((x - lx) / 13, (y - ly) / 8), Math.hypot((x - rx) / 13, (y - ry) / 8));
      if (dist < 1) moving.push({ i, x, y, weight: 1 - dist * dist * (3 - 2 * dist) });
      i += 2;
    }
  }
  vertices.update();
  uv.update();

  return {
    plane,
    update(dt: number, face: GazeTarget, rect: DOMRect) {
      const scale = plane.scale.x;
      gaze.update(dt, face,
        rect.left + plane.x + (lx + rx) * 0.5 * scale,
        rect.top + plane.y + (ly + ry) * 0.5 * scale,
        (rx - lx) * scale,
      );
      for (const { i, x, y, weight } of moving) {
        vertices.data[i] = x + gaze.x * 3.4 * weight;
        vertices.data[i + 1] = y - gaze.y * 1.7 * weight;
      }
      vertices.update();
    },
  };
}
