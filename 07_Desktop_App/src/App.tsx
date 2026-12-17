import type { GazeTarget } from './engine/gaze';
import type { ModelInfo } from '../electron/models';
import type { openPortable } from './engine/portableModel';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Live2DEngine } from './engine/live2dRenderer';
import { EXPRESSIONS, EXPRESSION_MAP, ExpressionController, type ExpressionName } from './engine/expressionSystem';
import { MotionController } from './engine/motionSystem';
import { PetStateMachine, type PetStateSnapshot } from './engine/stateMachine';
import { VoiceEngine, type VoiceEntry } from './engine/voiceEngine';
import { PROP_CATALOG, ALL_MOTIONS, type PropId } from './engine/skinsCatalog';
import {
  API_PRESETS,
  DEFAULT_AI_UI_CFG,
  type AiBrainUiConfig,
  normalizeAiConfig,
  updateAiConfig,
  selectAiProfile,
  createAiProfile,
  duplicateAiProfile,
  renameAiProfile,
  deleteAiProfile,
  formatProfileHost,
} from './engine/aiProfiles';

const MOTION_LABELS: Record<string, string> = {
  idle: '自然站立',
  observe: '左右观察',
  think: '托腮思考',
  greeting: '打招呼',
  arms_crossed: '抱臂冷静',
  hair_tuck: '轻微撩发',
  stretch: '伸懒腰',
  yawn: '打哈欠',
  nod: '点头确认',
  shake_head: '摇头否定',
  sit_edge: '坐屏幕边缘',
  desk_sleep: '趴桌小憩',
  laptop_work: '使用笔记本',
  read_notes: '阅读研究资料',
  check_phone: '查看手机',
  drink_dr_pepper: '喝 Dr Pepper',
  zone_out: '发呆放空',
  typing: '操作键盘',
  look_user: '注视用户',
};

type PanelTab = 'skins' | 'expressions' | 'motions' | 'agent' | 'settings';

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const portable = useRef<Awaited<ReturnType<typeof openPortable>> | undefined>(undefined);
  const loading = useRef(false);
  const pointer = useRef<GazeTarget>({ x: 0, y: 0 });
  const speech = useRef('');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [activeModel, setActiveModel] = useState('');
  const [clips, setClips] = useState<string[]>([]);
  const [modelError, setModelError] = useState('');
  const [lastReply, setLastReply] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Live2DEngine | null>(null);
  const exprCtrlRef = useRef(new ExpressionController());
  const motionCtrlRef = useRef(new MotionController());
  const fsmRef = useRef(new PetStateMachine('widget'));
  const voiceRef = useRef<VoiceEngine | null>(null);

  const [petState, setPetState] = useState<PetStateSnapshot>(() => fsmRef.current.getSnapshot());
  const [skinFading, setSkinFading] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<PanelTab>('skins');
  const [subtitle, setSubtitle] = useState('');
  const [subtitleCn, setSubtitleCn] = useState('');
  const [speakerTag, setSpeakerTag] = useState('RIN');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voices, setVoices] = useState<VoiceEntry[]>([]);
  const [apiInfo, setApiInfo] = useState<{ host: string; port: number; token: string }>({
    host: '127.0.0.1',
    port: 38474,
    token: '',
  });

  // User preferences
  const [scale, setScale] = useState(1.0);
  const [draftScale, setDraftScale] = useState(1.0);
  const [viewMode, setViewMode] = useState<'full' | 'bust'>('full');
  const [showStatusChip, setShowStatusChip] = useState(false);
  const [showQuickPills, setShowQuickPills] = useState(true);
  const [armPoseMode, setArmPoseMode] = useState<'auto' | 'relaxed' | 'crossed'>('auto');
  const armPoseModeRef = useRef<'auto' | 'relaxed' | 'crossed'>('auto');
  armPoseModeRef.current = armPoseMode;
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [clickThroughLocked, setClickThroughLocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.88);
  const [bubbleOpacity, setBubbleOpacity] = useState(0.82);
  const [fpsMode, setFpsMode] = useState<60 | 30 | 15>(60);
  const [openAtLogin, setOpenAtLogin] = useState(false);
  const [autoVoiceOnExpr, setAutoVoiceOnExpr] = useState(true);
  const [colabEndpoint, setColabEndpoint] = useState('');

  // Optional Voice AI Brain & 3-Tier TTS state
  const [aiCfg, setAiCfg] = useState<AiBrainUiConfig>(() => normalizeAiConfig(DEFAULT_AI_UI_CFG));
  const aiCfgRef = useRef<AiBrainUiConfig>(aiCfg);
  aiCfgRef.current = aiCfg;
  const [aiChatInput, setAiChatInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState('');
  const [aiRuntime, setAiRuntime] = useState<{ llamaRunning: boolean; localTtsRunning: boolean }>({
    llamaRunning: false,
    localTtsRunning: false,
  });
  const [telemetryPreview, setTelemetryPreview] = useState<string>('');
  const [dialogueHistory, setDialogueHistory] = useState<any[]>([]);
  const [historyStats, setHistoryStats] = useState({ total: 0, starred: 0, unvoiced: 0, observeCount: 0 });
  const [historyFilter, setHistoryFilter] = useState<'all' | 'observe' | 'starred' | 'unvoiced'>('all');
  const [editingHistoryId, setEditingHistoryId] = useState<string>('');
  const [editJpDraft, setEditJpDraft] = useState('');
  const [editCnDraft, setEditCnDraft] = useState('');
  const [voiceGroup, setVoiceGroup] = useState('');
  const [query, setQuery] = useState('');
  const [customVoiceCount, setCustomVoiceCount] = useState(0);

  // Expression blending & voice library filter state
  const [secondaryExpr, setSecondaryExpr] = useState<ExpressionName | ''>('');
  const [blendWeight, setBlendWeight] = useState(0.45);

  // Live Colab TTS input box (defaults to authentic Japanese Rin Tohsaka)
  const [ttsInput, setTtsInput] = useState('まずは目の前のことを整理しましょう。付き合うわよ。');
  const [ttsSpeaker, setTtsSpeaker] = useState<'rin' | 'electronic' | 'phone'>('rin');
  const [ttsLang, setTtsLang] = useState<'Japanese' | 'Chinese' | 'English'>('Japanese');
  const [ttsBusy, setTtsBusy] = useState(false);

  // Telemetry
  const [renderStats, setRenderStats] = useState({
    fps: 60,
    meshCount: 0,
    parameterCount: 0,
    skinSwitchCount: 0,
    lastSwitchMs: 0,
  });
  const [bootError, setBootError] = useState('');

  // Pointer drag state (character drag + control panel top-bar drag)
  const dragRef = useRef<{ active: boolean; moved: boolean; lastX: number; lastY: number }>({
    active: false,
    moved: false,
    lastX: 0,
    lastY: 0,
  });
  const panelDragRef = useRef<{ active: boolean; pointerId: number }>({
    active: false,
    pointerId: -1,
  });
  const bubbleTimerRef = useRef<number | null>(null);
  const autoVoiceRef = useRef(true);
  autoVoiceRef.current = autoVoiceOnExpr;

  const showTimedBubble = useCallback((text: string, tag = 'RIN', durationMs = 5200, cn = '') => {
    setSubtitle(text);
    setSubtitleCn(cn);
    setSpeakerTag(tag.toUpperCase());
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setSubtitle((cur) => {
        if (cur === text) {
          setSubtitleCn('');
          return '';
        }
        return cur;
      });
    }, durationMs);
  }, []);

  const commitScale = useCallback((nextScale: number) => {
    const clamped = Math.round(Math.max(0.55, Math.min(1.6, nextScale)) * 100) / 100;
    setScale(clamped);
    setDraftScale(clamped);
    window.rin?.setWindowScale(clamped);
  }, []);

  const persistAiCfg = useCallback((updater: (prev: AiBrainUiConfig) => AiBrainUiConfig) => {
    setAiCfg((prev) => {
      const next = updater(prev);
      aiCfgRef.current = next;
      window.rin?.saveSettings({ aiBrain: next });
      return next;
    });
  }, []);

  const patchAiCfg = useCallback(
    (patch: Partial<AiBrainUiConfig>) => {
      persistAiCfg((prev) => updateAiConfig(prev, patch));
    },
    [persistAiCfg],
  );

  const handleSelectAiProfile = useCallback(
    (profileId: string) => {
      persistAiCfg((prev) => selectAiProfile(prev, profileId));
      setAiStatusMsg('已切换当前启用的模型配置');
    },
    [persistAiCfg],
  );

  const handleAddAiProfile = useCallback(() => {
    persistAiCfg((prev) => createAiProfile(prev));
    setAiStatusMsg('已新增一套模型配置，请填写接口地址与模型名');
  }, [persistAiCfg]);

  const handleDuplicateAiProfile = useCallback(() => {
    persistAiCfg((prev) => duplicateAiProfile(prev, prev.activeProfileId));
    setAiStatusMsg('已复制当前配置（保留地址与 Key，可直接修改模型名）');
  }, [persistAiCfg]);

  const handleRenameActiveProfile = useCallback(
    (name: string) => {
      persistAiCfg((prev) => renameAiProfile(prev, prev.activeProfileId, name));
    },
    [persistAiCfg],
  );

  const handleDeleteAiProfile = useCallback(
    (profileId: string) => {
      persistAiCfg((prev) => deleteAiProfile(prev, profileId));
      setAiStatusMsg('已删除该模型配置');
    },
    [persistAiCfg],
  );

  const handleTestAiConnection = useCallback(async () => {
    if (aiTesting || aiBusy || !window.rin?.testAiConnection) return;
    setAiTesting(true);
    setAiStatusMsg('正在验证当前模型配置连接...');
    try {
      const res = await window.rin.testAiConnection(aiCfgRef.current as unknown as Record<string, unknown>);
      if (res?.ok) {
        const sec = (res.latencyMs / 1000).toFixed(1);
        const snippet = res.replyCn || res.replyJp || 'OK';
        setAiStatusMsg(`✓ 连接成功 (${sec}s) · ${res.model} · 「${snippet.slice(0, 32)}」`);
      } else {
        setAiStatusMsg(`✗ 连接失败：${res?.error || '未知错误'}`);
      }
    } catch (e: any) {
      setAiStatusMsg(`✗ 测试异常：${e?.message || String(e)}`);
    } finally {
      setAiTesting(false);
    }
  }, [aiTesting, aiBusy]);

  const refreshAiRuntime = useCallback(async () => {
    const rt = await window.rin?.getAiRuntimeStatus?.().catch(() => null);
    if (rt) setAiRuntime(rt);
  }, []);

  const refreshDialogueHistory = useCallback(async () => {
    const res = await window.rin?.listDialogueHistory?.(200).catch(() => null);
    if (res) {
      setDialogueHistory(res.entries || []);
      if (res.stats) setHistoryStats(res.stats);
    }
  }, []);

  const syncCustomVoicePack = useCallback(async (dir?: string) => {
    if (!window.rin?.loadCustomVoicePack) return null;
    const res = await window.rin.loadCustomVoicePack(dir).catch(() => null);
    if (res?.ok && Array.isArray(res.entries) && voiceRef.current) {
      voiceRef.current.registerCustomVoices(res.entries as VoiceEntry[], (vid) =>
        window.rin!.readCustomVoiceAudio(vid),
      );
      setCustomVoiceCount(res.entries.length);
      setVoices(voiceRef.current.getVoices());
    }
    return res;
  }, []);

  const handleAiInteract = useCallback(
    async (userMessage?: string, silentObserve = false) => {
      if (aiBusy || !window.rin?.runAiChat) return;
      const cfg = aiCfgRef.current;
      const trimmed = (userMessage ?? '').trim();
      if (!trimmed && !cfg.allowScreenVision && !cfg.allowSystemTelemetry) {
        setAiStatusMsg('请先输入对话内容，或至少勾选一项屏幕/电脑状态授权。');
        return;
      }
      setAiBusy(true);
      if (!silentObserve) setAiStatusMsg('远坂凛正在分析回复...');
      try {
        const res = await window.rin.runAiChat({
          userMessage: trimmed || undefined,
          requestScreen: cfg.allowScreenVision,
          requestTelemetry: cfg.allowSystemTelemetry,
          source: trimmed ? 'chat' : silentObserve ? 'auto_observe' : 'manual_observe',
          cfgOverride: cfg as unknown as Record<string, unknown>,
        });
        if (!res?.ok) {
          const errText = res?.error || 'AI 请求失败';
          setAiStatusMsg(`连接失败：${errText}`);
          if (!silentObserve) {
            showTimedBubble(
              'システム応答エラー。……API URL かローカルモデルの起動状態を確認しなさい。',
              'VOICE',
              5200,
              `连接失败：${errText}`,
            );
          }
          return;
        }
        setLastReply(res.replyCn || res.replyJp);
        portable.current?.play(res.expression || 'idle', true);
        const expr = (res.expression in EXPRESSION_MAP ? res.expression : 'Neutral') as ExpressionName;
        exprCtrlRef.current.setExpression({ primary: expr });
        if (typeof res.motion === 'string' && ALL_MOTIONS.includes(res.motion)) {
          motionCtrlRef.current.setMotion(res.motion);
        }
        if (res.audioBase64) {
          await voiceRef.current?.playBase64Audio(
            res.audioBase64,
            res.mimeType || 'audio/wav',
            res.replyJp || res.replyCn || '',
            res.replyCn || '',
            res.ttsUsed === 'local_weights' ? 'RIN AI' : 'VOICE',
          );
        } else if (res.selectedVoiceId && res.voiceMatchedExact) {
          const exactPlayed = await voiceRef.current?.playVoiceId(
            res.selectedVoiceId,
            res.replyJp || '',
            res.replyCn || '',
          );
          if (!exactPlayed) showTimedBubble(res.replyJp || res.replyCn, 'RIN', 6000, res.replyCn);
        } else {
          showTimedBubble(res.replyJp || res.replyCn, 'RIN', 6000, res.replyCn);
        }
        const modeTag = res.voiceMatchedExact
          ? `音字一致原声 (${res.selectedVoiceId})`
          : res.ttsUsed === 'local_weights'
            ? '本地远坂凛AI语音'
            : res.ttsUsed === 'colab_gradio'
              ? 'Colab实时语音'
              : '文字回复';
        setAiStatusMsg(`已回复 [${expr}] · 语音: ${modeTag}${res.usedScreenVision ? ' · 含屏幕视觉' : ''}`);
        if (trimmed) setAiChatInput('');
        refreshDialogueHistory();
      } catch (e: any) {
        setAiStatusMsg(`调用异常：${e?.message || String(e)}`);
      } finally {
        setAiBusy(false);
      }
    },
    [aiBusy, showTimedBubble, refreshDialogueHistory],
  );

  // Automatic periodic observer loop (ONLY runs when user explicitly enables auto-observe + grants screen/telemetry permission)
  useEffect(() => {
    if (!aiCfg.enabled || (!aiCfg.allowScreenVision && !aiCfg.allowSystemTelemetry)) return;
    const ms = Math.max(15, Math.min(600, Number(aiCfg.autoObserveIntervalSec) || 45)) * 1000;
    const id = window.setInterval(() => {
      handleAiInteract(undefined, true);
    }, ms);
    return () => window.clearInterval(id);
  }, [
    aiCfg.enabled,
    aiCfg.allowScreenVision,
    aiCfg.allowSystemTelemetry,
    aiCfg.autoObserveIntervalSec,
    handleAiInteract,
  ]);

  useEffect(() => {
    if (panelOpen && activeTab === 'agent') {
      refreshAiRuntime();
      refreshDialogueHistory();
    }
  }, [panelOpen, activeTab, refreshAiRuntime, refreshDialogueHistory]);

  const switchSkin = useCallback(async (skinId: string, speakReaction = true) => {
    if (!engineRef.current || !host.current || !window.rin || loading.current) return;
    loading.current = true;
    setModelError('');
    setSkinFading(true);
    try {
      const list = await window.rin.models();
      setModels(list);
      const skin = (skinId === 'default' ? list[0] : list.find((m) => m.id === skinId)) || {
        id: 'widget',
        kind: 'widget',
      };
      const engine = engineRef.current;
      let next: typeof portable.current;
      const canvas = document.createElement('canvas');
      if (skin.kind === 'p2lrt') {
        await engine.loadSkin(skin.id, 'local', 1);
        engine.setPaused(false);
      } else if (skin.kind !== 'widget') {
        const { openPortable } = await import('./engine/portableModel');
        host.current.appendChild(canvas);
        try {
          next = await openPortable(await window.rin.modelData(skin.id), canvas, (dt) => ({
            ...pointer.current,
            lip: voiceRef.current?.sampleLipSync(dt).openY || 0,
            speaking: voiceRef.current?.isSpeaking() || false,
          }), skin.id);
        } catch (e) {
          canvas.remove();
          throw e;
        }
        engine.setPaused(true);
      } else engine.setPaused(true);
      portable.current?.dispose();
      portable.current = next;
      host.current.replaceChildren(...(next ? [canvas] : []));
      canvasRef.current!.style.visibility = skin.kind === 'p2lrt' ? 'visible' : 'hidden';
      setActiveModel(skin.id === 'widget' ? '' : skin.id);
      setClips(next?.names || []);
      const eff = fsmRef.current.dispatch({ type: 'SKIN_CHANGE_DONE', skinId: skin.id });
      if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
      window.rin?.saveSettings({ skinId: skin.id, characterPackSeen: list.some((m) => m.bundled) });
      if (speakReaction && skin.kind !== 'widget') setPanelOpen(false);
      if (speakReaction && skin.kind !== 'widget' && autoVoiceRef.current) {
        if (eff.voiceId) voiceRef.current?.playVoiceId(eff.voiceId);
      }
    } catch (e: any) {
      setPanelOpen(true);
      setActiveTab('skins');
      setModelError(e.message || String(e));
    } finally {
      loading.current = false;
      setSkinFading(false);
    }
  }, []);

  useEffect(() => {
    portable.current?.view(viewMode);
    portable.current?.fps(fpsMode);
  }, [activeModel, clips, viewMode, fpsMode]);
  const addModel = async () => {
    try {
      const id = await window.rin?.importModel();
      if (id) await switchSkin(id);
    } catch (e: any) {
      setModelError(e.message);
    }
  };
  const triggerExpression = useCallback(
    (primary: ExpressionName, secondary?: ExpressionName, weight = 0.45, playVoice = autoVoiceRef.current) => {
      portable.current?.play(primary, true);
      const blend = { primary, secondary: secondary || undefined, secondaryWeight: weight };
      fsmRef.current.dispatch({ type: 'USER_SET_EXPRESSION', blend });
      exprCtrlRef.current.setExpression(blend);
      if (playVoice) {
        voiceRef.current?.playForExpression(primary);
      }
    },
    [],
  );

  const triggerMotion = useCallback((motion: string) => {
    fsmRef.current.dispatch({ type: 'USER_SET_MOTION', motion });
    portable.current?.play(motion, true);
    motionCtrlRef.current.setMotion(motion);
  }, []);

  const toggleProp = useCallback((prop: PropId, enabled?: boolean) => {
    const eff = fsmRef.current.dispatch({ type: 'USER_TOGGLE_PROP', prop, enabled });
    if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
    if (eff.motion) motionCtrlRef.current.setMotion(eff.motion);
    if (eff.voiceId && autoVoiceRef.current) voiceRef.current?.playVoiceId(eff.voiceId);
  }, []);

  const handleSpeak = useCallback(
    async (opts: {
      voiceId?: string;
      text?: string;
      expression?: string;
      audioUrl?: string;
      audioBase64?: string;
      mimeType?: string;
    }) => {
      if (opts.expression && opts.expression in EXPRESSION_MAP) {
        exprCtrlRef.current.setExpression({ primary: opts.expression as ExpressionName });
      }
      if (opts.audioBase64) {
        await voiceRef.current?.playBase64Audio(opts.audioBase64, opts.mimeType || 'audio/wav', opts.text || '');
      } else if (opts.audioUrl) {
        await voiceRef.current?.playAudioUrl(opts.audioUrl, opts.text || '');
      } else if (opts.voiceId) {
        await voiceRef.current?.playVoiceId(opts.voiceId);
      } else if (opts.expression && opts.expression in EXPRESSION_MAP) {
        const ok = await voiceRef.current?.playForExpression(opts.expression);
        if (!ok && opts.text) showTimedBubble(opts.text, 'RIN');
      } else if (opts.text) {
        showTimedBubble(opts.text, 'RIN');
      }
    },
    [showTimedBubble],
  );

  // Initialize Live2D Engine, Voice Engine, IPC & Idle Loop
  useEffect(() => {
    const unsubFsm = fsmRef.current.subscribe((snap) => setPetState(snap));

    const voice = new VoiceEngine((vs) => {
      speech.current = vs.speaking ? vs.subtitle || '' : '';
      setIsSpeaking(vs.speaking);
      if (bubbleTimerRef.current) {
        window.clearTimeout(bubbleTimerRef.current);
        bubbleTimerRef.current = null;
      }
      if (vs.speaking) {
        fsmRef.current.dispatch({ type: 'SPEAK_START' });
        if (vs.subtitle) {
          setSubtitle(vs.subtitle);
          setSubtitleCn(vs.subtitleCn || '');
          setSpeakerTag((vs.speaker || 'rin').toUpperCase());
        }
      } else {
        // Close speech bubble simultaneously with voice playback end
        fsmRef.current.dispatch({ type: 'SPEAK_END' });
        setSubtitle('');
        setSubtitleCn('');
      }
    });
    voiceRef.current = voice;

    const canvas = canvasRef.current;
    if (!canvas) return () => unsubFsm();

    const engine = new Live2DEngine(canvas, (dt) => {
      const exprOut = exprCtrlRef.current.update(dt);
      const activePrimary = exprCtrlRef.current.getActiveBlend().primary;
      const primaryDef = EXPRESSION_MAP[activePrimary] ?? EXPRESSION_MAP.Neutral;
      const lipOut = voice.sampleLipSync(dt);
      const motionOut = motionCtrlRef.current.update(
        dt,
        primaryDef.eyeCloseFloor ?? 1.0,
        exprOut.bodyPose,
        lipOut.speaking ? lipOut.openY : 0,
      );
      const gaze = motionCtrlRef.current.getGaze();

      // P2L arm poses
      const curMotion = motionCtrlRef.current.getMotion();
      let armPose: 0 | 1 = 0;
      if (armPoseModeRef.current === 'crossed') {
        armPose = 1;
      } else if (armPoseModeRef.current === 'relaxed') {
        armPose = 0;
      } else {
        const crossedMotions = new Set(['arms_crossed', 'think', 'observe']);
        const crossedExprs = new Set<ExpressionName>([
          'Tsundere',
          'Annoyed',
          'Angry',
          'Disdain',
          'Smirk',
          'Focused',
          'Determined',
        ]);
        if (crossedMotions.has(curMotion) || (curMotion === 'idle' && crossedExprs.has(activePrimary))) {
          armPose = 1;
        }
      }

      return {
        exprParams: exprOut.params,
        headBias: exprOut.headBias,
        motion: motionOut,
        lip: lipOut,
        gaze,
        armPose,
      };
    });
    engineRef.current = engine;

    // Boot sequence
    (async () => {
      const [saved, info, manifest] = await Promise.all([
        window.rin?.getSettings().catch(() => null),
        window.rin?.getApiInfo().catch(() => null),
        voice.loadManifest('./voices/voices_manifest.json'),
      ]);

      if (manifest) {
        setVoices(manifest.voices);
        if (manifest.gradio_endpoint) setColabEndpoint(manifest.gradio_endpoint);
      }
      if (info) setApiInfo(info);
      await syncCustomVoicePack();

      let initSkin = 'default';
      if (saved) {
        if (typeof saved.skinId === 'string') initSkin = saved.skinId;
        if (typeof saved.scale === 'number') {
          setScale(saved.scale);
          setDraftScale(saved.scale);
        }
        if (saved.viewMode === 'full' || saved.viewMode === 'bust') {
          setViewMode(saved.viewMode);
          engine.setViewMode(saved.viewMode);
        }
        if (typeof saved.showStatusChip === 'boolean') setShowStatusChip(saved.showStatusChip);
        if (typeof saved.showQuickPills === 'boolean') setShowQuickPills(saved.showQuickPills);
        if (saved.aiBrain && typeof saved.aiBrain === 'object') {
          const mergedAi = normalizeAiConfig(saved.aiBrain as Partial<AiBrainUiConfig>);
          setAiCfg(mergedAi);
          aiCfgRef.current = mergedAi;
        }
        if (typeof saved.alwaysOnTop === 'boolean') setAlwaysOnTop(saved.alwaysOnTop);
        if (typeof saved.clickThroughLocked === 'boolean') setClickThroughLocked(saved.clickThroughLocked);
        if (typeof saved.muted === 'boolean') {
          setMuted(saved.muted);
          voice.setMuted(saved.muted);
        }
        if (typeof saved.volume === 'number') {
          setVolume(saved.volume);
          voice.setVolume(saved.volume);
        }
        if (typeof saved.bubbleOpacity === 'number' && Number.isFinite(saved.bubbleOpacity)) {
          setBubbleOpacity(Math.max(0.15, Math.min(1, saved.bubbleOpacity)));
        }
        if (saved.fpsMode === 60 || saved.fpsMode === 30 || saved.fpsMode === 15) {
          setFpsMode(saved.fpsMode);
          engine.setTargetFps(saved.fpsMode);
        }
        if (typeof saved.openAtLogin === 'boolean') setOpenAtLogin(saved.openAtLogin);
        if (typeof saved.autoVoiceOnExpression === 'boolean') setAutoVoiceOnExpr(saved.autoVoiceOnExpression);
        if (typeof saved.colabGradioUrl === 'string' && saved.colabGradioUrl)
          setColabEndpoint(saved.colabGradioUrl);
      }

      if (initSkin === 'widget' && !saved?.characterPackSeen) initSkin = 'default';
      await switchSkin(initSkin, false);
      if (
        initSkin !== 'widget' &&
        manifest?.voices.length &&
        !saved?.muted &&
        saved?.autoVoiceOnExpression !== false
      ) {
        if (!['builtin-aim', 'builtin-cover'].includes(initSkin)) portable.current?.play('greeting', true);
        if (fsmRef.current.getSnapshot().skinId !== 'widget') await voice.playVoiceId('evt_startup');
      }
    })();

    // IPC listeners from Electron Main Process
    const unsubCursor = window.rin?.onGlobalCursor(({ normX, normY, cursor }) => {
      pointer.current = { x: normX, y: normY, cursor };
      motionCtrlRef.current.setGazeTarget(normX, normY);
    });
    const unsubToggle = window.rin?.onToggleControls(() => setPanelOpen((o) => !o));
    const unsubLock = window.rin?.onClickThroughChanged((locked) => setClickThroughLocked(locked));
    const unsubStatusChip = window.rin?.onStatusChipChanged((visible) => setShowStatusChip(visible));
    const unsubQuickPills = window.rin?.onQuickPillsChanged?.((visible) => setShowQuickPills(visible));
    const unsubBubbleDismiss = window.rin?.onBubbleDismissed?.(() => {
      voiceRef.current?.stop();
      if (bubbleTimerRef.current) {
        window.clearTimeout(bubbleTimerRef.current);
        bubbleTimerRef.current = null;
      }
      setSubtitle('');
      setSubtitleCn('');
    });
    const unsubAgent = window.rin?.onAgentCommand(({ cmd, payload }) => {
      if (cmd === 'expression' && typeof payload.expression === 'string') {
        triggerExpression(
          payload.expression as ExpressionName,
          typeof payload.secondary === 'string' ? (payload.secondary as ExpressionName) : undefined,
          typeof payload.secondaryWeight === 'number' ? payload.secondaryWeight : 0.45,
          payload.playVoice === true,
        );
      } else if (cmd === 'motion' && typeof payload.motion === 'string') {
        triggerMotion(payload.motion);
        if (typeof payload.prop === 'string') toggleProp(payload.prop as PropId, true);
      } else if (cmd === 'skin' && typeof payload.skinId === 'string') {
        switchSkin(payload.skinId, false);
      } else if (cmd === 'speak') {
        handleSpeak(payload as any);
      } else if (cmd === 'look-at' && typeof payload.x === 'number' && typeof payload.y === 'number') {
        pointer.current = { x: payload.x, y: payload.y };
        motionCtrlRef.current.setGazeTarget(payload.x, payload.y);
      } else if (cmd === 'notification' && typeof payload.text === 'string') {
        if (typeof payload.agentStatus === 'string') {
          const eff = fsmRef.current.dispatch({
            type: 'AGENT_EVENT',
            status: payload.agentStatus as any,
            expression: payload.expression as ExpressionName | undefined,
          });
          if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
          if (eff.motion) motionCtrlRef.current.setMotion(eff.motion);
        } else if (typeof payload.expression === 'string' && payload.expression in EXPRESSION_MAP) {
          exprCtrlRef.current.setExpression({ primary: payload.expression as ExpressionName });
        }
        if (typeof payload.voiceId === 'string') {
          voiceRef.current
            ?.playVoiceId(payload.voiceId, payload.text, '', String(payload.title || 'VOICE'))
            .then((played) => {
              if (!played) showTimedBubble(payload.text as string, String(payload.title || 'VOICE'), 6500);
            });
        } else {
          showTimedBubble(payload.text, String(payload.title || 'VOICE'), 6500);
        }
      } else if (cmd === 'state') {
        if (typeof payload.agentStatus === 'string') {
          const eff = fsmRef.current.dispatch({ type: 'AGENT_EVENT', status: payload.agentStatus as any });
          if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
          if (eff.motion) motionCtrlRef.current.setMotion(eff.motion);
          if (eff.voiceId && autoVoiceRef.current) voiceRef.current?.playVoiceId(eff.voiceId);
        } else if (typeof payload.state === 'string') {
          const eff = fsmRef.current.dispatch({ type: 'SET_STATE', state: payload.state as any });
          if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
          if (eff.motion) motionCtrlRef.current.setMotion(eff.motion);
        }
      }
    });

    // Expose programmatic test & automation bridge for Playwright QA
    window.__RIN__ = {
      switchSkin: (id) => switchSkin(id, false),
      setExpression: (p, s, w, pv) =>
        triggerExpression(p as ExpressionName, s as ExpressionName | undefined, w ?? 0.45, pv ?? false),
      setMotion: (m) => triggerMotion(m),
      toggleProp: (p, en) => toggleProp(p as PropId, en),
      speak: (opts) => handleSpeak(opts),
      getState: () => ({
        ...fsmRef.current.getSnapshot(),
        subtitle: speech.current,
        isSpeaking: voice.isSpeaking(),
        voicesCount: voice.getVoices().length,
      }),
      getRenderStats: () => ({ ...engine.getStats() }),
      openPanel: (open) => setPanelOpen(open),
      setView: (z: number, x = 0, y = 0) => engine.setView(z, x, y),
      setViewMode: (m: 'full' | 'bust') => {
        setViewMode(m);
        engine.setViewMode(m);
      },
      setArmPose: (m: 'auto' | 'relaxed' | 'crossed') => {
        armPoseModeRef.current = m;
        setArmPoseMode(m);
      },
      setShowQuickPills: (visible: boolean) => setShowQuickPills(visible),
      clearView: () => engine.clearViewOverride(),
    };

    // Telemetry + idle state timer (every 1s)
    const timer = window.setInterval(() => {
      const stats = engine.getStats();
      if (portable.current || fsmRef.current.getSnapshot().skinId === 'widget') {
        stats.fps = portable.current?.stats() || 0;
        stats.meshCount = 0;
        stats.parameterCount = 0;
      }
      setRenderStats(stats);
      const eff = fsmRef.current.dispatch({ type: 'IDLE_TICK', now: Date.now() });
      if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
      if (eff.motion) motionCtrlRef.current.setMotion(eff.motion);
      const snap = fsmRef.current.getSnapshot();
      window.rin?.reportStatus({
        coreState: snap.coreState,
        skinId: snap.skinId,
        expression: snap.expression.primary,
        motion: snap.motion,
        activeProps: snap.activeProps,
        agentStatus: snap.agentStatus,
        fps: stats.fps,
        meshCount: stats.meshCount,
        parameterCount: stats.parameterCount,
      });
    }, 1000);

    return () => {
      window.clearInterval(timer);
      unsubFsm();
      unsubCursor?.();
      unsubToggle?.();
      unsubLock?.();
      unsubStatusChip?.();
      unsubQuickPills?.();
      unsubBubbleDismiss?.();
      unsubAgent?.();
      window.rin?.updateBubble?.({ visible: false, text: '' });
      voice.stop();
      portable.current?.dispose();
      engine.dispose();
    };
  }, [
    switchSkin,
    triggerExpression,
    triggerMotion,
    toggleProp,
    handleSpeak,
    showTimedBubble,
    syncCustomVoicePack,
  ]);

  // Sync detached Electron floating speech bubble window (floats snugly ABOVE/BESIDE Rin's head — never covers her face!)
  useEffect(() => {
    const text = bootError || subtitle;
    window.rin?.updateBubble?.({
      visible: Boolean(activeModel && text && !panelOpen),
      text,
      textCn: bootError ? '' : subtitleCn,
      tag: bootError ? 'ERROR' : speakerTag,
      isError: Boolean(bootError),
      viewMode,
      bgOpacity: bubbleOpacity,
    });
  }, [activeModel, subtitle, subtitleCn, speakerTag, bootError, panelOpen, viewMode, bubbleOpacity]);

  // Precision click-through: ignore mouse when pointer is over transparent canvas area
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((e.clientY - rect.top) / rect.height) * 2;
    motionCtrlRef.current.setGazeTarget(nx, ny);

    if (dragRef.current.active) {
      const dx = e.screenX - dragRef.current.lastX;
      const dy = e.screenY - dragRef.current.lastY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        dragRef.current.moved = true;
        if (window.rin?.moveDrag) {
          window.rin.moveDrag();
        } else {
          window.rin?.moveWindowBy(dx, dy);
        }
        dragRef.current.lastX = e.screenX;
        dragRef.current.lastY = e.screenY;
      }
      return;
    }

    if (panelOpen) {
      window.rin?.setIgnoreMouseEvents(false);
      return;
    }
    const target = e.target as HTMLElement;
    const onUi = !!target.closest('.quick-pills, .speech-bubble, .control-panel, .companion');
    if (onUi) {
      window.rin?.setIgnoreMouseEvents(false);
    } else {
      const hit = portable.current
        ? portable.current.hit(e.clientX, e.clientY)
        : activeModel
          ? engineRef.current?.hitTest(e.clientX, e.clientY)
          : null;
      window.rin?.setIgnoreMouseEvents(!hit);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (panelOpen || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('.quick-pills, .speech-bubble, .control-panel, .companion')) return;
    const hit = portable.current
      ? portable.current.hit(e.clientX, e.clientY)
      : activeModel
        ? engineRef.current?.hitTest(e.clientX, e.clientY)
        : null;
    if (!hit) return;
    dragRef.current = { active: true, moved: false, lastX: e.screenX, lastY: e.screenY };
    window.rin?.startDrag?.();
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    window.rin?.endDrag?.();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    if (wasMoved) {
      const eff = fsmRef.current.dispatch({ type: 'USER_DRAG_END' });
      if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
      return;
    }

    const hit = portable.current
      ? portable.current.hit(e.clientX, e.clientY)
      : activeModel
        ? engineRef.current?.hitTest(e.clientX, e.clientY)
        : null;
    const eff = fsmRef.current.dispatch({
      type: hit === 'head' ? 'USER_CLICK_HEAD' : 'USER_CLICK_BODY',
    });
    if (eff.motion) motionCtrlRef.current.setMotion(eff.motion);
    portable.current?.play(eff.voiceId === 'evt_poke_spam' ? 'Angry' : 'click', true);
    if (autoVoiceOnExpr) {
      if (eff.voiceId === 'evt_poke_spam') {
        if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
        voiceRef.current?.playVoiceId('evt_poke_spam');
      } else {
        const cats = hit === 'head' ? ['短句'] : ['日常'];
        voiceRef.current?.playRandomOfficial(cats).then((played) => {
          if (played && played.expression in EXPRESSION_MAP) {
            exprCtrlRef.current.setExpression({ primary: played.expression as ExpressionName });
          } else if (eff.expression) {
            exprCtrlRef.current.setExpression(eff.expression);
          }
        });
      }
    } else if (eff.expression) {
      exprCtrlRef.current.setExpression(eff.expression);
    }
  };

  const handlePanelHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;
    e.stopPropagation();
    panelDragRef.current = { active: true, pointerId: e.pointerId };
    window.rin?.setIgnoreMouseEvents(false);
    window.rin?.startDrag?.();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePanelHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panelDragRef.current.active) return;
    e.stopPropagation();
    window.rin?.moveDrag?.();
  };

  const handlePanelHeaderPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panelDragRef.current.active) return;
    e.stopPropagation();
    panelDragRef.current.active = false;
    panelDragRef.current.pointerId = -1;
    window.rin?.endDrag?.();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setPanelOpen((o) => !o);
    window.rin?.setIgnoreMouseEvents(false);
  };

  const handleLiveColabSynthesize = async () => {
    if (!ttsInput.trim() || ttsBusy) return;
    setTtsBusy(true);
    try {
      if (window.rin) {
        const res = await window.rin.synthesizeColabTts({
          endpoint: colabEndpoint,
          text: ttsInput.trim(),
          speaker: ttsSpeaker,
          language: ttsLang,
        });
        if (res.ok && res.audioBase64) {
          await voiceRef.current?.playBase64Audio(res.audioBase64, res.mimeType || 'audio/wav', ttsInput.trim());
        } else {
          showTimedBubble(`语音合成失败 (${res.error || 'offline'})`, 'SYSTEM', 4500);
          await voiceRef.current?.playForExpression(petState.expression.primary);
        }
      } else {
        await voiceRef.current?.playForExpression(petState.expression.primary);
      }
    } finally {
      setTtsBusy(false);
    }
  };

  return (
    <div
      className="pet-stage"
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onContextMenu={handleContextMenu}
    >
      {/* Real WebGL Live2D Canvas (native face-clipped ParamBlush/ParamTears/ParamSweat + 15-bone skeleton!) */}
      <canvas ref={canvasRef} className={`live2d-canvas ${skinFading ? 'fading' : ''}`} />

      <div ref={host} className="model-host" />
      {!activeModel && !panelOpen && (
        <section className="companion" onPointerEnter={() => window.rin?.setIgnoreMouseEvents(false)}>
          <header
            onPointerDown={handlePanelHeaderPointerDown}
            onPointerMove={handlePanelHeaderPointerMove}
            onPointerUp={handlePanelHeaderPointerEnd}
            onPointerCancel={handlePanelHeaderPointerEnd}
            onLostPointerCapture={handlePanelHeaderPointerEnd}
          >
            <small>GEMCRAFT</small>
            <b>远坂凛</b>
            <span>Rin Tohsaka</span>
          </header>
          <p>{subtitleCn || subtitle || '先把手头的事理清楚吧。我陪你。'}</p>
          <nav>
            <button
              className="primary-btn"
              onClick={() => {
                setPanelOpen(true);
                setActiveTab('agent');
              }}
            >
              对话
            </button>
            <button
              className="chip-btn"
              onClick={() => {
                setPanelOpen(true);
                setActiveTab('skins');
              }}
            >
              模型与语音
            </button>
          </nav>
        </section>
      )}

      {/* Independent Toggleable Props */}
      <div className="prop-layer">
        {PROP_CATALOG.filter((p) => petState.activeProps.includes(p.id)).map((prop) => (
          <img
            key={prop.id}
            src={prop.imageUrl}
            alt={prop.nameCn}
            className="prop-item"
            style={{
              left: `${prop.x * 100}%`,
              top: `${prop.y * 100}%`,
              width: `${prop.widthPct * 100}%`,
              zIndex: prop.zIndex,
            }}
          />
        ))}
      </div>

      {/* In-window Speech Bubble (only used in browser fallback when detached Electron bubble window is unavailable; anchored at bottom so it never covers Rin's head) */}
      {!window.rin?.updateBubble && (subtitle || bootError) && !panelOpen && (
        <div
          className="speech-bubble"
          style={{ background: `rgba(18, 19, 38, ${bubbleOpacity.toFixed(2)})` }}
          onClick={() => {
            voiceRef.current?.stop();
            if (bubbleTimerRef.current) {
              window.clearTimeout(bubbleTimerRef.current);
              bubbleTimerRef.current = null;
            }
            setSubtitle('');
            setSubtitleCn('');
          }}
        >
          <div className="speech-header">
            <span>RIN TOHSAKA</span>
            <span className="speech-badge">{bootError ? 'ERROR' : speakerTag}</span>
          </div>
          <div className="speech-text">{bootError || subtitle}</div>
          {!bootError && subtitleCn && <div className="speech-sub-cn">{subtitleCn}</div>}
        </div>
      )}

      {/* Subtle status badge (hidden by default; toggleable in Settings or System Tray) */}
      {showStatusChip && (
        <div className={`status-chip ${isSpeaking ? 'visible' : ''}`}>
          {petState.coreState} · {petState.expression.primary} · {renderStats.fps} FPS
        </div>
      )}

      {showQuickPills && !!activeModel && (
        <div className={`quick-pills ${panelOpen ? 'visible' : ''}`}>
          <button
            className="pill-btn"
            title="打开换装、表情与语音面板 (右键)"
            onClick={() => {
              setPanelOpen((o) => !o);
              window.rin?.setIgnoreMouseEvents(false);
            }}
          >
            ⚙
          </button>
          <button
            className="pill-btn"
            title="随机播放语音"
            disabled={!voices.length}
            onClick={() => {
              voiceRef.current?.playRandomOfficial().then((played) => {
                if (played && played.expression in EXPRESSION_MAP) {
                  exprCtrlRef.current.setExpression({ primary: played.expression as ExpressionName });
                }
              });
            }}
          >
            ♪
          </button>
          <button
            className="pill-btn"
            title="打开对话"
            onClick={() => {
              setActiveTab('agent');
              setPanelOpen(true);
            }}
          >
            ✎
          </button>
          <button
            className="pill-btn"
            title={viewMode === 'full' ? '切换半身特写（游戏立绘视角）' : '切换全身视图'}
            onClick={() => {
              const next = viewMode === 'full' ? 'bust' : 'full';
              setViewMode(next);
              engineRef.current?.setViewMode(next);
              window.rin?.saveSettings({ viewMode: next });
            }}
          >
            {viewMode === 'full' ? '半' : '全'}
          </button>
          <button
            className="pill-btn"
            title={muted ? '取消静音' : '静音'}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              voiceRef.current?.setMuted(next);
              window.rin?.saveSettings({ muted: next });
            }}
          >
            {muted ? '✕' : '🔊'}
          </button>
        </div>
      )}

      {/* Main Control Panel */}
      {panelOpen && (
        <div className="control-panel" onPointerDown={(e) => e.stopPropagation()}>
          <div
            className="panel-header"
            title="按住顶部标题栏可拖动窗口"
            onPointerDown={handlePanelHeaderPointerDown}
            onPointerMove={handlePanelHeaderPointerMove}
            onPointerUp={handlePanelHeaderPointerEnd}
            onPointerCancel={handlePanelHeaderPointerEnd}
            onLostPointerCapture={handlePanelHeaderPointerEnd}
          >
            <div className="panel-title">
              <span className="panel-drag-grip" aria-hidden="true">
                ⋮⋮
              </span>
              <span>远坂凛</span>
              <span className="nixie-tag">GEMCRAFT</span>
            </div>
            <button
              className="close-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setPanelOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="panel-tabs">
            {(
              [
                ['skins', `模型`],
                ['expressions', '表情语音'],
                ['motions', '动作道具'],
                ['agent', '对话与 AI'],
                ['settings', '设置'],
              ] as [PanelTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                className={`tab-btn ${activeTab === id ? 'active' : ''}`}
                onClick={() => setActiveTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="panel-body" key={activeTab}>
            {activeTab === 'skins' && (
              <>
                <div className="identity">
                  <small>GEMCRAFT</small>
                  <h1>Rin Tohsaka</h1>
                  <span>远坂凛　/　Fate/stay night</span>
                </div>
                <div className="section-label">本地模型 · {models.length}</div>
                {models.map((m) => (
                  <div className="row-control model-row" key={m.id}>
                    <button
                      className={'chip-btn ' + (activeModel === m.id ? 'active' : '')}
                      onClick={() => switchSkin(m.id)}
                    >
                      {activeModel === m.id ? '✓  ' : ''}
                      {m.nameCn}
                    </button>
                    {!m.bundled && (
                      <button
                        className="chip-btn"
                        onClick={async () => {
                          await window.rin?.removeModel(m.id);
                          setModels(await window.rin!.models());
                          if (activeModel === m.id) await switchSkin('widget', false);
                        }}
                      >
                        移除
                      </button>
                    )}
                  </div>
                ))}
                <div className="ai-btn-row">
                  <button className="primary-btn" onClick={addModel}>
                    导入模型或立绘
                  </button>
                  {activeModel && (
                    <button className="chip-btn" onClick={() => switchSkin('widget', false)}>
                      切换到文字模式
                    </button>
                  )}
                </div>
                {modelError && (
                  <div role="alert" className="ai-path-hint">
                    {modelError}
                  </div>
                )}
                <p className="guide">
                  支持 P2L、PNG、WebP 和 Spine 3.8 / 4.0 / 4.1 / 4.2。选择 .skel、.skel.txt 或 .json
                  时，请将同名图集和纹理放在同一目录。移除模型会保留源文件。
                </p>
                <div className="section-label">本地语音 · {voices.length} 条</div>
                <button
                  className="chip-btn"
                  onClick={async () => {
                    const dir = await window.rin?.pickDirectory({ title: '选择语音目录' });
                    if (!dir) return;
                    const r = await syncCustomVoicePack(dir);
                    if (r?.ok && r.count) {
                      patchAiCfg({ customVoicePackDir: dir });
                      setModelError('');
                      setActiveTab('expressions');
                    } else setModelError(r?.error || '没有可播放的音频');
                  }}
                >
                  导入语音目录
                </button>
                <p className="guide">
                  支持带字幕清单的语音包，也可直接选择存放 MP3、WAV、OGG、M4A 或 FLAC 的文件夹。
                </p>
              </>
            )}
            {activeTab === 'expressions' && (
              <>
                <div className="section-label">表情与语音联动</div>
                <div className="expr-grid">
                  {EXPRESSIONS.map((e) => (
                    <button
                      key={e.id}
                      className={`chip-btn ${petState.expression.primary === e.id ? 'active' : ''}`}
                      onClick={() =>
                        triggerExpression(
                          e.id,
                          secondaryExpr ? (secondaryExpr as ExpressionName) : undefined,
                          blendWeight,
                          autoVoiceOnExpr,
                        )
                      }
                    >
                      {e.labelCn}
                    </button>
                  ))}
                </div>

                {models.find((m) => m.id === activeModel)?.kind === 'p2lrt' && (
                  <>
                    <div className="section-label">表情混合（如 Thinking + Embarrassed）</div>
                    <div className="row-control">
                      <span>叠加表情</span>
                      <select
                        className="input-box"
                        style={{ width: 145 }}
                        value={secondaryExpr}
                        onChange={(e) => {
                          const val = e.target.value as ExpressionName | '';
                          setSecondaryExpr(val);
                          triggerExpression(
                            petState.expression.primary,
                            val ? (val as ExpressionName) : undefined,
                            blendWeight,
                            false,
                          );
                        }}
                      >
                        <option value="">无叠加</option>
                        {EXPRESSIONS.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.id} ({e.labelCn})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="row-control">
                      <span>混合权重 ({Math.round(blendWeight * 100)}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={blendWeight}
                        onChange={(e) => {
                          const w = Number(e.target.value);
                          setBlendWeight(w);
                          if (secondaryExpr) {
                            triggerExpression(
                              petState.expression.primary,
                              secondaryExpr as ExpressionName,
                              w,
                              false,
                            );
                          }
                        }}
                      />
                    </div>
                  </>
                )}
                <div className="section-label">本地语音 · {voices.length} 条</div>
                {!voices.length && (
                  <button className="chip-btn" onClick={() => setActiveTab('skins')}>
                    前往导入语音
                  </button>
                )}
                <div className="voice-filter-row">
                  {['', ...new Set(voices.map((v) => v.category))].map((k) => (
                    <button
                      key={k}
                      className={'chip-btn ' + (k === voiceGroup ? 'active' : '')}
                      onClick={() => setVoiceGroup(k)}
                    >
                      {k || '全部'}
                    </button>
                  ))}
                </div>
                <input
                  className="input-box"
                  placeholder="搜索台词或场景"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <div className="voice-list">
                  {voices
                    .filter(
                      (v) =>
                        (!voiceGroup || v.category === voiceGroup) &&
                        [v.subtitle, v.subtitleCn, v.sourceTag]
                          .join(' ')
                          .toLowerCase()
                          .includes(query.toLowerCase().trim()),
                    )
                    .map((v) => (
                      <button
                        key={v.id}
                        className="voice-row"
                        onClick={() => {
                          if (v.expression in EXPRESSION_MAP) {
                            triggerExpression(v.expression as ExpressionName, undefined, 0, false);
                          }
                          if (activeModel) setPanelOpen(false);
                          voiceRef.current?.playVoiceId(v.id);
                        }}
                      >
                        <div className="voice-row-top">
                          <span className={`voice-src-tag ${v.source === 'recording' ? 'orig' : 'ai'}`}>
                            {v.sourceTag || (v.source === 'recording' ? '本地录音' : '自定义')}
                          </span>
                          <span className="voice-row-jp">{v.subtitle}</span>
                        </div>
                        {v.subtitleCn && <div className="voice-row-cn">{v.subtitleCn}</div>}
                      </button>
                    ))}
                </div>
              </>
            )}

            {activeTab === 'motions' && (
              <>
                {clips.length > 0 && (
                  <>
                    <div className="section-label">Spine 动作</div>
                    <div className="expr-grid">
                      {clips
                        .filter((n) => !n.startsWith('talk_'))
                        .map((n) => (
                          <button
                            key={n}
                            className="chip-btn"
                            onClick={() => {
                              setPanelOpen(false);
                              portable.current?.play(n, true);
                            }}
                          >
                            {(
                              {
                                idle: '待机',
                                click: '轻触',
                                greeting: '问候',
                                celebrate: '庆祝',
                                celebrate_idle: '庆祝待机',
                                'idle+celebrate': '待机与庆祝',
                                angry: '生气',
                                surprise: '惊讶',
                                think: '思考',
                                go: '坚定',
                                action: '互动',
                                expression_0: '默认表情',
                                aim_idle: '瞄准待机',
                                aim_fire: '射击',
                                aim_hit: '受击',
                                cover_hit: '受击',
                                cover_idle: '掩体待机',
                                cover_reload: '装填',
                                cover_stun: '眩晕',
                                to_aim: '举枪',
                                to_cover: '隐蔽',
                                aim_x: '横向瞄准',
                                aim_y: '纵向瞄准',
                              } as Record<string, string>
                            )[n] || n}
                          </button>
                        ))}
                    </div>
                  </>
                )}
                {models.find((m) => m.id === activeModel)?.kind === 'p2lrt' && (
                  <>
                    <div className="section-label">P2L 动作 ({ALL_MOTIONS.length} 种)</div>
                    <div className="expr-grid">
                      {ALL_MOTIONS.map((m) => (
                        <button
                          key={m}
                          className={`chip-btn ${petState.motion === m ? 'active' : ''}`}
                          onClick={() => triggerMotion(m)}
                        >
                          {MOTION_LABELS[m] || m}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div className="section-label">独立道具开关 (7 种)</div>
                <div className="expr-grid">
                  {PROP_CATALOG.map((p) => (
                    <button
                      key={p.id}
                      className={`chip-btn ${petState.activeProps.includes(p.id) ? 'active' : ''}`}
                      onClick={() => toggleProp(p.id)}
                    >
                      {p.nameCn}
                    </button>
                  ))}
                </div>
              </>
            )}

            {activeTab === 'agent' && (
              <>
                <div className="section-label">与 远坂凛 对话</div>
                <div className="ai-card">
                  {lastReply && <p className="reply">{lastReply}</p>}
                  <textarea
                    className="input-box"
                    rows={2}
                    placeholder="对 远坂凛 说点什么…"
                    value={aiChatInput}
                    onChange={(e) => setAiChatInput(e.target.value)}
                  />
                  <div className="ai-btn-row">
                    <button
                      className="primary-btn"
                      style={{ marginTop: 0 }}
                      disabled={aiBusy}
                      onClick={() => handleAiInteract(aiChatInput, false)}
                    >
                      {aiBusy ? '远坂凛思考中...' : '发送给远坂凛'}
                    </button>
                    <button
                      className="chip-btn"
                      disabled={aiBusy || (!aiCfg.allowScreenVision && !aiCfg.allowSystemTelemetry)}
                      title="需先勾选下方屏幕画面或电脑状态授权"
                      onClick={() => handleAiInteract(undefined, false)}
                    >
                      看一眼屏幕/状态
                    </button>
                  </div>
                  {aiStatusMsg && <div className="ai-path-hint">{aiStatusMsg}</div>}
                </div>

                <div className="section-label">
                  1. 大语言模型 / 本地视觉模型（已保存 {aiCfg.profiles.length} 套 · 点击切换）
                </div>
                <div className="ai-card">
                  <div className="ai-profile-toolbar">
                    <button className="chip-btn active" onClick={handleAddAiProfile}>
                      + 新增配置
                    </button>
                    <button
                      className="chip-btn"
                      onClick={handleDuplicateAiProfile}
                      title="复制当前地址与 Key 以便切换同网关下的其他模型"
                    >
                      复制当前
                    </button>
                    <button className="chip-btn" disabled={aiTesting || aiBusy} onClick={handleTestAiConnection}>
                      {aiTesting ? '测试中...' : '测试连接'}
                    </button>
                  </div>

                  <div className="ai-profile-list">
                    {aiCfg.profiles.map((prof) => {
                      const isActive = prof.id === aiCfg.activeProfileId;
                      const meta =
                        prof.providerMode === 'local_gguf'
                          ? `本地 GGUF · ${prof.modelName || '未命名'}`
                          : `${prof.modelName || '未填模型'} · ${formatProfileHost(prof.apiBaseUrl)}`;
                      return (
                        <button
                          key={prof.id}
                          className={`ai-profile-item ${isActive ? 'active' : ''}`}
                          onClick={() => handleSelectAiProfile(prof.id)}
                        >
                          <div className="ai-profile-row">
                            <span className="ai-profile-name">
                              <span className={`ai-status-dot ${isActive ? 'on' : ''}`} />
                              {prof.name.trim() || '未命名配置'}
                            </span>
                            {isActive && <span className="ai-profile-badge">启用中</span>}
                          </div>
                          <div className="ai-profile-meta">{meta}</div>
                        </button>
                      );
                    })}
                  </div>

                  {(() => {
                    const activeProf =
                      aiCfg.profiles.find((p) => p.id === aiCfg.activeProfileId) || aiCfg.profiles[0];
                    return (
                      <div className="ai-profile-editor">
                        <div className="ai-profile-name-row">
                          <input
                            className="input-box"
                            placeholder="配置名称"
                            value={activeProf?.name ?? ''}
                            onChange={(e) => handleRenameActiveProfile(e.target.value)}
                          />
                          {aiCfg.profiles.length > 1 && activeProf && (
                            <button
                              className="chip-btn ai-delete-btn"
                              title="删除当前选中的模型配置"
                              onClick={() => handleDeleteAiProfile(activeProf.id)}
                            >
                              删除
                            </button>
                          )}
                        </div>

                        <div className="ai-btn-row" style={{ marginTop: 6, marginBottom: 6 }}>
                          <button
                            className={`chip-btn ${aiCfg.providerMode === 'openai_compat' ? 'active' : ''}`}
                            onClick={() => patchAiCfg({ providerMode: 'openai_compat' })}
                          >
                            API / Ollama / LM Studio
                          </button>
                          <button
                            className={`chip-btn ${aiCfg.providerMode === 'local_gguf' ? 'active' : ''}`}
                            onClick={() => patchAiCfg({ providerMode: 'local_gguf' })}
                          >
                            本地 GGUF 模型导入
                          </button>
                        </div>

                        {aiCfg.providerMode === 'openai_compat' ? (
                          <>
                            <div className="ai-preset-caption">快速填入当前配置预设（不影响其他已保存配置）：</div>
                            <div className="voice-filter-row">
                              {API_PRESETS.map((p) => (
                                <button
                                  key={p.label}
                                  className="chip-btn"
                                  onClick={() => patchAiCfg({ apiBaseUrl: p.url, modelName: p.model })}
                                >
                                  {p.label}
                                </button>
                              ))}
                            </div>
                            <input
                              className="input-box"
                              style={{ marginBottom: 5 }}
                              placeholder="OpenAI 兼容 Base URL (如 http://127.0.0.1:11434/v1)"
                              value={aiCfg.apiBaseUrl}
                              onChange={(e) => patchAiCfg({ apiBaseUrl: e.target.value })}
                            />
                            <div className="ai-btn-row" style={{ marginTop: 0 }}>
                              <input
                                className="input-box"
                                placeholder="模型名称"
                                value={aiCfg.modelName}
                                onChange={(e) => patchAiCfg({ modelName: e.target.value })}
                              />
                              <input
                                className="input-box"
                                type="password"
                                placeholder="API Key (本地可空)"
                                value={aiCfg.apiKey}
                                onChange={(e) => patchAiCfg({ apiKey: e.target.value })}
                              />
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="ai-btn-row" style={{ marginTop: 0 }}>
                              <button
                                className="chip-btn"
                                onClick={async () => {
                                  const fp = await window.rin?.pickFile({
                                    title: '选择本地 GGUF 模型文件',
                                    filters: [{ name: 'GGUF Models', extensions: ['gguf'] }],
                                  });
                                  if (fp) patchAiCfg({ localModelPath: fp });
                                }}
                              >
                                导入模型 (.gguf)
                              </button>
                              <button
                                className="chip-btn"
                                onClick={async () => {
                                  const fp = await window.rin?.pickFile({
                                    title: '选择视觉投影文件 (.mmproj.gguf，可选)',
                                    filters: [{ name: 'MMProj GGUF', extensions: ['gguf'] }],
                                  });
                                  if (fp) patchAiCfg({ localMmprojPath: fp });
                                }}
                              >
                                导入视觉 (.mmproj)
                              </button>
                            </div>
                            <div className="ai-path-hint">
                              主模型: {aiCfg.localModelPath || '未选择'}
                              <br />
                              视觉投影: {aiCfg.localMmprojPath || '未选择（可选，导入后支持看屏幕）'}
                            </div>
                            <input
                              className="input-box"
                              style={{ marginTop: 5 }}
                              placeholder="llama-server 可执行路径（留空将自动从 PATH/Homebrew 查找）"
                              value={aiCfg.llamaServerPath}
                              onChange={(e) => patchAiCfg({ llamaServerPath: e.target.value })}
                            />
                            <div className="ai-btn-row">
                              <button
                                className="chip-btn active"
                                onClick={async () => {
                                  setAiStatusMsg('正在启动本地 llama-server ...');
                                  const r = await window.rin?.startLocalLlama(
                                    aiCfg as unknown as Record<string, unknown>,
                                  );
                                  await refreshAiRuntime();
                                  setAiStatusMsg(
                                    r?.ok ? `本地模型已就绪: ${r.endpoint}` : `启动失败: ${r?.error}`,
                                  );
                                }}
                              >
                                <span className={`ai-status-dot ${aiRuntime.llamaRunning ? 'on' : ''}`} />
                                {aiRuntime.llamaRunning ? '本地模型运行中' : '启动本地模型'}
                              </button>
                              <button
                                className="chip-btn"
                                onClick={async () => {
                                  await window.rin?.stopLocalLlama();
                                  await refreshAiRuntime();
                                  setAiStatusMsg('已停止本地 llama-server');
                                }}
                              >
                                停止
                              </button>
                            </div>
                            <div className="ai-spec-note">
                              配置要求（可选）：本地运行 7B Q4 文本/视觉模型建议 ≥8GB NVIDIA VRAM 或 ≥16GB Apple
                              Silicon 统一内存（M1/M2/M3/M4 Max 支持 Metal 全 GPU 加速），需安装 llama.cpp (
                              <code>llama-server</code>)。
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="section-label">2. 隐私与感知授权（默认全部关闭）</div>
                <label className="row-control">
                  <span>允许将屏幕截图发送给所选模型（包括云端）</span>
                  <input
                    type="checkbox"
                    checked={aiCfg.allowScreenVision}
                    onChange={(e) => patchAiCfg({ allowScreenVision: e.target.checked })}
                  />
                </label>
                <label className="row-control">
                  <span>允许向模型发送前台应用、CPU、内存和空闲时间</span>
                  <input
                    type="checkbox"
                    checked={aiCfg.allowSystemTelemetry}
                    onChange={(e) => patchAiCfg({ allowSystemTelemetry: e.target.checked })}
                  />
                </label>
                <label className="row-control">
                  <span>开启定时自动观察反馈 (每 {aiCfg.autoObserveIntervalSec}s)</span>
                  <input
                    type="checkbox"
                    checked={aiCfg.enabled}
                    onChange={(e) => patchAiCfg({ enabled: e.target.checked })}
                  />
                </label>
                {aiCfg.enabled && (
                  <div className="row-control">
                    <span>观察频率 ({aiCfg.autoObserveIntervalSec} 秒)</span>
                    <input
                      type="range"
                      min={15}
                      max={300}
                      step={15}
                      value={aiCfg.autoObserveIntervalSec}
                      onChange={(e) => patchAiCfg({ autoObserveIntervalSec: Number(e.target.value) })}
                    />
                  </div>
                )}
                <div className="ai-btn-row" style={{ marginTop: 2, marginBottom: 6 }}>
                  <button
                    className="chip-btn"
                    onClick={async () => {
                      const r = await window.rin?.getAiTelemetryPreview();
                      if (r?.ok && r.telemetry) {
                        const t = r.telemetry;
                        setTelemetryPreview(
                          `前台: ${t.activeApp || '未知'} | 内存: ${t.memoryUsedPct}%/${t.totalMemoryGb}GB | 空闲: ${t.idleSeconds}s | ${t.platform}/${t.arch}`,
                        );
                      } else if (r?.error) {
                        setTelemetryPreview(r.error);
                      }
                    }}
                  >
                    预览当前读取到的电脑状态
                  </button>
                </div>
                {telemetryPreview && (
                  <div className="telemetry-box" style={{ marginBottom: 6 }}>
                    {telemetryPreview}
                  </div>
                )}

                <div className="section-label">3. 台词匹配策略 & 语音合成方案</div>
                <div className="ai-card">
                  <div className="ai-preset-caption">台词策略</div>
                  <div className="ai-btn-row" style={{ marginTop: 0, marginBottom: 7 }}>
                    <button
                      className={`chip-btn ${aiCfg.voiceSelectionMode !== 'free_create' ? 'active' : ''}`}
                      onClick={() => patchAiCfg({ voiceSelectionMode: 'prefer_voiced' })}
                    >
                      优先选已配音台词 (音字一致)
                    </button>
                    <button
                      className={`chip-btn ${aiCfg.voiceSelectionMode === 'free_create' ? 'active' : ''}`}
                      onClick={() => patchAiCfg({ voiceSelectionMode: 'free_create' })}
                    >
                      自由创作新台词 (保留历史)
                    </button>
                  </div>
                  <div className="ai-spec-note" style={{ marginTop: 0, marginBottom: 8 }}>
                    {aiCfg.voiceSelectionMode === 'free_create'
                      ? '每次生成新回复并保存到历史记录，可导出用于批量合成语音。'
                      : '优先从导入的语音包选取匹配的台词，未命中时生成新回复。'}
                  </div>

                  <div className="expr-grid">
                    {(
                      [
                        ['offline_pack', '离线录音'],
                        ['local_weights', '本地AI权重'],
                        ['colab_gradio', 'Colab云端'],
                      ] as const
                    ).map(([tm, tl]) => (
                      <button
                        key={tm}
                        className={`chip-btn ${aiCfg.ttsMode === tm ? 'active' : ''}`}
                        onClick={() => patchAiCfg({ ttsMode: tm })}
                      >
                        {tl}
                      </button>
                    ))}
                  </div>

                  {aiCfg.ttsMode === 'offline_pack' && (
                    <div className="ai-spec-note">
                      仅在回复与语音台词一致时播放录音。没有匹配的录音时显示文字。
                    </div>
                  )}

                  {aiCfg.ttsMode === 'local_weights' && (
                    <>
                      <div className="ai-btn-row">
                        <button
                          className="chip-btn"
                          onClick={async () => {
                            const dir = await window.rin?.pickDirectory({
                              title: '选择本地远坂凛语音权重目录 (Qwen3-TTS / GPT-SoVITS)',
                            });
                            if (dir) patchAiCfg({ localTtsWeightDir: dir });
                          }}
                        >
                          导入语音权重目录
                        </button>
                        <button
                          className="chip-btn active"
                          onClick={async () => {
                            setAiStatusMsg('正在启动本地远坂凛语音服务 (127.0.0.1:38475)...');
                            const r = await window.rin?.startLocalTts(aiCfg as unknown as Record<string, unknown>);
                            await refreshAiRuntime();
                            setAiStatusMsg(r?.ok ? '本地远坂凛 AI 语音服务已就绪' : `启动失败: ${r?.error}`);
                          }}
                        >
                          <span className={`ai-status-dot ${aiRuntime.localTtsRunning ? 'on' : ''}`} />
                          {aiRuntime.localTtsRunning ? '语音服务运行中' : '启动语音服务'}
                        </button>
                        <button
                          className="chip-btn"
                          onClick={async () => {
                            await window.rin?.stopLocalTts();
                            await refreshAiRuntime();
                            setAiStatusMsg('已停止本地语音服务');
                          }}
                        >
                          停止
                        </button>
                      </div>
                      <div className="ai-path-hint">
                        <input
                          className="input-box"
                          placeholder="权重中的说话人 ID"
                          value={aiCfg.localSpeaker ?? 'rin'}
                          onChange={(e) => patchAiCfg({ localSpeaker: e.target.value })}
                        />
                        权重目录: {aiCfg.localTtsWeightDir || '未选择'}
                      </div>
                      <input
                        className="input-box"
                        style={{ marginTop: 5 }}
                        placeholder="可选：外部 GPT-SoVITS / 兼容语音服务 URL (如 http://127.0.0.1:9880)"
                        value={aiCfg.localTtsGptSovitsUrl}
                        onChange={(e) => patchAiCfg({ localTtsGptSovitsUrl: e.target.value })}
                      />
                      <div className="ai-spec-note">
                        选择 Qwen3-TTS CustomVoice 权重，或填写 GPT-SoVITS 服务地址。使用本地权重时，请在 Python
                        环境安装 torch、qwen-tts 和 soundfile。
                      </div>
                    </>
                  )}

                  {aiCfg.ttsMode === 'colab_gradio' && (
                    <>
                      <input
                        className="input-box"
                        style={{ marginTop: 6 }}
                        placeholder="Colab Gradio URL"
                        value={colabEndpoint}
                        onChange={(e) => {
                          setColabEndpoint(e.target.value);
                          window.rin?.saveSettings({ colabGradioUrl: e.target.value });
                        }}
                      />
                      <textarea
                        className="input-box"
                        style={{ marginTop: 6 }}
                        rows={2}
                        value={ttsInput}
                        onChange={(e) => setTtsInput(e.target.value)}
                      />
                      <div className="row-control" style={{ marginTop: 6 }}>
                        <select
                          className="input-box"
                          style={{ width: '48%' }}
                          value={ttsSpeaker}
                          onChange={(e) => setTtsSpeaker(e.target.value as any)}
                        >
                          <option value="rin">rin (原声)</option>
                          <option value="electronic">electronic (电子音)</option>
                          <option value="phone">phone (通话音质)</option>
                        </select>
                        <select
                          className="input-box"
                          style={{ width: '48%' }}
                          value={ttsLang}
                          onChange={(e) => setTtsLang(e.target.value as any)}
                        >
                          <option value="Japanese">Japanese (原作日语)</option>
                          <option value="Chinese">Chinese</option>
                          <option value="English">English</option>
                        </select>
                      </div>
                      <button className="primary-btn" disabled={ttsBusy} onClick={handleLiveColabSynthesize}>
                        {ttsBusy ? 'Colab GPU 合成中...' : '合成并播放'}
                      </button>
                    </>
                  )}
                </div>

                <div className="section-label">
                  4. 台词历史留存 & 语音语料库（已存 {historyStats.total} 条 · ⭐ {historyStats.starred} · 导入录音{' '}
                  {customVoiceCount}）
                </div>
                <div className="ai-card">
                  <div className="voice-filter-row">
                    {(
                      [
                        ['all', `全部(${historyStats.total})`],
                        ['observe', `看屏幕(${historyStats.observeCount})`],
                        ['starred', `⭐待配音(${historyStats.starred})`],
                        ['unvoiced', `未配音(${historyStats.unvoiced})`],
                      ] as const
                    ).map(([fk, fl]) => (
                      <button
                        key={fk}
                        className={`chip-btn ${historyFilter === fk ? 'active' : ''}`}
                        onClick={() => setHistoryFilter(fk)}
                      >
                        {fl}
                      </button>
                    ))}
                  </div>

                  <div className="ai-btn-row" style={{ marginTop: 4 }}>
                    <button
                      className="chip-btn active"
                      onClick={async () => {
                        const onlyStarred = historyStats.starred > 0;
                        const r = await window.rin?.exportTtsCorpus({
                          onlyStarred,
                          excludeAlreadyVoiced: true,
                        });
                        if (r?.ok) {
                          setAiStatusMsg(`已导出 ${r.count} 条待配音语料至 ${r.filePath}`);
                        } else if (!r?.canceled) {
                          setAiStatusMsg(r?.error || '导出失败');
                        }
                      }}
                    >
                      {historyStats.starred > 0 ? `导出 ⭐ 收藏(${historyStats.starred})` : '导出未配音语料'}
                    </button>
                    <button
                      className="chip-btn"
                      onClick={async () => {
                        const dir = await window.rin?.pickDirectory({
                          title: '选择批量合成好的远坂凛语音包目录 (含 custom_voices_manifest.json)',
                        });
                        if (!dir) return;
                        const r = await syncCustomVoicePack(dir);
                        if (r?.ok) {
                          patchAiCfg({ customVoicePackDir: dir });
                          setAiStatusMsg(`已导入自定义语音包：${r.count} 条原声，`);
                        } else {
                          setAiStatusMsg(r?.error || '语音包导入失败');
                        }
                      }}
                    >
                      导入已合成语音包
                    </button>
                  </div>
                  <div className="ai-btn-row" style={{ marginTop: 5, marginBottom: 6 }}>
                    <button className="chip-btn" onClick={() => window.rin?.openHistoryFolder?.()}>
                      打开历史目录
                    </button>
                    <button
                      className="chip-btn"
                      onClick={async () => {
                        const r = await window.rin?.clearDialogueHistory?.(true);
                        await refreshDialogueHistory();
                        setAiStatusMsg(`已清理 ${r?.removed ?? 0} 条未收藏记录（⭐ 收藏已保留）`);
                      }}
                    >
                      清空未收藏
                    </button>
                  </div>

                  {aiCfg.customVoicePackDir && (
                    <div className="ai-path-hint" style={{ marginBottom: 6 }}>
                      已载入语音包 ({customVoiceCount} 条): {aiCfg.customVoicePackDir}
                    </div>
                  )}

                  <div className="history-list">
                    {(() => {
                      const visible = dialogueHistory.filter((item) => {
                        if (historyFilter === 'observe') return item.source !== 'chat';
                        if (historyFilter === 'starred') return !!item.starred;
                        if (historyFilter === 'unvoiced') return !item.voiced;
                        return true;
                      });
                      if (visible.length === 0) {
                        return (
                          <div className="ai-path-hint" style={{ textAlign: 'center', padding: '10px 4px' }}>
                            暂无记录。和远坂凛对话或开启看屏幕观察后，台词会自动按去重次数留存在这里。
                          </div>
                        );
                      }
                      return visible.map((item) => {
                        const isEditing = editingHistoryId === item.id;
                        return (
                          <div key={item.id} className={`history-item ${item.starred ? 'starred' : ''}`}>
                            <div className="history-meta-row">
                              <span className="history-tags">
                                <span className={`voice-src-tag ${item.voiced ? 'orig' : 'ai'}`}>
                                  {item.voiced ? '已配音' : '待配音'}
                                </span>
                                <span>{item.source === 'chat' ? '对话' : '看屏幕'}</span>
                                <span>{item.expression}</span>
                                {item.hitCount > 1 && <span className="history-hit">×{item.hitCount}</span>}
                                {item.activeApp && <span>· {item.activeApp.slice(0, 14)}</span>}
                              </span>
                              <span className="history-actions">
                                <button
                                  className={`hist-icon-btn ${item.starred ? 'on' : ''}`}
                                  title={item.starred ? '取消收藏' : '收藏为待配音语料'}
                                  onClick={async () => {
                                    await window.rin?.toggleHistoryStar?.(item.id);
                                    refreshDialogueHistory();
                                  }}
                                >
                                  {item.starred ? '★' : '☆'}
                                </button>
                                <button
                                  className="hist-icon-btn"
                                  title="泛化编辑（如去掉具体项目名以便复用）"
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingHistoryId('');
                                    } else {
                                      setEditingHistoryId(item.id);
                                      setEditJpDraft(item.replyJp || '');
                                      setEditCnDraft(item.replyCn || '');
                                    }
                                  }}
                                >
                                  ✎
                                </button>
                                <button
                                  className="hist-icon-btn"
                                  title="删除此条记录"
                                  onClick={async () => {
                                    await window.rin?.deleteHistoryEntry?.(item.id);
                                    refreshDialogueHistory();
                                  }}
                                >
                                  ✕
                                </button>
                              </span>
                            </div>

                            {isEditing ? (
                              <div className="history-edit-box">
                                <input
                                  className="input-box"
                                  value={editJpDraft}
                                  placeholder="日语台词（可泛化去掉具体软件名）"
                                  onChange={(e) => setEditJpDraft(e.target.value)}
                                />
                                <input
                                  className="input-box"
                                  style={{ marginTop: 4 }}
                                  value={editCnDraft}
                                  placeholder="中文翻译"
                                  onChange={(e) => setEditCnDraft(e.target.value)}
                                />
                                <div className="ai-btn-row" style={{ marginTop: 4 }}>
                                  <button
                                    className="chip-btn active"
                                    onClick={async () => {
                                      await window.rin?.updateHistoryText?.({
                                        id: item.id,
                                        replyJp: editJpDraft,
                                        replyCn: editCnDraft,
                                      });
                                      setEditingHistoryId('');
                                      refreshDialogueHistory();
                                    }}
                                  >
                                    保存修改
                                  </button>
                                  <button className="chip-btn" onClick={() => setEditingHistoryId('')}>
                                    取消
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="voice-row-jp">{item.replyJp}</div>
                                {item.replyCn && <div className="voice-row-cn">{item.replyCn}</div>}
                              </>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>

                <div className="section-label">外部 Agent 本地控制 API (127.0.0.1)</div>
                <div className="telemetry-box">
                  HTTP: http://{apiInfo.host}:{apiInfo.port}/api/status
                  <br />
                  WS: ws://{apiInfo.host}:{apiInfo.port}/ws
                  <br />
                  Token: {apiInfo.token ? `${apiInfo.token.slice(0, 8)}...` : 'dev-mode'}
                  <br />
                  已加载 {voices.length} 条录音
                </div>

                <div className="section-label">模拟外部 Agent 状态联动</div>
                <div className="expr-grid">
                  {(
                    [
                      ['working', '开始工作'],
                      ['thinking', '深度思考'],
                      ['completed', '任务完成'],
                      ['failed', '执行失败'],
                      ['waiting', '等待确认'],
                      ['idle', '恢复待机'],
                    ] as const
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      className={`chip-btn ${petState.agentStatus === st ? 'active' : ''}`}
                      onClick={() => {
                        const eff = fsmRef.current.dispatch({ type: 'AGENT_EVENT', status: st });
                        if (eff.expression) exprCtrlRef.current.setExpression(eff.expression);
                        if (eff.motion) motionCtrlRef.current.setMotion(eff.motion);
                        if (eff.voiceId && autoVoiceOnExpr) voiceRef.current?.playVoiceId(eff.voiceId);
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </>
            )}

            {activeTab === 'settings' && (
              <>
                <div className="row-control">
                  <span>立绘构图视角</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {(
                      [
                        ['full', '全身'],
                        ['bust', '半身特写'],
                      ] as const
                    ).map(([mode, lbl]) => (
                      <button
                        key={mode}
                        className={`chip-btn ${viewMode === mode ? 'active' : ''}`}
                        onClick={() => {
                          setViewMode(mode);
                          engineRef.current?.setViewMode(mode);
                          window.rin?.saveSettings({ viewMode: mode });
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                {models.find((m) => m.id === activeModel)?.kind === 'p2lrt' && (
                  <div className="row-control">
                    <span>P2L 手臂姿势</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {(
                        [
                          ['auto', '跟随表情'],
                          ['relaxed', '自然垂手'],
                          ['crossed', '抱臂'],
                        ] as const
                      ).map(([pm, lbl]) => (
                        <button
                          key={pm}
                          className={`chip-btn ${armPoseMode === pm ? 'active' : ''}`}
                          onClick={() => {
                            armPoseModeRef.current = pm;
                            setArmPoseMode(pm);
                          }}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="scale-control-card">
                  <div className="scale-control-top">
                    <span>
                      桌宠缩放 ({Math.round(draftScale * 100)}%)
                      {Math.abs(draftScale - scale) > 0.001 && (
                        <span className="scale-pending-tag"> · 松手生效</span>
                      )}
                    </span>
                    <input
                      type="range"
                      min={0.55}
                      max={1.6}
                      step={0.05}
                      value={draftScale}
                      onChange={(e) => setDraftScale(Number(e.target.value))}
                      onPointerUp={(e) => commitScale(Number((e.currentTarget as HTMLInputElement).value))}
                      onKeyUp={(e) => commitScale(Number((e.currentTarget as HTMLInputElement).value))}
                      onBlur={(e) => {
                        const val = Number(e.currentTarget.value);
                        if (Math.abs(val - scale) > 0.001) commitScale(val);
                      }}
                    />
                  </div>
                  <div className="scale-presets">
                    <button className="chip-btn" title="缩小 10%" onClick={() => commitScale(scale - 0.1)}>
                      −
                    </button>
                    {([0.75, 1.0, 1.25, 1.5] as const).map((preset) => (
                      <button
                        key={preset}
                        className={`chip-btn ${Math.abs(scale - preset) < 0.03 ? 'active' : ''}`}
                        onClick={() => commitScale(preset)}
                      >
                        {Math.round(preset * 100)}%
                      </button>
                    ))}
                    <button className="chip-btn" title="放大 10%" onClick={() => commitScale(scale + 0.1)}>
                      +
                    </button>
                  </div>
                </div>
                <div className="row-control">
                  <span>语音音量 ({Math.round(volume * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setVolume(v);
                      voiceRef.current?.setVolume(v);
                      window.rin?.saveSettings({ volume: v });
                    }}
                  />
                </div>
                <div className="scale-control-card">
                  <div className="scale-control-top">
                    <span>气泡底图不透明度 ({Math.round(bubbleOpacity * 100)}%)</span>
                    <input
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={bubbleOpacity}
                      onChange={(e) => {
                        const a = Math.round(Number(e.target.value) * 100) / 100;
                        setBubbleOpacity(a);
                        window.rin?.saveSettings({ bubbleOpacity: a });
                      }}
                    />
                  </div>
                  <div className="bubble-opacity-preview-track">
                    <div
                      className="bubble-opacity-preview-chip"
                      style={{
                        background: `rgba(18, 19, 38, ${bubbleOpacity.toFixed(2)})`,
                        borderColor: `rgba(113, 179, 241, ${Math.min(0.65, 0.24 + bubbleOpacity * 0.36).toFixed(2)})`,
                      }}
                    >
                      气泡底图预览 · な、なにか文句ある？
                    </div>
                  </div>
                </div>
                <div className="row-control">
                  <span>帧率模式</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {([60, 30, 15] as const).map((fps) => (
                      <button
                        key={fps}
                        className={`chip-btn ${fpsMode === fps ? 'active' : ''}`}
                        onClick={() => {
                          setFpsMode(fps);
                          engineRef.current?.setTargetFps(fps);
                          window.rin?.saveSettings({ fpsMode: fps });
                        }}
                      >
                        {fps}fps
                      </button>
                    ))}
                  </div>
                </div>
                <label className="row-control">
                  <span>切换表情时自动播放匹配的录音</span>
                  <input
                    type="checkbox"
                    checked={autoVoiceOnExpr}
                    onChange={(e) => {
                      setAutoVoiceOnExpr(e.target.checked);
                      window.rin?.saveSettings({ autoVoiceOnExpression: e.target.checked });
                    }}
                  />
                </label>
                <label className="row-control">
                  <span>显示左下角状态条 (动作/表情/帧率)</span>
                  <input
                    type="checkbox"
                    checked={showStatusChip}
                    onChange={(e) => {
                      setShowStatusChip(e.target.checked);
                      window.rin?.saveSettings({ showStatusChip: e.target.checked });
                    }}
                  />
                </label>
                <label className="row-control">
                  <span>显示右侧快捷按钮 (5个悬浮按钮)</span>
                  <input
                    type="checkbox"
                    checked={showQuickPills}
                    onChange={(e) => {
                      setShowQuickPills(e.target.checked);
                      window.rin?.saveSettings({ showQuickPills: e.target.checked });
                    }}
                  />
                </label>
                <label className="row-control">
                  <span>始终置顶</span>
                  <input
                    type="checkbox"
                    checked={alwaysOnTop}
                    onChange={(e) => {
                      setAlwaysOnTop(e.target.checked);
                      window.rin?.setAlwaysOnTop(e.target.checked);
                    }}
                  />
                </label>
                <label className="row-control">
                  <span>锁定点击穿透 (Cmd/Ctrl+Alt+Shift+4)</span>
                  <input
                    type="checkbox"
                    checked={clickThroughLocked}
                    onChange={(e) => {
                      setClickThroughLocked(e.target.checked);
                      window.rin?.saveSettings({ clickThroughLocked: e.target.checked });
                      window.rin?.setIgnoreMouseEvents(e.target.checked);
                    }}
                  />
                </label>
                <label className="row-control">
                  <span>开机自动启动</span>
                  <input
                    type="checkbox"
                    checked={openAtLogin}
                    onChange={(e) => {
                      setOpenAtLogin(e.target.checked);
                      window.rin?.setOpenAtLogin(e.target.checked);
                    }}
                  />
                </label>

                <div className="section-label">显示与快捷键</div>
                <div className="telemetry-box">
                  实测 FPS: {renderStats.fps} | ArtMesh: {renderStats.meshCount} | 参数:{' '}
                  {renderStats.parameterCount}
                  <br />
                  当前模型 · {models.find((m) => m.id === activeModel)?.nameCn || '文字模式'}
                  <br />
                  Cmd/Ctrl+Alt+Shift+3 隐藏 | Cmd/Ctrl+Alt+Shift+4 穿透锁
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
