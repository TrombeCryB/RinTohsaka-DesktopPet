import { Gaze } from './gaze';
import * as S from '@esotericsoftware/spine-webgl';
import type { ModelData } from '../../electron/models';

export async function open42(
  data: ModelData,
  canvas: HTMLCanvasElement,
  sample: import('./portableModel').FaceInput,
) {
  const context = new S.ManagedWebGLRenderingContext(canvas, {
    alpha: true,
    preserveDrawingBuffer: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  const scene = new S.SceneRenderer(canvas, context);
  const gl = context.gl;
  const textures: S.GLTexture[] = [];
  let frame = 0,
    observer: ResizeObserver | undefined;
  function dispose() {
    cancelAnimationFrame(frame);
    observer?.disconnect();
    for (const t of textures) t.dispose();
    scene.dispose();
    context.dispose();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  async function layer(source: ModelData) {
    const atlas = new S.TextureAtlas(source.atlas!);
    for (const page of atlas.pages) {
      const img = new Image();
      const url = URL.createObjectURL(new Blob([new Uint8Array(source.pages![page.name])]));
      try {
        img.src = url;
        await img.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
      const texture = new S.GLTexture(context, img);
      textures.push(texture);
      page.setTexture(texture);
    }
    const loader = new S.AtlasAttachmentLoader(atlas);
    const rig =
      source.kind === 'skel'
        ? new S.SkeletonBinary(loader).readSkeletonData(source.bytes)
        : new S.SkeletonJson(loader).readSkeletonData(new TextDecoder().decode(source.bytes));
    const sk = new S.Skeleton(rig);
    const state = new S.AnimationState(new S.AnimationStateData(rig));
    const names = rig.animations.map((x) => x.name);
    const idle = names.find((n) => n === 'idle') || names[0];
    if (idle) state.setAnimation(0, idle, true);
    state.apply(sk);
    sk.updateWorldTransform(S.Physics.update);
    return { sk, state, names, idle, pma: atlas.pages[0].pma };
  }
  try {
    const layers: Awaited<ReturnType<typeof layer>>[] = [];
    if (data.background) layers.push(await layer(data.background));
    const character = await layer(data);
    layers.push(character);
    const bounds = character.sk.getBoundsRect();
    const stage = layers[0].sk.getBoundsRect();
    const mouth = character.sk.findBone('naodai_38');
    // Slots 27 and 34 carry the irises, 26 and 33 are the specular highlights.
    // The mesh in slot 27 is weighted to bone 24.
    const eyes = [24, 34, 26, 33].map((id) => character.sk.findBone('naodai_' + id));
    const gaze = new Gaze();
    if (!(bounds.width > 0 && bounds.height > 0)) throw Error('骨骼中没有可见内容');
    let bust = false,
      target = 60,
      last = 0,
      start = performance.now(),
      frames = 0,
      measured = 0;
    const resize = () => {
      const parent = canvas.parentElement!;
      const w = parent.clientWidth,
        h = parent.clientHeight,
        dpr = Math.min(2, devicePixelRatio);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const fullStage = data.background && !bust;
      const scale = fullStage
        ? Math.min((w * 0.98) / stage.width, (h * 0.95) / stage.height)
        : Math.min((w * 0.94) / bounds.width, (h * 0.9) / bounds.height) * (bust ? 1.65 : 1);
      scene.camera.setViewport(w / scale, h / scale);
      scene.camera.position.x = fullStage ? stage.x + stage.width / 2 : bounds.x + bounds.width / 2;
      scene.camera.position.y = fullStage
        ? stage.y + (h * 0.47) / scale
        : bust
          ? bounds.y + bounds.height - (h * 0.42) / scale
          : bounds.y + (h * 0.47) / scale;
    };
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement!);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 1000 / target - 1) return;
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      frames++;
      if (now - start > 1000) {
        measured = Math.round((frames * 1000) / (now - start));
        frames = 0;
        start = now;
      }
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const face = sample(dt);
      scene.begin();
      for (const { sk, state, pma } of layers) {
        state.update(dt);
        state.apply(sk);
        sk.update(dt);
        // Temporarily use the rig's click-animation phoneme slots, then restore the authored pose.
        const reset: (() => void)[] = [];
        if (sk === character.sk && mouth) {
          if (face.speaking) {
            const open = face.lip > 0.055;
            for (let i = 37; i <= 44; i++) {
              const name = 'naodai_' + i,
                slot = sk.findSlot(name);
              if (!slot) continue;
              const saved = slot.getAttachment();
              const desired = i < 42 === open ? sk.getAttachmentByName(name, name) : null;
              if (desired !== saved) {
                slot.setAttachment(desired);
                reset.push(() => slot.setAttachment(saved));
              }
            }
            const y = mouth.scaleY;
            if (open) mouth.scaleY *= 0.52 + Math.min(0.66, face.lip * 1.8);
            reset.push(() => {
              mouth.scaleY = y;
            });
          }
        }
        sk.updateWorldTransform(S.Physics.update);
        const [left, right] = eyes;
        if (sk === character.sk && left && right) {
          const rect = canvas.getBoundingClientRect();
          const camera = scene.camera;
          const scale = rect.width / camera.viewportWidth;
          gaze.update(dt, face,
            rect.left + rect.width / 2 + ((left.worldX + right.worldX) / 2 - camera.position.x) * scale,
            rect.top + rect.height / 2 - ((left.worldY + right.worldY) / 2 - camera.position.y) * scale,
            Math.abs(left.worldX - right.worldX) * scale,
          );
          // World transforms are rebuilt each frame. Both eyes move together even
          // though their parents have different rotations.
          for (const eye of eyes) {
            if (!eye) continue;
            eye.worldX += gaze.x * 10;
            eye.worldY += gaze.y * 6;
          }
        }
        scene.drawSkeleton(sk, pma);
        for (const restore of reset) restore();
      }
      scene.end();
    };
    draw(performance.now());
    return {
      names: character.names,
      play(name: string, _manual = false) {
        const action = character.names.includes(name)
          ? name
          : /Happy|Laugh|Determined|Smirk|completed/.test(name)
            ? 'celebrate'
            : /Smile|greeting/.test(name)
              ? 'greeting'
              : 'click';
        for (const { state, names, idle } of layers) {
          if (!names.includes(action)) continue;
          const loop = action === idle || action === 'celebrate_idle';
          state.setAnimation(0, action, loop);
          if (!loop) state.addAnimation(0, idle, true, 0);
        }
      },
      view(mode: string) {
        bust = mode === 'bust';
        resize();
      },
      fps(n: number) {
        target = n;
      },
      stats() {
        return measured;
      },
      hit(x: number, y: number): 'head' | 'body' | null {
        const r = canvas.getBoundingClientRect(),
          px = new Uint8Array(4);
        gl.readPixels(
          Math.floor(((x - r.left) * canvas.width) / r.width),
          canvas.height - 1 - Math.floor(((y - r.top) * canvas.height) / r.height),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          px,
        );
        return px[3] < 15 ? null : y - r.top < r.height * (bust ? 0.46 : 0.29) ? 'head' : 'body';
      },
      dispose,
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
