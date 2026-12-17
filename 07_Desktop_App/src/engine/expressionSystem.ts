/**
 * Project RIN — 20 Continuous & Blendable Live2D Expressions + Matched Full-Body Choreography
 * Drives native Live2D facial parameters (including face-clipped ParamBlush/ParamTears/ParamSweat
 * rendered inside WebGL under front hair) AND matched torso, arm, hand, and leg bone postures!
 */

export type ExpressionName =
  | 'Neutral'
  | 'Thinking'
  | 'Curious'
  | 'Confused'
  | 'Surprised'
  | 'Annoyed'
  | 'Angry'
  | 'Tsundere'
  | 'Embarrassed'
  | 'Smirk'
  | 'Smile'
  | 'Happy'
  | 'Laugh'
  | 'Sad'
  | 'Crying'
  | 'Tired'
  | 'Sleepy'
  | 'Disdain'
  | 'Focused'
  | 'Determined';

export interface BodyPoseBias {
  bodyX?: number;          // -10..10
  bodyY?: number;          // -10..10
  bodyZ?: number;          // -10..10
  bodyLean?: number;       // -10..10
  skelUpperBody?: number;  // -14..14 (safe anatomical torso lean)
  skelLowerBody?: number;  // -10..10 (hip weight shift)
  armLA?: number;          // -16..32 (+ outward/up, - tucked inward)
  armLB?: number;          // -38..48 (+ bend outward/up, - bend inward toward torso)
  handL?: number;          // -28..28
  armRA?: number;          // -16..32
  armRB?: number;          // -38..48
  handR?: number;          // -28..28
  legLA?: number;          // -10..18
  legLB?: number;          // -22..14
  footL?: number;          // -16..16
  legRA?: number;          // -10..18
  legRB?: number;          // -22..14
  footR?: number;          // -16..16
  skelKneesIn?: number;    // 0..0.32 (strictly capped to prevent knee mesh crossing!)
  gestureEnergy?: number;  // 0.3..1.6 multiplier for speech-driven arm/torso animation
}

export interface ExpressionDefinition {
  id: ExpressionName;
  labelCn: string;
  voiceId: string;
  /** Target Live2D facial parameter overrides/offsets */
  params: Record<string, number>;
  /** Optional head pose bias (added smoothly to gaze/motion) */
  headBias?: { x?: number; y?: number; z?: number };
  /** Matched torso, arm, hand, and leg choreography for this expression & Japanese dialogue */
  bodyPose: BodyPoseBias;
  /** Whether blink is suppressed (e.g. Laugh / Sleepy closed eyes) */
  eyeCloseFloor?: number;
}

export const ZERO_BODY_POSE: Required<BodyPoseBias> = {
  bodyX: 0,
  bodyY: 0,
  bodyZ: 0,
  bodyLean: 0,
  skelUpperBody: 0,
  skelLowerBody: 0,
  armLA: 0,
  armLB: 0,
  handL: 0,
  armRA: 0,
  armRB: 0,
  handR: 0,
  legLA: 0,
  legLB: 0,
  footL: 0,
  legRA: 0,
  legRB: 0,
  footR: 0,
  skelKneesIn: 0,
  gestureEnergy: 1.0,
};

export const EXPRESSIONS: ExpressionDefinition[] = [
  {
    id: 'Neutral',
    labelCn: '默认冷静',
    voiceId: 'expr_neutral',
    params: {
      ParamEyeLOpen: 1.0, ParamEyeROpen: 1.0, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0, ParamEyeRSquint: 0, ParamEyeLForm: 0, ParamEyeRForm: 0,
      ParamBrowLY: 0, ParamBrowRY: 0, ParamBrowLAngle: 0, ParamBrowRAngle: 0,
      ParamMouthForm: 0.0, ParamMouthOpenY: 0, ParamCheek: 0, ParamBlush: 0,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 0, y: 0, z: 0 },
    bodyPose: {
      bodyX: 0, bodyY: 0, bodyZ: 0, bodyLean: 0,
      skelUpperBody: 0, skelLowerBody: 1.5,
      armLA: 3, armLB: 4, handL: 4,
      armRA: 2, armRB: 3, handR: -4,
      legLA: 2, legLB: -3, footL: 2,
      legRA: 3, legRB: -4, footR: -2,
      skelKneesIn: 0, gestureEnergy: 0.8,
    },
  },
  {
    id: 'Thinking',
    labelCn: '理性思考',
    voiceId: 'expr_thinking',
    params: {
      ParamEyeLOpen: 0.90, ParamEyeROpen: 0.90, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0.14, ParamEyeRSquint: 0.14, ParamEyeLForm: 0, ParamEyeRForm: 0,
      ParamBrowLY: 0.16, ParamBrowRY: -0.20, ParamBrowLAngle: 0.10, ParamBrowRAngle: -0.24,
      ParamMouthForm: -0.18, ParamMouthOpenY: 0, ParamCheek: 0, ParamBlush: 0,
      ParamGloom: 0.06, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 8, y: 5, z: -7 },
    bodyPose: {
      bodyX: 5, bodyY: 1, bodyZ: -3, bodyLean: 2.2,
      skelUpperBody: 5.5, skelLowerBody: 4,
      armLA: -5, armLB: -16, handL: 8,
      armRA: 14, armRB: -34, handR: 16,
      legLA: 8, legLB: -11, footL: 6,
      legRA: 2, legRB: -4, footR: -3,
      skelKneesIn: 0, gestureEnergy: 0.9,
    },
  },
  {
    id: 'Curious',
    labelCn: '好奇',
    voiceId: 'expr_curious',
    params: {
      ParamEyeLOpen: 1.08, ParamEyeROpen: 1.08, ParamEyeLSmile: 0.08, ParamEyeRSmile: 0.08,
      ParamEyeLSquint: 0, ParamEyeRSquint: 0, ParamEyeLForm: 0.15, ParamEyeRForm: 0.15,
      ParamBrowLY: 0.45, ParamBrowRY: 0.32, ParamBrowLAngle: 0.20, ParamBrowRAngle: 0.15,
      ParamMouthForm: 0.24, ParamMouthOpenY: 0.06, ParamCheek: 0.08, ParamBlush: 0.08,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: -5, y: 4, z: 9 },
    bodyPose: {
      bodyX: -4, bodyY: 3, bodyZ: 4, bodyLean: 5.2,
      skelUpperBody: -6, skelLowerBody: -3,
      armLA: 14, armLB: 18, handL: 14,
      armRA: 12, armRB: 14, handR: 12,
      legLA: 6, legLB: -10, footL: 5,
      legRA: 5, legRB: -8, footR: -4,
      skelKneesIn: 0.06, gestureEnergy: 1.15,
    },
  },
  {
    id: 'Confused',
    labelCn: '困惑',
    voiceId: 'expr_confused',
    params: {
      ParamEyeLOpen: 0.96, ParamEyeROpen: 0.86, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0.08, ParamEyeRSquint: 0.18, ParamEyeLForm: 0, ParamEyeRForm: 0,
      ParamBrowLY: 0.36, ParamBrowRY: -0.26, ParamBrowLAngle: 0.34, ParamBrowRAngle: -0.28,
      ParamMouthForm: -0.34, ParamMouthOpenY: 0.04, ParamCheek: 0, ParamBlush: 0,
      ParamGloom: 0.12, ParamTears: 0, ParamSweat: 1,
    },
    headBias: { x: 6, y: 2, z: 11 },
    bodyPose: {
      bodyX: 4, bodyY: -1, bodyZ: 5, bodyLean: -2.0,
      skelUpperBody: 7, skelLowerBody: -4,
      armLA: 18, armLB: 24, handL: 18,
      armRA: 16, armRB: 20, handR: 15,
      legLA: 4, legLB: -6, footL: -4,
      legRA: 9, legRB: -12, footR: 8,
      skelKneesIn: 0.08, gestureEnergy: 1.1,
    },
  },
  {
    id: 'Surprised',
    labelCn: '惊讶',
    voiceId: 'expr_surprised',
    params: {
      ParamEyeLOpen: 1.12, ParamEyeROpen: 1.12, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0, ParamEyeRSquint: 0, ParamEyeLForm: 0.25, ParamEyeRForm: 0.25,
      ParamBrowLY: 0.82, ParamBrowRY: 0.82, ParamBrowLAngle: 0.28, ParamBrowRAngle: 0.28,
      ParamMouthForm: -0.10, ParamMouthOpenY: 0.42, ParamCheek: 0.18, ParamBlush: 0.22,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 1,
    },
    headBias: { x: 0, y: 8, z: -3 },
    bodyPose: {
      bodyX: 0, bodyY: 6.5, bodyZ: -2, bodyLean: -6.2,
      skelUpperBody: -5, skelLowerBody: 0,
      armLA: 28, armLB: 36, handL: 22,
      armRA: 28, armRB: 34, handR: 22,
      legLA: 12, legLB: -18, footL: 8,
      legRA: 12, legRB: -18, footR: -8,
      skelKneesIn: 0.05, gestureEnergy: 1.45,
    },
  },
  {
    id: 'Annoyed',
    labelCn: '不悦',
    voiceId: 'expr_annoyed',
    params: {
      ParamEyeLOpen: 0.84, ParamEyeROpen: 0.84, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0.28, ParamEyeRSquint: 0.28, ParamEyeLForm: -0.18, ParamEyeRForm: -0.18,
      ParamBrowLY: -0.42, ParamBrowRY: -0.42, ParamBrowLAngle: -0.58, ParamBrowRAngle: -0.58,
      ParamMouthForm: -0.54, ParamMouthOpenY: 0, ParamCheek: 0, ParamBlush: 0,
      ParamGloom: 0.38, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: -7, y: -4, z: -4 },
    bodyPose: {
      bodyX: -6, bodyY: -1, bodyZ: -3, bodyLean: -2.8,
      skelUpperBody: -6, skelLowerBody: -6,
      armLA: -11, armLB: -30, handL: -12,
      armRA: -11, armRB: -30, handR: -12,
      legLA: 10, legLB: -11, footL: 8,
      legRA: 2, legRB: -4, footR: -4,
      skelKneesIn: 0, gestureEnergy: 0.95,
    },
  },
  {
    id: 'Angry',
    labelCn: '生气',
    voiceId: 'expr_angry',
    params: {
      ParamEyeLOpen: 0.96, ParamEyeROpen: 0.96, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0.24, ParamEyeRSquint: 0.24, ParamEyeLForm: -0.28, ParamEyeRForm: -0.28,
      ParamBrowLY: -0.72, ParamBrowRY: -0.72, ParamBrowLAngle: -0.88, ParamBrowRAngle: -0.88,
      ParamMouthForm: -0.78, ParamMouthOpenY: 0.24, ParamCheek: 0.25, ParamBlush: 0.30,
      ParamGloom: 0.36, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 0, y: -7, z: 3 },
    bodyPose: {
      bodyX: 3, bodyY: -3.5, bodyZ: 3, bodyLean: 6.8,
      skelUpperBody: 8, skelLowerBody: 5,
      armLA: 22, armLB: 26, handL: -18,
      armRA: 24, armRB: -22, handR: -20,
      legLA: 12, legLB: -12, footL: 8,
      legRA: 12, legRB: -12, footR: -8,
      skelKneesIn: 0, gestureEnergy: 1.55,
    },
  },
  {
    id: 'Tsundere',
    labelCn: '傲娇',
    voiceId: 'expr_tsundere',
    params: {
      ParamEyeLOpen: 0.94, ParamEyeROpen: 0.94, ParamEyeLSmile: 0.05, ParamEyeRSmile: 0.05,
      ParamEyeLSquint: 0.12, ParamEyeRSquint: 0.12, ParamEyeLForm: -0.10, ParamEyeRForm: -0.10,
      ParamBrowLY: -0.28, ParamBrowRY: -0.22, ParamBrowLAngle: -0.42, ParamBrowRAngle: -0.34,
      ParamMouthForm: -0.38, ParamMouthOpenY: 0, ParamCheek: 0.72, ParamBlush: 0.92,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 14, y: -3, z: -8 },
    bodyPose: {
      bodyX: 8.5, bodyY: 0, bodyZ: -5, bodyLean: -2.2,
      skelUpperBody: 8.5, skelLowerBody: -5,
      armLA: 10, armLB: -28, handL: 16,
      armRA: -8, armRB: -24, handR: -14,
      legLA: 3, legLB: -6, footL: -5,
      legRA: 10, legRB: -13, footR: -8,
      skelKneesIn: 0.24, gestureEnergy: 1.25,
    },
  },
  {
    id: 'Embarrassed',
    labelCn: '害羞脸红',
    voiceId: 'expr_embarrassed',
    params: {
      ParamEyeLOpen: 0.90, ParamEyeROpen: 0.90, ParamEyeLSmile: 0.14, ParamEyeRSmile: 0.14,
      ParamEyeLSquint: 0.06, ParamEyeRSquint: 0.06, ParamEyeLForm: 0.10, ParamEyeRForm: 0.10,
      ParamBrowLY: 0.28, ParamBrowRY: 0.28, ParamBrowLAngle: 0.50, ParamBrowRAngle: 0.50,
      ParamMouthForm: -0.20, ParamMouthOpenY: 0, ParamCheek: 0.95, ParamBlush: 1.0,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 1,
    },
    headBias: { x: -10, y: -8, z: 7 },
    bodyPose: {
      bodyX: -7, bodyY: -2, bodyZ: 5, bodyLean: -4.4,
      skelUpperBody: -7.5, skelLowerBody: 4,
      armLA: -10, armLB: -34, handL: 18,
      armRA: -10, armRB: -34, handR: 18,
      legLA: 6, legLB: -10, footL: -6,
      legRA: 6, legRB: -10, footR: 6,
      skelKneesIn: 0.28, gestureEnergy: 1.15,
    },
  },
  {
    id: 'Smirk',
    labelCn: '轻微得意',
    voiceId: 'expr_smirk',
    params: {
      ParamEyeLOpen: 0.90, ParamEyeROpen: 0.96, ParamEyeLSmile: 0.28, ParamEyeRSmile: 0.20,
      ParamEyeLSquint: 0.16, ParamEyeRSquint: 0.08, ParamEyeLForm: 0, ParamEyeRForm: 0,
      ParamBrowLY: 0.26, ParamBrowRY: -0.14, ParamBrowLAngle: -0.14, ParamBrowRAngle: -0.24,
      ParamMouthForm: 0.65, ParamMouthOpenY: 0, ParamCheek: 0.12, ParamBlush: 0.12,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 9, y: 5, z: 6 },
    bodyPose: {
      bodyX: 6.5, bodyY: 2.5, bodyZ: 4, bodyLean: -3.4,
      skelUpperBody: 6.5, skelLowerBody: -7,
      armLA: 12, armLB: 16, handL: 14,
      armRA: 14, armRB: -32, handR: -15,
      legLA: 2, legLB: -4, footL: -4,
      legRA: 12, legRB: -14, footR: 10,
      skelKneesIn: 0, gestureEnergy: 1.15,
    },
  },
  {
    id: 'Smile',
    labelCn: '微笑',
    voiceId: 'expr_smile',
    params: {
      ParamEyeLOpen: 0.96, ParamEyeROpen: 0.96, ParamEyeLSmile: 0.48, ParamEyeRSmile: 0.48,
      ParamEyeLSquint: 0, ParamEyeRSquint: 0, ParamEyeLForm: 0.12, ParamEyeRForm: 0.12,
      ParamBrowLY: 0.22, ParamBrowRY: 0.22, ParamBrowLAngle: 0.16, ParamBrowRAngle: 0.16,
      ParamMouthForm: 0.72, ParamMouthOpenY: 0, ParamCheek: 0.22, ParamBlush: 0.24,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 0, y: 2, z: 4 },
    bodyPose: {
      bodyX: 2, bodyY: 2, bodyZ: 3, bodyLean: 2.8,
      skelUpperBody: 4, skelLowerBody: 2,
      armLA: 10, armLB: 14, handL: 10,
      armRA: 10, armRB: 14, handR: 10,
      legLA: 5, legLB: -7, footL: 4,
      legRA: 4, legRB: -6, footR: -4,
      skelKneesIn: 0.04, gestureEnergy: 1.05,
    },
  },
  {
    id: 'Happy',
    labelCn: '开心',
    voiceId: 'expr_happy',
    params: {
      ParamEyeLOpen: 0.90, ParamEyeROpen: 0.90, ParamEyeLSmile: 0.78, ParamEyeRSmile: 0.78,
      ParamEyeLSquint: 0, ParamEyeRSquint: 0, ParamEyeLForm: 0.22, ParamEyeRForm: 0.22,
      ParamBrowLY: 0.42, ParamBrowRY: 0.42, ParamBrowLAngle: 0.26, ParamBrowRAngle: 0.26,
      ParamMouthForm: 0.92, ParamMouthOpenY: 0.28, ParamCheek: 0.42, ParamBlush: 0.48,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 3, y: 6, z: 7 },
    bodyPose: {
      bodyX: 3, bodyY: 6, bodyZ: 5, bodyLean: 3.8,
      skelUpperBody: 6.5, skelLowerBody: 4,
      armLA: 24, armLB: 32, handL: 20,
      armRA: 24, armRB: 32, handR: 20,
      legLA: 14, legLB: -20, footL: 10,
      legRA: 6, legRB: -9, footR: -5,
      skelKneesIn: 0.06, gestureEnergy: 1.4,
    },
  },
  {
    id: 'Laugh',
    labelCn: '轻笑',
    voiceId: 'expr_laugh',
    params: {
      ParamEyeLOpen: 0.06, ParamEyeROpen: 0.06, ParamEyeLSmile: 1.0, ParamEyeRSmile: 1.0,
      ParamEyeLSquint: 0, ParamEyeRSquint: 0, ParamEyeLForm: 0.20, ParamEyeRForm: 0.20,
      ParamBrowLY: 0.48, ParamBrowRY: 0.48, ParamBrowLAngle: 0.32, ParamBrowRAngle: 0.32,
      ParamMouthForm: 1.0, ParamMouthOpenY: 0.40, ParamCheek: 0.55, ParamBlush: 0.62,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 0, y: 7, z: 8 },
    bodyPose: {
      bodyX: -2, bodyY: 4.5, bodyZ: 5.5, bodyLean: 2.5,
      skelUpperBody: 7.5, skelLowerBody: -3,
      armLA: 16, armLB: -26, handL: 16,
      armRA: 16, armRB: -26, handR: 16,
      legLA: 9, legLB: -13, footL: 6,
      legRA: 9, legRB: -13, footR: -6,
      skelKneesIn: 0.10, gestureEnergy: 1.35,
    },
    eyeCloseFloor: 0.06,
  },
  {
    id: 'Sad',
    labelCn: '失落',
    voiceId: 'expr_sad',
    params: {
      ParamEyeLOpen: 0.80, ParamEyeROpen: 0.80, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0.12, ParamEyeRSquint: 0.12, ParamEyeLForm: 0.15, ParamEyeRForm: 0.15,
      ParamBrowLY: 0.18, ParamBrowRY: 0.18, ParamBrowLAngle: 0.74, ParamBrowRAngle: 0.74,
      ParamMouthForm: -0.64, ParamMouthOpenY: 0, ParamCheek: 0, ParamBlush: 0,
      ParamGloom: 0.46, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: -4, y: -10, z: -5 },
    bodyPose: {
      bodyX: -3, bodyY: -5.5, bodyZ: -4, bodyLean: -4.2,
      skelUpperBody: -6.5, skelLowerBody: -2,
      armLA: -6, armLB: -14, handL: -10,
      armRA: -6, armRB: -14, handR: -10,
      legLA: 4, legLB: -7, footL: -5,
      legRA: 4, legRB: -7, footR: 5,
      skelKneesIn: 0.18, gestureEnergy: 0.55,
    },
  },
  {
    id: 'Crying',
    labelCn: '流泪',
    voiceId: 'expr_crying',
    params: {
      ParamEyeLOpen: 0.74, ParamEyeROpen: 0.74, ParamEyeLSmile: 0.10, ParamEyeRSmile: 0.10,
      ParamEyeLSquint: 0.16, ParamEyeRSquint: 0.16, ParamEyeLForm: 0.22, ParamEyeRForm: 0.22,
      ParamBrowLY: 0.30, ParamBrowRY: 0.30, ParamBrowLAngle: 0.88, ParamBrowRAngle: 0.88,
      ParamMouthForm: -0.78, ParamMouthOpenY: 0.16, ParamCheek: 0.35, ParamBlush: 0.44,
      ParamGloom: 0.32, ParamTears: 1.0, ParamSweat: 0,
    },
    headBias: { x: 0, y: -12, z: -7 },
    bodyPose: {
      bodyX: -4, bodyY: -6.5, bodyZ: -6, bodyLean: -5.0,
      skelUpperBody: -8, skelLowerBody: 3,
      armLA: -8, armLB: -24, handL: -10,
      armRA: 16, armRB: -38, handR: 20,
      legLA: 5, legLB: -9, footL: -6,
      legRA: 7, legRB: -11, footR: 6,
      skelKneesIn: 0.24, gestureEnergy: 0.75,
    },
  },
  {
    id: 'Tired',
    labelCn: '疲惫',
    voiceId: 'expr_tired',
    params: {
      ParamEyeLOpen: 0.66, ParamEyeROpen: 0.66, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0.22, ParamEyeRSquint: 0.22, ParamEyeLForm: 0, ParamEyeRForm: 0,
      ParamBrowLY: -0.22, ParamBrowRY: -0.22, ParamBrowLAngle: 0.38, ParamBrowRAngle: 0.38,
      ParamMouthForm: -0.30, ParamMouthOpenY: 0, ParamCheek: 0, ParamBlush: 0,
      ParamGloom: 0.38, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: -3, y: -9, z: -6 },
    bodyPose: {
      bodyX: -4, bodyY: -5.5, bodyZ: -5, bodyLean: -4.6,
      skelUpperBody: 5.5, skelLowerBody: 6,
      armLA: 8, armLB: -10, handL: -12,
      armRA: -4, armRB: -14, handR: -10,
      legLA: 9, legLB: -12, footL: 5,
      legRA: 3, legRB: -6, footR: -4,
      skelKneesIn: 0.08, gestureEnergy: 0.5,
    },
  },
  {
    id: 'Sleepy',
    labelCn: '困倦',
    voiceId: 'expr_sleepy',
    params: {
      ParamEyeLOpen: 0.38, ParamEyeROpen: 0.38, ParamEyeLSmile: 0.14, ParamEyeRSmile: 0.14,
      ParamEyeLSquint: 0.10, ParamEyeRSquint: 0.10, ParamEyeLForm: 0, ParamEyeRForm: 0,
      ParamBrowLY: -0.15, ParamBrowRY: -0.15, ParamBrowLAngle: 0.32, ParamBrowRAngle: 0.32,
      ParamMouthForm: -0.08, ParamMouthOpenY: 0.14, ParamCheek: 0.16, ParamBlush: 0.20,
      ParamGloom: 0.14, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 4, y: -12, z: 11 },
    bodyPose: {
      bodyX: 4, bodyY: -6, bodyZ: 6, bodyLean: -3.8,
      skelUpperBody: 8, skelLowerBody: -4,
      armLA: 4, armLB: -8, handL: -12,
      armRA: 6, armRB: -12, handR: -12,
      legLA: 6, legLB: -10, footL: -5,
      legRA: 6, legRB: -10, footR: 5,
      skelKneesIn: 0.12, gestureEnergy: 0.45,
    },
    eyeCloseFloor: 0.38,
  },
  {
    id: 'Disdain',
    labelCn: '嫌弃',
    voiceId: 'expr_disdain',
    params: {
      ParamEyeLOpen: 0.72, ParamEyeROpen: 0.72, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0.32, ParamEyeRSquint: 0.32, ParamEyeLForm: -0.20, ParamEyeRForm: -0.20,
      ParamBrowLY: -0.34, ParamBrowRY: -0.18, ParamBrowLAngle: -0.50, ParamBrowRAngle: -0.34,
      ParamMouthForm: -0.58, ParamMouthOpenY: 0, ParamCheek: 0, ParamBlush: 0,
      ParamGloom: 0.52, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 10, y: 4, z: -6 },
    bodyPose: {
      bodyX: 7.5, bodyY: 1, bodyZ: -4, bodyLean: -4.8,
      skelUpperBody: 6.5, skelLowerBody: -7,
      armLA: -12, armLB: -30, handL: -12,
      armRA: -12, armRB: -30, handR: -12,
      legLA: 3, legLB: -5, footL: -4,
      legRA: 11, legRB: -12, footR: 9,
      skelKneesIn: 0, gestureEnergy: 0.85,
    },
  },
  {
    id: 'Focused',
    labelCn: '专注',
    voiceId: 'expr_focused',
    params: {
      ParamEyeLOpen: 0.94, ParamEyeROpen: 0.94, ParamEyeLSmile: 0, ParamEyeRSmile: 0,
      ParamEyeLSquint: 0.14, ParamEyeRSquint: 0.14, ParamEyeLForm: -0.10, ParamEyeRForm: -0.10,
      ParamBrowLY: -0.22, ParamBrowRY: -0.22, ParamBrowLAngle: -0.34, ParamBrowRAngle: -0.34,
      ParamMouthForm: -0.10, ParamMouthOpenY: 0, ParamCheek: 0, ParamBlush: 0,
      ParamGloom: 0.05, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 0, y: -4, z: 0 },
    bodyPose: {
      bodyX: -2, bodyY: -2, bodyZ: 0, bodyLean: 4.5,
      skelUpperBody: -3.5, skelLowerBody: 2,
      armLA: 12, armLB: -26, handL: 12,
      armRA: 8, armRB: -18, handR: -10,
      legLA: 5, legLB: -6, footL: 4,
      legRA: 5, legRB: -6, footR: -4,
      skelKneesIn: 0, gestureEnergy: 0.95,
    },
  },
  {
    id: 'Determined',
    labelCn: '坚定',
    voiceId: 'expr_determined',
    params: {
      ParamEyeLOpen: 1.04, ParamEyeROpen: 1.04, ParamEyeLSmile: 0.04, ParamEyeRSmile: 0.04,
      ParamEyeLSquint: 0.08, ParamEyeRSquint: 0.08, ParamEyeLForm: -0.16, ParamEyeRForm: -0.16,
      ParamBrowLY: -0.30, ParamBrowRY: -0.30, ParamBrowLAngle: -0.52, ParamBrowRAngle: -0.52,
      ParamMouthForm: 0.18, ParamMouthOpenY: 0, ParamCheek: 0.08, ParamBlush: 0.08,
      ParamGloom: 0, ParamTears: 0, ParamSweat: 0,
    },
    headBias: { x: 0, y: 4, z: 0 },
    bodyPose: {
      bodyX: 2, bodyY: 4, bodyZ: -2, bodyLean: 5.8,
      skelUpperBody: -4.5, skelLowerBody: 4,
      armLA: 16, armLB: 18, handL: -12,
      armRA: 18, armRB: -32, handR: -18,
      legLA: 12, legLB: -11, footL: 8,
      legRA: 12, legRB: -11, footR: -8,
      skelKneesIn: 0, gestureEnergy: 1.35,
    },
  },
];

export const EXPRESSION_MAP: Record<ExpressionName, ExpressionDefinition> = Object.fromEntries(
  EXPRESSIONS.map((e) => [e.id, e]),
) as Record<ExpressionName, ExpressionDefinition>;

export interface ExpressionBlend {
  primary: ExpressionName;
  secondary?: ExpressionName;
  secondaryWeight?: number; // 0..1
}

const BODY_POSE_KEYS = Object.keys(ZERO_BODY_POSE) as (keyof BodyPoseBias)[];

export class ExpressionController {
  private current: Record<string, number> = {};
  private target: Record<string, number> = {};
  private headBias = { x: 0, y: 0, z: 0 };
  private targetHeadBias = { x: 0, y: 0, z: 0 };
  private bodyPose: Required<BodyPoseBias> = { ...ZERO_BODY_POSE };
  private targetBodyPose: Required<BodyPoseBias> = { ...ZERO_BODY_POSE };
  private activeBlend: ExpressionBlend = { primary: 'Neutral' };

  constructor() {
    this.setExpression({ primary: 'Neutral' }, true);
  }

  getActiveBlend(): ExpressionBlend {
    return { ...this.activeBlend };
  }

  setExpression(blend: ExpressionBlend, instant = false): void {
    const primaryDef = EXPRESSION_MAP[blend.primary] ?? EXPRESSION_MAP.Neutral;
    const secondaryDef = blend.secondary ? EXPRESSION_MAP[blend.secondary] : undefined;
    const sw = secondaryDef ? Math.max(0, Math.min(1, blend.secondaryWeight ?? 0.45)) : 0;
    this.activeBlend = { primary: primaryDef.id, secondary: secondaryDef?.id, secondaryWeight: sw };

    const allKeys = new Set<string>([
      ...Object.keys(EXPRESSION_MAP.Neutral.params),
      ...Object.keys(primaryDef.params),
      ...(secondaryDef ? Object.keys(secondaryDef.params) : []),
    ]);

    const nextTarget: Record<string, number> = {};
    for (const k of allKeys) {
      const pVal = primaryDef.params[k] ?? EXPRESSION_MAP.Neutral.params[k] ?? 0;
      if (secondaryDef && sw > 0) {
        const sVal = secondaryDef.params[k] ?? EXPRESSION_MAP.Neutral.params[k] ?? 0;
        if (k === 'ParamCheek' || k === 'ParamBlush' || k === 'ParamTears' || k === 'ParamSweat' || k === 'ParamGloom') {
          nextTarget[k] = Math.min(1, Math.max(pVal, sVal * Math.max(sw, 0.7)));
        } else {
          nextTarget[k] = pVal * (1 - sw) + sVal * sw;
        }
      } else {
        nextTarget[k] = pVal;
      }
    }
    this.target = nextTarget;

    const pb = primaryDef.headBias ?? {};
    const sb = secondaryDef?.headBias ?? {};
    this.targetHeadBias = {
      x: (pb.x ?? 0) * (1 - sw) + (sb.x ?? 0) * sw,
      y: (pb.y ?? 0) * (1 - sw) + (sb.y ?? 0) * sw,
      z: (pb.z ?? 0) * (1 - sw) + (sb.z ?? 0) * sw,
    };

    const nextBody: Required<BodyPoseBias> = { ...ZERO_BODY_POSE };
    for (const k of BODY_POSE_KEYS) {
      const pv = primaryDef.bodyPose[k] ?? ZERO_BODY_POSE[k];
      const sv = secondaryDef ? (secondaryDef.bodyPose[k] ?? ZERO_BODY_POSE[k]) : pv;
      nextBody[k] = pv * (1 - sw) + sv * sw;
    }
    this.targetBodyPose = nextBody;

    if (instant) {
      this.current = { ...this.target };
      this.headBias = { ...this.targetHeadBias };
      this.bodyPose = { ...this.targetBodyPose };
    }
  }

  update(dt: number): {
    params: Record<string, number>;
    headBias: { x: number; y: number; z: number };
    bodyPose: Required<BodyPoseBias>;
  } {
    const faceRate = 1 - Math.exp(-dt * 9.5);
    const bodyRate = 1 - Math.exp(-dt * 6.2); // smooth weighty natural limb motion
    for (const [k, tv] of Object.entries(this.target)) {
      const cv = this.current[k] ?? tv;
      this.current[k] = cv + (tv - cv) * faceRate;
    }
    this.headBias.x += (this.targetHeadBias.x - this.headBias.x) * faceRate;
    this.headBias.y += (this.targetHeadBias.y - this.headBias.y) * faceRate;
    this.headBias.z += (this.targetHeadBias.z - this.headBias.z) * faceRate;

    for (const k of BODY_POSE_KEYS) {
      this.bodyPose[k] += (this.targetBodyPose[k] - this.bodyPose[k]) * bodyRate;
    }

    return { params: this.current, headBias: this.headBias, bodyPose: this.bodyPose };
  }
}
