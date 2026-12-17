import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { EXPRESSIONS, ExpressionController, type ExpressionName } from '../src/engine/expressionSystem';
import { MotionController } from '../src/engine/motionSystem';
import { PetStateMachine } from '../src/engine/stateMachine';
import { ALL_MOTIONS, PROP_CATALOG } from '../src/engine/skinsCatalog';

describe('Project RIN Core Engine', () => {
  it('defines at least 20 distinct Live2D expressions with voice mappings', () => {
    expect(EXPRESSIONS.length).toBeGreaterThanOrEqual(20);
    const ids = new Set(EXPRESSIONS.map((e) => e.id));
    expect(ids.size).toBe(EXPRESSIONS.length);
    for (const e of EXPRESSIONS) {
      expect(e.voiceId).toMatch(/^expr_/);
    }
  });

  it('supports smooth continuous expression transitions and multi-expression blending', () => {
    const ctrl = new ExpressionController();
    ctrl.setExpression({ primary: 'Thinking', secondary: 'Embarrassed', secondaryWeight: 0.5 });
    let out = ctrl.update(0.016);
    expect(out.params.ParamCheek).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) out = ctrl.update(0.033);
    expect(out.params.ParamCheek).toBeGreaterThan(0.65);
    expect(out.params.ParamBlush).toBeGreaterThan(0.65);
    expect(out.params.ParamSweat).toBeGreaterThan(0.65);

    // Annoyed + Blush combo
    ctrl.setExpression({ primary: 'Annoyed', secondary: 'Embarrassed', secondaryWeight: 0.5 }, true);
    out = ctrl.update(0.016);
    expect(out.params.ParamGloom).toBeGreaterThan(0.35);
    expect(out.params.ParamCheek).toBeGreaterThan(0.65);
  });

  it('executes 1000+ expression & motion combination transitions without NaN or errors', () => {
    const exprCtrl = new ExpressionController();
    const motionCtrl = new MotionController();
    const fsm = new PetStateMachine();

    for (let i = 0; i < 1050; i++) {
      const expr = EXPRESSIONS[i % EXPRESSIONS.length].id as ExpressionName;
      const secondary = i % 3 === 0 ? (EXPRESSIONS[(i + 5) % EXPRESSIONS.length].id as ExpressionName) : undefined;
      const motion = ALL_MOTIONS[i % ALL_MOTIONS.length];

      fsm.dispatch({ type: 'USER_SET_EXPRESSION', blend: { primary: expr, secondary, secondaryWeight: 0.4 } });
      fsm.dispatch({ type: 'USER_SET_MOTION', motion });
      exprCtrl.setExpression({ primary: expr, secondary, secondaryWeight: 0.4 });
      motionCtrl.setMotion(motion);
      motionCtrl.setGazeTarget(Math.sin(i * 0.1), Math.cos(i * 0.1));

      const eo = exprCtrl.update(0.016);
      const mo = motionCtrl.update(0.016, 1.0, eo.bodyPose, (i % 4) * 0.25);
      expect(Number.isFinite(mo.angleX)).toBe(true);
      expect(Number.isFinite(mo.angleY)).toBe(true);
      expect(Number.isFinite(mo.breath)).toBe(true);
      expect(Number.isFinite(mo.armLA)).toBe(true);
      expect(Number.isFinite(mo.legLA)).toBe(true);
      expect(Number.isFinite(mo.skelUpperBody)).toBe(true);
      expect(Number.isFinite(eo.params.ParamEyeLOpen)).toBe(true);
      expect(mo.angleX).toBeGreaterThanOrEqual(-30);
      expect(mo.angleX).toBeLessThanOrEqual(30);
      expect(mo.skelKneesIn).toBeLessThanOrEqual(0.32);
    }
  });

  it('choreographs distinct torso, arm, and leg poses across expressions and speech', () => {
    const exprCtrl = new ExpressionController();
    const motionCtrl = new MotionController();
    exprCtrl.setExpression({ primary: 'Angry' }, true);
    const angryPose = motionCtrl.update(0.016, 1.0, exprCtrl.update(0.016).bodyPose, 0.8);
    exprCtrl.setExpression({ primary: 'Tsundere' }, true);
    const tsunderePose = motionCtrl.update(0.016, 1.0, exprCtrl.update(0.016).bodyPose, 0.0);
    exprCtrl.setExpression({ primary: 'Surprised' }, true);
    const surprisedPose = motionCtrl.update(0.016, 1.0, exprCtrl.update(0.016).bodyPose, 0.5);

    expect(Math.abs(angryPose.bodyLean - surprisedPose.bodyLean)).toBeGreaterThan(8);
    expect(Math.abs(angryPose.armLA - tsunderePose.armLA)).toBeGreaterThan(8);
    expect(tsunderePose.skelKneesIn).toBeGreaterThan(0.15);
    expect(angryPose.legLA).toBeGreaterThan(8);
  });

  it('handles user pokes, spam annoyance, sleep/wake, props, and Agent priority transitions', () => {
    const fsm = new PetStateMachine();
    // 4 rapid head pokes trigger Annoyed + spam voice
    let eff = fsm.dispatch({ type: 'USER_CLICK_HEAD' });
    expect(eff.voiceId).toBe('evt_poke_head');
    fsm.dispatch({ type: 'USER_CLICK_HEAD' });
    fsm.dispatch({ type: 'USER_CLICK_HEAD' });
    eff = fsm.dispatch({ type: 'USER_CLICK_HEAD' });
    expect(fsm.getSnapshot().coreState).toBe('Annoyed');
    expect(eff.voiceId).toBe('evt_poke_spam');

    // Sleep -> Click wakes up startled
    fsm.dispatch({ type: 'SET_STATE', state: 'Sleeping' });
    expect(fsm.getSnapshot().coreState).toBe('Sleeping');
    eff = fsm.dispatch({ type: 'USER_CLICK_HEAD' });
    expect(fsm.getSnapshot().coreState).toBe('Waking');
    expect(eff.voiceId).toBe('evt_wake_up');

    // Agent events
    eff = fsm.dispatch({ type: 'AGENT_EVENT', status: 'working' });
    expect(fsm.getSnapshot().coreState).toBe('Working');
    expect(eff.voiceId).toBe('evt_agent_working');
    eff = fsm.dispatch({ type: 'AGENT_EVENT', status: 'completed' });
    expect(eff.voiceId).toBe('evt_agent_done');
    eff = fsm.dispatch({ type: 'AGENT_EVENT', status: 'failed' });
    expect(eff.voiceId).toBe('evt_agent_error');

    expect(PROP_CATALOG.length).toBe(7);
  });
  it('checks the locally installed voice pack when present', () => {
    const file = path.resolve(__dirname, '../public/voices/voices_manifest.json');
    if (!fs.existsSync(file)) return;
    const { voices } = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(voices.length).toBe(149);
    expect(new Set(voices.map((v: any) => v.id)).size).toBe(voices.length);
    for (const v of voices) {
      expect(fs.existsSync(path.join(path.dirname(file), v.file))).toBe(true);
      expect(v.rms_30fps.length).toBeGreaterThan(0);
    }
  });
});
