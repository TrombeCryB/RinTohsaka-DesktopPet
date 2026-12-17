/**
 * Project RIN — Full-Body Articulated Live2D Motion Controller
 * Drives torso/spine, left & right arms/forearms/hands, left & right thighs/calves/feet,
 * natural breathing, irregular blinking, gaze tracking, 19 desktop behaviors,
 * expression-matched posture choreography, and live speech-synchronized conversational gestures!
 */

import { ZERO_BODY_POSE, type BodyPoseBias } from './expressionSystem';

export interface MotionOutput {
  angleX: number;
  angleY: number;
  angleZ: number;
  bodyX: number;
  bodyY: number;
  bodyZ: number;
  bodyLean: number;       // -10..10 (full PSD2Live range!)
  breath: number;
  blinkMultiplier: number; // 0 (closed) .. 1 (open)
  windX: number;
  windY: number;
  canvasOffsetY: number;
  armLSwing: number;
  armRSwing: number;
  mouthYawn: number;
  // Articulated 15-bone skeleton parameters (anatomically clamped!)
  skelUpperBody: number;  // -16..16
  skelLowerBody: number;  // -12..12
  armLA: number;          // -18..34
  armLB: number;          // -42..48
  handL: number;          // -30..30
  armRA: number;          // -18..34
  armRB: number;          // -42..48
  handR: number;          // -30..30
  legLA: number;          // -12..22
  legLB: number;          // -28..16
  footL: number;          // -20..20
  legRA: number;          // -12..22
  legRB: number;          // -28..16
  footR: number;          // -20..20
  skelKneesIn: number;    // 0..0.32 (safe cap to avoid knee mesh crossing)
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export class MotionController {
  private motionId = 'idle';
  private motionElapsed = 0;
  private totalTime = 0;
  private nextBlinkIn = 3.2;
  private blinkPhase = -1;

  private gazeTarget = { x: 0, y: 0 };
  private gazeCurrent = { x: 0, y: 0 };
  private smoothSpeech = 0;

  setMotion(id: string): void {
    if (this.motionId !== id) {
      this.motionId = id;
      this.motionElapsed = 0;
    }
  }

  getMotion(): string {
    return this.motionId;
  }

  setGazeTarget(x: number, y: number): void {
    this.gazeTarget.x = clamp(x, -1, 1);
    this.gazeTarget.y = clamp(y, -1, 1);
  }

  getGaze(): { x: number; y: number } {
    return { ...this.gazeCurrent };
  }

  update(
    dt: number,
    eyeCloseFloor = 1.0,
    exprBodyPose: Required<BodyPoseBias> = ZERO_BODY_POSE,
    speechEnergy = 0,
  ): MotionOutput {
    this.totalTime += dt;
    this.motionElapsed += dt;

    // Smooth critically damped gaze tracking
    const gRate = 1 - Math.exp(-dt * 7.5);
    this.gazeCurrent.x += (this.gazeTarget.x - this.gazeCurrent.x) * gRate;
    this.gazeCurrent.y += (this.gazeTarget.y - this.gazeCurrent.y) * gRate;

    // Smooth speech envelope for natural conversational arm/head/torso animation
    const sRate = 1 - Math.exp(-dt * 11.0);
    this.smoothSpeech += (clamp(speechEnergy, 0, 1) - this.smoothSpeech) * sRate;
    const sp = this.smoothSpeech;

    // Organic irregular blinking (2.4s .. 6.2s interval, 0.16s blink curve)
    let blinkMult = 1.0;
    if (this.motionId === 'desk_sleep') {
      blinkMult = 0.0;
    } else if (eyeCloseFloor < 0.35) {
      blinkMult = 1.0;
    } else {
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt / 0.16;
        if (this.blinkPhase >= 1) {
          this.blinkPhase = -1;
          this.nextBlinkIn = 2.4 + (Math.sin(this.totalTime * 13.7) * 0.5 + 0.5) * 3.8;
        } else {
          blinkMult =
            this.blinkPhase < 0.42
              ? 1 - this.blinkPhase / 0.42
              : (this.blinkPhase - 0.42) / 0.58;
        }
      } else {
        this.nextBlinkIn -= dt;
        if (this.nextBlinkIn <= 0) {
          this.blinkPhase = 0;
        }
      }
    }

    const t = this.totalTime;
    const mt = this.motionElapsed;
    // Layered organic breathing
    const breath = 0.5 + 0.42 * Math.sin(t * 1.48) + 0.08 * Math.sin(t * 0.57);
    // Slow natural standing weight-shift wave (~7.5s period so she NEVER looks frozen!)
    const sway = Math.sin(t * 0.84);
    const sway2 = Math.sin(t * 0.47 + 1.3);
    const energy = exprBodyPose.gestureEnergy ?? 1.0;

    // 1. Living Idle Base + Expression-Matched Full-Body Posture
    let angleX = this.gazeCurrent.x * 20 + sway2 * 2.4;
    let angleY = this.gazeCurrent.y * 13 + Math.sin(t * 0.62 + 1.1) * 1.6;
    let angleZ = this.gazeCurrent.x * -3.8 + sway * 2.1;

    let bodyX = this.gazeCurrent.x * 5.5 + sway * 2.0 + exprBodyPose.bodyX;
    let bodyY = Math.sin(t * 1.48 - 0.4) * 2.0 + exprBodyPose.bodyY;
    let bodyZ = sway * 2.2 + exprBodyPose.bodyZ;
    let bodyLean = Math.sin(t * 0.65) * 1.2 + exprBodyPose.bodyLean;

    let skelUpperBody = sway * 2.4 + this.gazeCurrent.x * 3.0 + exprBodyPose.skelUpperBody;
    let skelLowerBody = -sway * 2.2 + exprBodyPose.skelLowerBody;

    // Natural subtle breathing/living arm sway + expression arm posture
    let armLA = exprBodyPose.armLA + Math.sin(t * 1.48 - 0.5) * 2.4 + sway2 * 1.8;
    let armLB = exprBodyPose.armLB + Math.sin(t * 1.48 - 1.0) * 3.2;
    let handL = exprBodyPose.handL + Math.sin(t * 1.15) * 4.0;
    let armRA = exprBodyPose.armRA + Math.sin(t * 1.48 - 0.2) * 2.4 - sway2 * 1.8;
    let armRB = exprBodyPose.armRB + Math.sin(t * 1.48 - 0.8) * 3.2;
    let handR = exprBodyPose.handR - Math.sin(t * 1.15 + 0.6) * 4.0;

    // Natural subtle leg weight-shift + expression leg stance
    const shiftL = Math.max(0, sway);
    const shiftR = Math.max(0, -sway);
    let legLA = exprBodyPose.legLA + shiftL * 2.6;
    let legLB = exprBodyPose.legLB - shiftL * 3.2;
    let footL = exprBodyPose.footL + shiftL * 2.0;
    let legRA = exprBodyPose.legRA + shiftR * 2.6;
    let legRB = exprBodyPose.legRB - shiftR * 3.2;
    let footR = exprBodyPose.footR - shiftR * 2.0;
    let skelKneesIn = exprBodyPose.skelKneesIn;

    let windX = Math.sin(t * 0.45) * 16 + sway * 8;
    let windY = 0;
    let canvasOffsetY = 0;
    let armLSwing = Math.sin(t * 1.48) * 0.14;
    let armRSwing = -Math.sin(t * 1.48) * 0.14;
    let mouthYawn = 0;

    // 2. Live Speech-Synchronized Conversational Body, Arm & Leg Energy!
    if (sp > 0.03) {
      const talkPulse = Math.sin(t * 5.8) * sp * energy;
      const talkWave = Math.sin(t * 3.4 + 0.7) * sp * energy;
      angleY += Math.sin(t * 7.2) * 3.8 * sp * energy;
      angleZ += talkWave * 4.5;
      bodyY += sp * 2.2 * energy;
      bodyLean += sp * 2.0 * energy;
      skelUpperBody += talkWave * 3.6;
      // Expressive alternating conversational hand/arm gestures while speaking Japanese!
      armLA += (4.5 + talkPulse * 5.5) * sp * energy;
      armLB += talkWave * 9.0;
      handL += Math.sin(t * 8.5) * 10.0 * sp * energy;
      armRA += (4.0 - talkPulse * 5.0) * sp * energy;
      armRB -= talkWave * 8.5;
      handR -= Math.sin(t * 8.5 + 0.9) * 10.0 * sp * energy;
      armLSwing += talkPulse * 0.35;
      armRSwing -= talkPulse * 0.35;
      // Subtle grounded weight bounce in knees when speaking emphatically
      legLA += sp * 2.2 * energy;
      legLB -= sp * 3.0 * energy;
      legRA += sp * 1.8 * energy;
      legRB -= sp * 2.5 * energy;
      windX += talkWave * 28;
    }

    // 3. Explicit Desktop & Gesture Motions (smooth 0.32s enter envelope, full torso/arm/leg animation!)
    const env = Math.min(1, mt / 0.32);

    switch (this.motionId) {
      case 'greeting': {
        const bow = Math.sin(Math.min(Math.PI, mt * 1.9)) * env;
        const wave = Math.sin(mt * 8.5) * env;
        angleY -= bow * 11;
        angleZ += wave * 4;
        bodyY -= bow * 4;
        bodyLean += bow * 4.2;
        skelUpperBody += bow * 6;
        // Cheerful right-hand wave + gentle step!
        armLA = 26 * env + wave * 6;
        armLB = 36 * env + wave * 12;
        handL = wave * 24;
        armRA = 6 * env;
        armRB = -14 * env;
        legLA = 10 * env;
        legLB = -14 * env;
        footL = 8 * env;
        armLSwing = wave * 0.7;
        if (mt > 2.8) this.motionId = 'idle';
        break;
      }
      case 'nod': {
        const n = Math.sin(mt * 7.8) * Math.exp(-mt * 1.15);
        angleY += n * 16;
        bodyY += n * 3.5;
        bodyLean += Math.max(0, -n) * 3.0;
        skelUpperBody += n * 3.5;
        armLA += Math.abs(n) * 6;
        armRA += Math.abs(n) * 6;
        if (mt > 1.9) this.motionId = 'idle';
        break;
      }
      case 'shake_head': {
        const s = Math.sin(mt * 9.8) * Math.exp(-mt * 1.1);
        angleX += s * 22;
        angleZ += s * 5;
        bodyX += s * 4.5;
        skelUpperBody += s * 5.5;
        armLA = 14 * env + s * 10;
        armLB = 22 * env + s * 14;
        armRA = 14 * env - s * 10;
        armRB = 22 * env - s * 14;
        windX += s * 105;
        if (mt > 2.1) this.motionId = 'idle';
        break;
      }
      case 'think': {
        angleX = angleX * 0.35 + 10 * env;
        angleY = angleY * 0.35 + 6 * env;
        angleZ -= 8 * env;
        bodyX = 5 * env;
        bodyLean = 2.5 * env;
        skelUpperBody = 6 * env;
        skelLowerBody = 4 * env;
        // Right hand raised thoughtfully toward chin, left tucked at waist, thoughtful leg stance
        armRA = 16 * env;
        armRB = -38 * env;
        handR = 18 * env;
        armLA = -6 * env;
        armLB = -20 * env;
        legLA = 9 * env;
        legLB = -13 * env;
        footL = 7 * env;
        armRSwing = 0.45 * env;
        break;
      }
      case 'arms_crossed': {
        angleX = angleX * 0.65 - 6 * env;
        angleY += 3 * env;
        bodyX = -5 * env;
        bodyLean = -3.2 * env;
        skelUpperBody = -6 * env;
        skelLowerBody = -6 * env;
        // Arms folded sharply across torso, cool cocked hip & leg shift
        armLA = -14 * env;
        armLB = -36 * env;
        handL = -16 * env;
        armRA = -14 * env;
        armRB = -36 * env;
        handR = -16 * env;
        legLA = 12 * env;
        legLB = -13 * env;
        footL = 9 * env;
        armLSwing = -0.35 * env;
        armRSwing = 0.35 * env;
        break;
      }
      case 'hair_tuck': {
        const wv = Math.sin(Math.min(Math.PI, mt * 1.25)) * env;
        angleZ += wv * 11;
        angleX += wv * 9;
        skelUpperBody += wv * 6;
        // Left hand lifts gracefully to tuck chestnut side lock behind ear!
        armLA = 20 * wv;
        armLB = -38 * wv;
        handL = 22 * wv;
        armRA = 4 * wv;
        legRA = 8 * wv;
        legRB = -11 * wv;
        windX += wv * 75;
        armLSwing = wv * 0.65;
        if (mt > 2.8) this.motionId = 'idle';
        break;
      }
      case 'stretch': {
        const st = Math.sin(Math.min(Math.PI, mt * 0.95)) * env;
        angleY += st * 14;
        bodyY += st * 8.5;
        bodyLean -= st * 5.5;
        skelUpperBody += Math.sin(mt * 2.2) * 5 * st;
        canvasOffsetY = -st * 10;
        // Full refreshing two-arm stretch + tiptoe leg extension!
        armLA = 32 * st;
        armLB = 38 * st;
        handL = 20 * st;
        armRA = 32 * st;
        armRB = 38 * st;
        handR = 20 * st;
        legLA = 8 * st;
        legLB = 8 * st;
        footL = -14 * st;
        legRA = 8 * st;
        legRB = 8 * st;
        footR = -14 * st;
        armLSwing = st * 0.85;
        armRSwing = -st * 0.85;
        if (mt > 3.3) this.motionId = 'idle';
        break;
      }
      case 'yawn': {
        const yw = Math.sin(Math.min(Math.PI, mt * 1.1)) * env;
        angleY += yw * 10;
        angleZ += yw * 8;
        bodyLean -= yw * 3.5;
        skelUpperBody += yw * 6;
        // Hand lightly covers yawn
        armRA = 16 * yw;
        armRB = -38 * yw;
        handR = 16 * yw;
        legLA = 6 * yw;
        legLB = -9 * yw;
        mouthYawn = yw * 0.78;
        blinkMult *= Math.max(0.15, 1 - yw * 0.85);
        if (mt > 3.0) this.motionId = 'idle';
        break;
      }
      case 'observe': {
        const scan = Math.sin(mt * 1.15) * env;
        angleX = scan * 24;
        angleZ = scan * 4.5;
        bodyX = scan * 6.5;
        skelUpperBody = scan * 8;
        skelLowerBody = -scan * 4;
        armLA = 8 + Math.max(0, scan) * 8;
        armRA = 8 + Math.max(0, -scan) * 8;
        legLA = 6 + Math.max(0, scan) * 6;
        legLB = -8 - Math.max(0, scan) * 6;
        legRA = 6 + Math.max(0, -scan) * 6;
        legRB = -8 - Math.max(0, -scan) * 6;
        break;
      }
      case 'sit_edge': {
        // Seated calmly on desktop edge with rhythmic relaxed dangling-leg swing!
        canvasOffsetY = 20 * env;
        bodyLean = 3.2 * env;
        bodyZ += Math.sin(t * 1.3) * 2.8 * env;
        angleZ += Math.sin(t * 1.3 - 0.5) * 3.5 * env;
        skelUpperBody = Math.sin(t * 1.3) * 4.5 * env;
        armLA = 6 * env;
        armLB = -12 * env;
        armRA = 6 * env;
        armRB = -12 * env;
        // Alternating relaxed seated leg kick!
        const kick = Math.sin(t * 2.1);
        legLA = 14 * env + kick * 5 * env;
        legLB = -20 * env + kick * 10 * env;
        footL = kick * 12 * env;
        legRA = 14 * env - kick * 5 * env;
        legRB = -20 * env - kick * 10 * env;
        footR = -kick * 12 * env;
        break;
      }
      case 'desk_sleep': {
        canvasOffsetY = 34 * env;
        angleY = -18 * env + Math.sin(t * 0.72) * 1.5;
        angleZ = 16 * env + Math.sin(t * 0.72) * 1.2;
        bodyLean = 5.5 * env;
        bodyY = -5 * env + Math.sin(t * 0.72) * 1.8;
        skelUpperBody = 9 * env + Math.sin(t * 0.72) * 1.5;
        armLA = -8 * env;
        armLB = -32 * env;
        armRA = -8 * env;
        armRB = -32 * env;
        legLA = 6 * env;
        legLB = -12 * env;
        legRA = 6 * env;
        legRB = -12 * env;
        break;
      }
      case 'laptop_work':
      case 'typing': {
        angleY = -9 * env + Math.sin(t * 2.4) * 1.4;
        angleX = Math.sin(t * 0.9) * 6 * env;
        bodyLean = 4.2 * env;
        skelUpperBody = Math.sin(t * 0.9) * 3.5 * env;
        // Rapid alternating typing forearms & wrists!
        armLA = 8 * env + Math.sin(t * 12.0) * 3.5 * env;
        armLB = -28 * env + Math.sin(t * 12.0) * 7.5 * env;
        handL = Math.sin(t * 14.0) * 14 * env;
        armRA = 8 * env + Math.cos(t * 12.0) * 3.5 * env;
        armRB = -28 * env + Math.cos(t * 12.0) * 7.5 * env;
        handR = Math.cos(t * 14.0) * 14 * env;
        armLSwing = Math.sin(t * 12.0) * 0.22 * env;
        armRSwing = Math.cos(t * 12.0) * 0.22 * env;
        legLA = 6 * env;
        legLB = -10 * env;
        legRA = 6 * env;
        legRB = -10 * env;
        break;
      }
      case 'read_notes': {
        angleY = -11 * env;
        angleX = Math.sin(t * 0.85) * 9 * env;
        angleZ = -5 * env;
        bodyLean = 3.0 * env;
        skelUpperBody = -4 * env;
        armLA = 12 * env;
        armLB = -32 * env;
        handL = 16 * env;
        armRA = 10 * env;
        armRB = -26 * env;
        handR = -12 * env;
        legLA = 7 * env;
        legLB = -9 * env;
        break;
      }
      case 'check_phone': {
        angleX = -12 * env;
        angleY = -8 * env;
        angleZ = 6 * env;
        bodyX = -4 * env;
        skelUpperBody = -5 * env;
        armRA = 16 * env;
        armRB = -38 * env;
        handR = 16 * env;
        armLA = -4 * env;
        armLB = -12 * env;
        legRA = 8 * env;
        legRB = -11 * env;
        armRSwing = 0.45 * env;
        break;
      }
      case 'drink_dr_pepper': {
        const sip = Math.sin(Math.min(Math.PI, mt * 1.05)) * env;
        angleY += sip * 11;
        angleX += sip * 6;
        bodyLean -= sip * 2.5;
        skelUpperBody += sip * 5;
        armLA = 22 * sip;
        armLB = -40 * sip;
        handL = 22 * sip;
        armRA = 6 * sip;
        legLA = 8 * sip;
        legLB = -11 * sip;
        armLSwing = sip * 0.65;
        if (mt > 3.2) this.motionId = 'idle';
        break;
      }
      case 'zone_out': {
        angleX = 12 * env + Math.sin(t * 0.28) * 3.5;
        angleY = 6 * env;
        angleZ = 7 * env;
        bodyLean = -3.0 * env;
        skelUpperBody = 6 * env + Math.sin(t * 0.35) * 2;
        armLA = 3 * env;
        armRA = 3 * env;
        legRA = 8 * env;
        legRB = -10 * env;
        break;
      }
      case 'look_user': {
        angleX = this.gazeCurrent.x * 16;
        angleY = this.gazeCurrent.y * 10 + 3 * env;
        bodyLean = 3.5 * env;
        skelUpperBody = this.gazeCurrent.x * 5;
        armLA = 8 * env;
        armLB = 10 * env;
        armRA = 8 * env;
        armRB = 10 * env;
        break;
      }
      default:
        break;
    }

    return {
      angleX: clamp(angleX, -30, 30),
      angleY: clamp(angleY, -20, 20),
      angleZ: clamp(angleZ, -30, 30),
      bodyX: clamp(bodyX, -10, 10),
      bodyY: clamp(bodyY, -10, 10),
      bodyZ: clamp(bodyZ, -10, 10),
      bodyLean: clamp(bodyLean, -10, 10),
      breath,
      blinkMultiplier: clamp(blinkMult, 0, 1),
      windX,
      windY,
      canvasOffsetY,
      armLSwing: clamp(armLSwing, -1, 1),
      armRSwing: clamp(armRSwing, -1, 1),
      mouthYawn: clamp(mouthYawn, 0, 1),
      skelUpperBody: clamp(skelUpperBody, -10, 10),
      skelLowerBody: clamp(skelLowerBody, -8, 8),
      armLA: clamp(armLA, -8, 22),
      armLB: clamp(armLB, -20, 26),
      handL: clamp(handL, -20, 20),
      armRA: clamp(armRA, -8, 22),
      armRB: clamp(armRB, -20, 26),
      handR: clamp(handR, -20, 20),
      legLA: clamp(legLA, -8, 14),
      legLB: clamp(legLB, -18, 12),
      footL: clamp(footL, -14, 14),
      legRA: clamp(legRA, -8, 14),
      legRB: clamp(legRB, -18, 12),
      footR: clamp(footR, -14, 14),
      skelKneesIn: clamp(skelKneesIn, 0, 0.16),
    };
  }
}
