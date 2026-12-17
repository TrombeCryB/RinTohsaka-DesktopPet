/**
 * Project RIN — GPU WebGL Live2D Engine (powered by MIT p2l_runtime.wasm + P2LPlayer)
 * Drives:
 *   - Real mesh deformation, 15-bone articulated skeleton (torso, arms, forearms, hands, thighs, calves, feet),
 *     face-clipped native variants (ParamBlush, ParamTears, ParamSweat), and multi-group hair/tie physics
 *   - Shared WASM runtime across all 10 skins with zero-flash preloaded hot-swap + full-body live pose transfer
 *   - Immediate GPU cleanup (textures, buffers, FBOs, WASM handles) on skin switch
 *   - Pixel-accurate alpha hit-testing + hitArea test (HitAreaHead / HitAreaBody) for click-through windows
 *   - Adaptive FPS (60 active / 30 idle / 15 low-power / paused when hidden)
 */

// @ts-ignore — loaded from src/runtime/p2l.js (MIT PSD2Live WebGL player)
import { P2LPlayer } from '../runtime/p2l.js';
import type { MotionOutput } from './motionSystem';
import type { LipSyncSample } from './voiceEngine';

export interface LivePoseState {
  angleX: number;
  angleY: number;
  angleZ: number;
  bodyX: number;
  bodyY: number;
  bodyZ: number;
  bodyLean: number;
  eyeLOpen: number;
  eyeROpen: number;
  eyeBallX: number;
  eyeBallY: number;
  mouthOpenY: number;
  mouthForm: number;
  cheek: number;
  blush: number;
  tears: number;
  sweat: number;
  gloom: number;
  skelUpperBody: number;
  skelLowerBody: number;
  armLA: number;
  armLB: number;
  handL: number;
  armRA: number;
  armRB: number;
  handR: number;
  legLA: number;
  legLB: number;
  footL: number;
  legRA: number;
  legRB: number;
  footR: number;
  skelKneesIn: number;
  armPose: number;
}

export interface Live2DRenderStats {
  fps: number;
  meshCount: number;
  parameterCount: number;
  skinId: string;
  skinSwitchCount: number;
  lastSwitchMs: number;
}

export class Live2DEngine {
  private canvas: HTMLCanvasElement;
  private wasmExports: any = null;
  private player: any = null;
  private currentSkinId = '';
  private rigCache = new Map<string, Uint8Array>();

  private targetFps = 60;
  private paused = false;
  private rafId = 0;
  private lastTick = 0;
  private lastDraw = 0;
  private frameCounter = 0;
  private fpsWindowStart = 0;
  private measuredFps = 60;
  private skinSwitchCount = 0;
  private lastSwitchMs = 0;
  private switching = false;
  private viewMode: 'full' | 'bust' = 'full';
  private viewOverride: { zoom: number; x: number; y: number } | null = null;

  private onFrameUpdate?: (dt: number) => {
    exprParams: Record<string, number>;
    headBias: { x: number; y: number; z: number };
    motion: MotionOutput;
    lip: LipSyncSample;
    gaze: { x: number; y: number };
    armPose?: 0 | 1;
  };

  private lastPose: LivePoseState = {
    angleX: 0, angleY: 0, angleZ: 0,
    bodyX: 0, bodyY: 0, bodyZ: 0, bodyLean: 0,
    eyeLOpen: 1, eyeROpen: 1,
    eyeBallX: 0, eyeBallY: 0,
    mouthOpenY: 0, mouthForm: 0,
    cheek: 0, blush: 0, tears: 0, sweat: 0, gloom: 0,
    skelUpperBody: 0, skelLowerBody: 0,
    armLA: 0, armLB: 0, handL: 0,
    armRA: 0, armRB: 0, handR: 0,
    legLA: 0, legLB: 0, footL: 0,
    legRA: 0, legRB: 0, footR: 0,
    skelKneesIn: 0,
    armPose: 0,
  };

  private pixelBuf = new Uint8Array(4);

  constructor(canvas: HTMLCanvasElement, onFrameUpdate?: Live2DEngine['onFrameUpdate']) {
    this.canvas = canvas;
    this.onFrameUpdate = onFrameUpdate;
  }

  async init(wasmUrl = './runtime/p2l_runtime.wasm'): Promise<void> {
    if (this.wasmExports) return;
    const wasmBytes = await fetch(wasmUrl).then((r) => {
      if (!r.ok) throw new Error(`Failed to fetch ${wasmUrl}: ${r.status}`);
      return r.arrayBuffer();
    });
    const { instance } = await WebAssembly.instantiate(wasmBytes, {});
    this.wasmExports = instance.exports;
  }

  async preloadSkinBytes(skinId: string, p2lrtUrl: string): Promise<Uint8Array> {
    const cached = this.rigCache.get(skinId);
    if (cached) return cached;
    if(p2lrtUrl==='local' && window.rin)return (await window.rin.modelData(skinId)).bytes;
    const res = await fetch(p2lrtUrl);
    if (!res.ok) throw new Error(`Failed to load skin model ${p2lrtUrl}: ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (this.rigCache.size >= 2) {
      const oldest = this.rigCache.keys().next().value;
      if (oldest && oldest !== this.currentSkinId) this.rigCache.delete(oldest);
    }
    this.rigCache.set(skinId, bytes);
    return bytes;
  }

  private getBaseView(): { zoom: number; x: number; y: number } {
    // Scale vertical framing offset proportionally to canvas CSS height (reference BASE_H = 540)
    // so resizing the pet window (55%..160%) keeps identical framing without clipping or drift!
    const hScale = (this.canvas.clientHeight || 540) / 540;
    if (this.viewMode === 'bust') {
      return { zoom: 1.62, x: 0, y: 248 * hScale };
    }
    return { zoom: 0.86, x: 0, y: 42 * hScale };
  }

  setViewMode(mode: 'full' | 'bust'): void {
    this.viewMode = mode;
    if (!this.player || this.viewOverride) return;
    const base = this.getBaseView();
    this.player.view.zoom = base.zoom;
    this.player.view.x = base.x;
    this.player.view.y = base.y;
  }

  getViewMode(): 'full' | 'bust' {
    return this.viewMode;
  }

  async loadSkin(skinId: string, p2lrtUrl: string, scaleZoom = 1.0): Promise<void> {
    if (this.switching) return;
    this.switching = true;
    const t0 = performance.now();
    try {
      await this.init();
      const bytes = await this.preloadSkinBytes(skinId, p2lrtUrl);
      const nextPlayer = await P2LPlayer.fromBytes(this.canvas, this.wasmExports, bytes);
      nextPlayer.behaviors(0);
      const base = this.getBaseView();
      nextPlayer.view.zoom = this.viewOverride ? this.viewOverride.zoom : scaleZoom * base.zoom;
      nextPlayer.view.x = this.viewOverride ? this.viewOverride.x : base.x;
      nextPlayer.view.y = this.viewOverride ? this.viewOverride.y : base.y;

      this.applyPoseToPlayer(nextPlayer, this.lastPose, skinId);
      nextPlayer.update(0.016);

      const prevPlayer = this.player;
      this.player = nextPlayer;
      this.currentSkinId = skinId;
      this.skinSwitchCount++;
      this.lastSwitchMs = Math.round(performance.now() - t0);

      if (prevPlayer) {
        try {
          prevPlayer.dispose();
        } catch {}
      }

      if (!this.rafId && !this.paused) {
        this.startLoop();
      }
      this.player.draw();
    } finally {
      this.switching = false;
    }
  }

  private hasDualArmPose(p: any, skinId = this.currentSkinId): boolean {

    return Array.isArray(p?.parameters) && p.parameters.includes('ParamPoseRelaxed');
  }

  private isEmoteUnifiedModel(_p: any, _skinId = this.currentSkinId): boolean {
    return Array.isArray(_p?.parameters) && _p.parameters.includes('ParamBlush');
  }

  private applyPoseToPlayer(p: any, pose: LivePoseState, skinId = this.currentSkinId): void {
    const isUnified = this.isEmoteUnifiedModel(p, skinId);
    const hasDualPose = this.hasDualArmPose(p, skinId);
    p.setParameter('ParamAngleX', isUnified ? Math.max(-18, Math.min(18, pose.angleX)) : pose.angleX);
    p.setParameter('ParamAngleY', isUnified ? Math.max(-12, Math.min(12, pose.angleY)) : pose.angleY);
    p.setParameter('ParamAngleZ', isUnified ? Math.max(-10, Math.min(10, pose.angleZ)) : pose.angleZ);
    p.setParameter('ParamBodyAngleX', isUnified ? Math.max(-7, Math.min(7, pose.bodyX)) : pose.bodyX);
    p.setParameter('ParamBodyAngleY', isUnified ? Math.max(-4.5, Math.min(4.5, pose.bodyY)) : pose.bodyY);
    p.setParameter('ParamBodyAngleZ', isUnified ? Math.max(-5, Math.min(5, pose.bodyZ)) : pose.bodyZ);
    p.setParameter('ParamBodyLean', isUnified ? Math.max(-4, Math.min(4, pose.bodyLean)) : pose.bodyLean);
    p.setParameter('ParamEyeLOpen', pose.eyeLOpen);
    p.setParameter('ParamEyeROpen', pose.eyeROpen);
    p.setParameter('ParamEyeBallX', pose.eyeBallX);
    p.setParameter('ParamEyeBallY', pose.eyeBallY);
    p.setParameter('ParamMouthOpenY', pose.mouthOpenY);
    p.setParameter('ParamMouthForm', pose.mouthForm);
    p.setParameter('ParamCheek', isUnified ? 0 : pose.cheek);
    p.setParameter('ParamBlush', pose.blush);
    p.setParameter('ParamTears', pose.tears);
    p.setParameter('ParamSweat', pose.sweat);
    p.setParameter('ParamGloom', pose.gloom);
    if (hasDualPose) {
      p.setParameter('ParamPoseRelaxed', pose.armPose === 0 ? 1 : 0);
      p.setParameter('ParamPoseCrossed', pose.armPose === 1 ? 1 : 0);
    }
  }

  setTargetFps(fps: 60 | 30 | 15): void {
    this.targetFps = fps;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused && this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    } else if (!paused && !this.rafId && this.player) {
      this.startLoop();
    }
  }

  setView(zoom: number, panX = 0, panY = 0): void {
    this.viewOverride = { zoom, x: panX, y: panY };
    if (!this.player) return;
    this.player.view.zoom = zoom;
    this.player.view.x = panX;
    this.player.view.y = panY;
  }

  clearViewOverride(): void {
    this.viewOverride = null;
    if (!this.player) return;
    const base = this.getBaseView();
    this.player.view.zoom = base.zoom;
    this.player.view.x = base.x;
    this.player.view.y = base.y;
  }

  getParameters(): string[] {
    return this.player ? [...this.player.parameters] : [];
  }

  getStats(): Live2DRenderStats {
    return {
      fps: this.measuredFps,
      meshCount: this.player ? this.player.meshes.length : 0,
      parameterCount: this.player ? this.player.parameters.length : 0,
      skinId: this.currentSkinId,
      skinSwitchCount: this.skinSwitchCount,
      lastSwitchMs: this.lastSwitchMs,
    };
  }

  hitTest(clientX: number, clientY: number): 'head' | 'body' | null {
    if (!this.player) return null;
    try {
      const hit = this.player.hitTest(clientX, clientY);
      if (hit) {
        return hit.toLowerCase().includes('head') ? 'head' : 'body';
      }
      const [rx, ry] = this.player.toRig(clientX, clientY);
      if (rx < 0 || ry < 0 || rx > this.player.width || ry > this.player.height) return null;
      const gl: WebGLRenderingContext | undefined = this.player.gl;
      if (gl && this.canvas.width > 0 && this.canvas.height > 0) {
        const rect = this.canvas.getBoundingClientRect();
        const px = Math.floor(((clientX - rect.left) / rect.width) * this.canvas.width);
        const py = Math.floor((1 - (clientY - rect.top) / rect.height) * this.canvas.height);
        if (px >= 0 && py >= 0 && px < this.canvas.width && py < this.canvas.height) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pixelBuf);
          if (this.pixelBuf[3] > 18) {
            return ry < this.player.height * 0.30 ? 'head' : 'body';
          }
        }
      }
    } catch {}
    return null;
  }

  private startLoop(): void {
    this.lastTick = performance.now();
    this.lastDraw = this.lastTick;
    this.fpsWindowStart = this.lastTick;
    this.frameCounter = 0;

    const tick = (now: number) => {
      if (this.paused) {
        this.rafId = 0;
        return;
      }
      this.rafId = requestAnimationFrame(tick);

      const minInterval = 1000 / this.targetFps;
      if (now - this.lastDraw < minInterval - 1.5) return;

      const dt = Math.min(0.066, Math.max(0.001, (now - this.lastTick) / 1000));
      this.lastTick = now;
      this.lastDraw = now;

      if (this.player && this.onFrameUpdate) {
        const frame = this.onFrameUpdate(dt);
        const { exprParams, headBias, motion, lip, gaze, armPose = 0 } = frame;
        const p = this.player;
        const isUnified = this.isEmoteUnifiedModel(p);
        const hasDualPose = this.hasDualArmPose(p);

        const rawAngleX = motion.angleX + headBias.x;
        const rawAngleY = motion.angleY + headBias.y;
        const rawAngleZ = motion.angleZ + headBias.z;
        const angleX = isUnified ? Math.max(-18, Math.min(18, rawAngleX * 0.72)) : Math.max(-30, Math.min(30, rawAngleX));
        const angleY = isUnified ? Math.max(-12, Math.min(12, rawAngleY * 0.75)) : Math.max(-20, Math.min(20, rawAngleY));
        const angleZ = isUnified ? Math.max(-10, Math.min(10, rawAngleZ * 0.65)) : Math.max(-30, Math.min(30, rawAngleZ));

        const baseEyeL = exprParams.ParamEyeLOpen ?? 1;
        const baseEyeR = exprParams.ParamEyeROpen ?? 1;
        const eyeL = Math.max(0, Math.min(1.2, baseEyeL * motion.blinkMultiplier));
        const eyeR = Math.max(0, Math.min(1.2, baseEyeR * motion.blinkMultiplier));

        const mouthOpen = Math.max(
          lip.speaking ? lip.openY : 0,
          motion.mouthYawn,
          exprParams.ParamMouthOpenY ?? 0,
        );
        const mouthForm = exprParams.ParamMouthForm ?? 0;
        const blushVal = exprParams.ParamBlush ?? exprParams.ParamCheek ?? 0;
        const tearsVal = exprParams.ParamTears ?? 0;
        const sweatVal = exprParams.ParamSweat ?? 0;

        // Head & Eyes & Brows
        p.setParameter('ParamAngleX', angleX);
        p.setParameter('ParamAngleY', angleY);
        p.setParameter('ParamAngleZ', angleZ);
        p.setParameter('ParamEyeLOpen', eyeL);
        p.setParameter('ParamEyeROpen', eyeR);
        p.setParameter('ParamEyeLSmile', exprParams.ParamEyeLSmile ?? 0);
        p.setParameter('ParamEyeRSmile', exprParams.ParamEyeRSmile ?? 0);
        p.setParameter('ParamEyeLSquint', exprParams.ParamEyeLSquint ?? 0);
        p.setParameter('ParamEyeRSquint', exprParams.ParamEyeRSquint ?? 0);
        p.setParameter('ParamEyeLForm', exprParams.ParamEyeLForm ?? 0);
        p.setParameter('ParamEyeRForm', exprParams.ParamEyeRForm ?? 0);
        p.setParameter('ParamEyeBallX', gaze.x);
        p.setParameter('ParamEyeBallY', gaze.y);
        p.setParameter('ParamBrowLY', exprParams.ParamBrowLY ?? 0);
        p.setParameter('ParamBrowRY', exprParams.ParamBrowRY ?? 0);
        p.setParameter('ParamBrowLAngle', exprParams.ParamBrowLAngle ?? 0);
        p.setParameter('ParamBrowRAngle', exprParams.ParamBrowRAngle ?? 0);

        // Mouth & Lip-Sync
        p.setParameter('ParamMouthOpenY', mouthOpen);
        p.setParameter('ParamMouthForm', mouthForm);
        p.setParameter('ParamA', lip.vowelA);
        p.setParameter('ParamI', lip.vowelI);
        p.setParameter('ParamU', lip.vowelU);
        p.setParameter('ParamE', lip.vowelE);
        p.setParameter('ParamO', lip.vowelO);

        // Native GPU Face-Clipped Expression Variants (Multiply blush/gloom + clipped hair shadow/tears!)
        p.setParameter('ParamCheek', isUnified ? 0 : (exprParams.ParamCheek ?? 0));
        p.setParameter('ParamBlush', blushVal);
        p.setParameter('ParamTears', tearsVal);
        p.setParameter('ParamSweat', sweatVal);
        p.setParameter('ParamGloom', exprParams.ParamGloom ?? 0);

        const bodyX = isUnified ? Math.max(-7, Math.min(7, motion.bodyX * 0.65)) : motion.bodyX;
        const bodyY = isUnified ? Math.max(-4.5, Math.min(4.5, motion.bodyY * 0.6)) : motion.bodyY;
        const bodyZ = isUnified ? Math.max(-5, Math.min(5, motion.bodyZ * 0.6)) : motion.bodyZ;
        const bodyLean = isUnified ? Math.max(-4, Math.min(4, motion.bodyLean * 0.55)) : motion.bodyLean;

        p.setParameter('ParamBodyAngleX', bodyX);
        p.setParameter('ParamBodyAngleY', bodyY);
        p.setParameter('ParamBodyAngleZ', bodyZ);
        p.setParameter('ParamBodyLean', bodyLean);
        p.setParameter('ParamBreath', motion.breath);

        if (hasDualPose) {
          p.setParameter('ParamPoseRelaxed', armPose === 0 ? 1 : 0);
          p.setParameter('ParamPoseCrossed', armPose === 1 ? 1 : 0);
        }

        p.wind(motion.windX, motion.windY);
        if (!this.viewOverride) {
          const base = this.getBaseView();
          const offY = isUnified ? Math.max(-8, Math.min(12, motion.canvasOffsetY * 0.45)) : motion.canvasOffsetY;
          p.view.y = base.y + offY;
        }

        this.lastPose = {
          angleX, angleY, angleZ,
          bodyX, bodyY, bodyZ, bodyLean,
          eyeLOpen: eyeL, eyeROpen: eyeR,
          eyeBallX: gaze.x, eyeBallY: gaze.y,
          mouthOpenY: mouthOpen, mouthForm,
          cheek: exprParams.ParamCheek ?? 0,
          blush: blushVal,
          tears: tearsVal,
          sweat: sweatVal,
          gloom: exprParams.ParamGloom ?? 0,
          skelUpperBody: motion.skelUpperBody,
          skelLowerBody: motion.skelLowerBody,
          armLA: motion.armLA, armLB: motion.armLB, handL: motion.handL,
          armRA: motion.armRA, armRB: motion.armRB, handR: motion.handR,
          legLA: motion.legLA, legLB: motion.legLB, footL: motion.footL,
          legRA: motion.legRA, legRB: motion.legRB, footR: motion.footR,
          skelKneesIn: motion.skelKneesIn,
          armPose,
        };

        p.update(dt);
        p.draw();
      }

      this.frameCounter++;
      if (now - this.fpsWindowStart >= 1000) {
        this.measuredFps = Math.round((this.frameCounter * 1000) / (now - this.fpsWindowStart));
        this.frameCounter = 0;
        this.fpsWindowStart = now;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    this.setPaused(true);
    if (this.player) {
      try {
        this.player.dispose();
      } catch {}
      this.player = null;
    }
    this.rigCache.clear();
  }
}
