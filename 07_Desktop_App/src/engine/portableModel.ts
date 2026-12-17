import { portraitEyes } from './portraitEyes';
import type { GazeTarget } from './gaze';
import { Application, BaseTexture, SimplePlane, Sprite, Texture } from 'pixi.js';
import { Spine, TextureAtlas } from 'pixi-spine';
import * as v38 from '@pixi-spine/runtime-3.8';
import * as v41 from '@pixi-spine/runtime-4.1';
import type { ModelData } from '../../electron/models';

async function texture(bytes: Uint8Array) {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
  try {
    img.src = url;
    await img.decode();
    return BaseTexture.from(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type FaceInput = (dt: number) => GazeTarget & { lip: number; speaking: boolean };
export async function openPortable(data: ModelData, canvas: HTMLCanvasElement, sample: FaceInput, skinId: string) {
  if (data.atlas && /4\.2\.\d+/.test(new TextDecoder().decode(data.bytes.slice(0, 200)))) {
    const { open42 } = await import('./spine42');
    return open42(data, canvas, sample);
  }
  const textures = new Map<string, BaseTexture>();
  let app: Application<HTMLCanvasElement> | undefined;
  let lastAction = '';
  let spine: Spine | undefined;
  const dispose = () => {
    app?.destroy(false, { children: true, texture: true, baseTexture: true });
    app = undefined;
    textures.forEach((t) => {
      if (!t.destroyed) t.destroy();
    });
  };
  try {
    let object: Sprite | SimplePlane | Spine;
    let portrait: ReturnType<typeof portraitEyes>;
    let names: string[] = [];
    let idle = '';
    if (data.pages && data.atlas) {
      for (const [name, bytes] of Object.entries(data.pages)) textures.set(name, await texture(bytes));
      const atlas = new TextureAtlas(data.atlas, (name, done) => {
        const t = textures.get(name);
        if (!t) throw Error('图集缺少纹理 ' + name);
        done(t);
      });
      const binary = data.kind === 'skel';
      const header = new TextDecoder().decode(data.bytes.slice(0, 96));
      const parsed = binary ? data.bytes : JSON.parse(new TextDecoder().decode(data.bytes));
      const version: string = binary ? header.match(/(?:3\.8|4\.[01])\.\d+/)?.[0] : parsed.skeleton?.spine;
      if (!/^(3\.8|4\.[01])\./.test(version)) throw Error('支持 Spine 3.8、4.0、4.1 骨骼');
      const runtime = version.startsWith('3') ? v38 : v41;
      const loader = new runtime.AtlasAttachmentLoader(atlas);
      const Parser = binary ? runtime.SkeletonBinary : runtime.SkeletonJson;
      const skeleton = new Parser(loader as any).readSkeletonData(parsed);
      spine = new Spine(skeleton as ConstructorParameters<typeof Spine>[0]);
      spine.autoUpdate = false;
      names = skeleton.animations.map((a) => a.name);
      idle = names.find((n) => /idle|stand|wait/i.test(n)) || names[0];
      if (idle) spine.state.setAnimation(0, idle, true);
      spine.update(0);
      object = spine;
    } else {
      const base = await texture(data.bytes);
      textures.set('poster', base);
      const image = new Texture(base);
      portrait = portraitEyes(image, skinId);
      object = portrait?.plane ?? new Sprite(image);
    }
    const bounds = object.getLocalBounds().clone();
    if (!(bounds.width > 0 && bounds.height > 0)) throw Error('模型没有可见内容');
    app = new Application<HTMLCanvasElement>({
      view: canvas,
      backgroundAlpha: 0,
      antialias: true,
      preserveDrawingBuffer: true,
      resolution: Math.min(2, devicePixelRatio),
      autoDensity: true,
    });
    app.stage.addChild(object);
    let bust = false;
    function resize() {
      if (!app) return;
      const w = canvas.parentElement!.clientWidth,
        h = canvas.parentElement!.clientHeight;
      app.renderer.resize(w, h);
      const k = Math.min((w * 0.96) / bounds.width, (h * 0.93) / bounds.height) * (bust ? 1.55 : 1);
      object.scale.set(k);
      object.position.set(
        w / 2 - (bounds.x + bounds.width / 2) * k,
        (bust ? h * 0.04 : h * 0.98 - bounds.height * k) - bounds.y * k,
      );
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement!);
    app.ticker.add(() => {
      const dt = Math.min(0.09, (app?.ticker.deltaMS || 0) / 1000);
      spine?.update(dt);
      portrait?.update(dt, sample(dt), canvas.getBoundingClientRect());
    });
    return {
      names,
      play(name: string, manual = false) {
        if (!spine || (!manual && name === lastAction)) return;
        const action = names.find((n) => n.toLowerCase() === name.toLowerCase());
        if (!action) return;
        lastAction = name;
        spine.state.setAnimation(0, action, action === idle);
        if (action !== idle) spine.state.addAnimation(0, idle, true, 0);
      },
      view(mode: string) {
        bust = mode === 'bust';
        resize();
      },
      fps(n: number) {
        if (app) app.ticker.maxFPS = n;
      },
      stats() {
        return Math.round(app?.ticker.FPS || 0);
      },
      hit(x: number, y: number): 'head' | 'body' | null {
        const r = canvas.getBoundingClientRect();
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (!gl || !r.width || !r.height) return null;
        const px = new Uint8Array(4);
        gl.readPixels(
          Math.floor(((x - r.x) * canvas.width) / r.width),
          canvas.height - 1 - Math.floor(((y - r.y) * canvas.height) / r.height),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          px,
        );
        return px[3] < 12 ? null : y - r.y < r.height * (bust ? 0.48 : 0.3) ? 'head' : 'body';
      },
      dispose() {
        observer.disconnect();
        dispose();
      },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
