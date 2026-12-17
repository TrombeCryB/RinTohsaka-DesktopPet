/**
 * Project RIN — Rin Tohsaka Voice & Real-Time Lip-Sync Engine
 * Plays pre-synthesized Qwen3-TTS voice clips (from user's Colab model),
 * custom audio URLs/base64 from external Agents, or live Colab Gradio TTS,
 * driving real-time ParamMouthOpenY + vowel formants (ParamA/I/U/E/O) via Web Audio API.
 */

export interface VoiceEntry {
  id: string;
  category: string;
  expression: string;
  speaker: 'rin' | 'electronic' | 'phone';
  language: string;
  source?: 'recording' | 'ai_tts' | 'custom_pack';
  sourceTag?: string;
  gameVoiceId?: string;
  situations?: string[];
  text: string;
  subtitle: string;
  subtitleCn?: string;
  file: string;
  duration: number;
  rms_30fps: number[];
}

export interface VoiceManifest {
  model_id: string;
  gradio_endpoint?: string;
  count: number;
  official_local_count?: number;
  ai_unique_count?: number;
  voices: VoiceEntry[];
}

export interface LipSyncSample {
  openY: number;
  vowelA: number;
  vowelI: number;
  vowelU: number;
  vowelE: number;
  vowelO: number;
  speaking: boolean;
}

export class VoiceEngine {
  private manifest: VoiceManifest | null = null;
  private customVoices: VoiceEntry[] = [];
  private customAudioLoader?: (voiceId: string) => Promise<{ ok: boolean; audioBase64?: string; mimeType?: string }>;
  private voiceMap = new Map<string, VoiceEntry>();
  private expressionVoicesMap = new Map<string, VoiceEntry[]>();
  private lastPlayedByKey = new Map<string, string>();

  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private currentEl: HTMLAudioElement | null = null;
  private currentSource: MediaElementAudioSourceNode | null = null;
  private freqBuf: Uint8Array<ArrayBuffer> | null = null;
  private timeBuf: Uint8Array<ArrayBuffer> | null = null;

  private activeEntry: VoiceEntry | null = null;
  private speaking = false;
  private startedAt = 0;
  private playSeq = 0;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private muted = false;
  private volume = 0.88;
  private smoothOpen = 0;
  private onStateChange?: (state: { speaking: boolean; subtitle: string; subtitleCn?: string; voiceId?: string; speaker?: string }) => void;

  constructor(onStateChange?: VoiceEngine['onStateChange']) {
    this.onStateChange = onStateChange;
  }

  private rebuildVoiceIndex(): void {
    this.voiceMap.clear();
    this.expressionVoicesMap.clear();
    const all = [...this.customVoices, ...(this.manifest?.voices ?? [])];
    for (const v of all) {
      this.voiceMap.set(v.id, v);
      // Group custom synthesized, official local, & expression clips per expression
      if (v.source === 'custom_pack' || v.source === 'recording' || v.category === 'expression') {
        const list = this.expressionVoicesMap.get(v.expression) ?? [];
        list.push(v);
        this.expressionVoicesMap.set(v.expression, list);
      }
    }
  }

  registerCustomVoices(
    entries: VoiceEntry[],
    audioLoader: (voiceId: string) => Promise<{ ok: boolean; audioBase64?: string; mimeType?: string }>,
  ): void {
    this.customVoices = entries.map((e) => ({ ...e, source: 'custom_pack' }));
    this.customAudioLoader = audioLoader;
    this.rebuildVoiceIndex();
  }

  async loadManifest(url = './voices/voices_manifest.json'): Promise<VoiceManifest | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as VoiceManifest;
      this.manifest = data;
      this.rebuildVoiceIndex();
      return data;
    } catch {
      return null;
    }
  }

  getVoices(): VoiceEntry[] {
    return [...this.customVoices, ...(this.manifest?.voices ?? [])];
  }

  getGradioEndpoint(): string {
    return this.manifest?.gradio_endpoint ?? '';
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.currentEl) this.currentEl.muted = m;
    if (this.gainNode) this.gainNode.gain.value = m ? 0 : this.volume;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.gainNode && !this.muted) this.gainNode.gain.value = this.volume;
    if (this.currentEl) this.currentEl.volume = this.volume;
  }

  private ensureAudioContext(): void {
    if (!this.audioCtx && typeof AudioContext !== 'undefined') {
      this.audioCtx = new AudioContext();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.55;
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
      this.analyser.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
      this.freqBuf = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeBuf = new Uint8Array(this.analyser.fftSize);
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  stop(silent = false): void {
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.playSeq++;
    if (this.currentEl) {
      try {
        this.currentEl.onended = null;
        this.currentEl.onerror = null;
        this.currentEl.pause();
        this.currentEl.currentTime = 0;
        this.currentEl.src = '';
      } catch {}
      this.currentEl = null;
    }
    if (this.currentSource) {
      try {
        this.currentSource.disconnect();
      } catch {}
      this.currentSource = null;
    }
    const wasSpeaking = this.speaking;
    this.speaking = false;
    this.activeEntry = null;
    this.smoothOpen = 0;
    if (!silent && wasSpeaking) {
      this.onStateChange?.({ speaking: false, subtitle: '', subtitleCn: '' });
    }
  }

  async playVoiceId(voiceId: string, customSubtitle?: string, customSubtitleCn?: string, customSpeaker?: string): Promise<boolean> {
    const entry = this.voiceMap.get(voiceId);
    if (!entry) return false;
    if (entry.source === 'custom_pack' && this.customAudioLoader) {
      const loaded = await this.customAudioLoader(entry.id).catch(() => null);
      if (loaded?.ok && loaded.audioBase64) {
        const dataUrl = loaded.audioBase64.startsWith('data:')
          ? loaded.audioBase64
          : `data:${loaded.mimeType || 'audio/wav'};base64,${loaded.audioBase64}`;
        return this.playAudioUrl(
          dataUrl,
          customSubtitle || entry.subtitle,
          entry,
          customSubtitleCn ?? entry.subtitleCn ?? '',
          customSpeaker ?? entry.speaker,
        );
      }
      return false;
    }
    return this.playAudioUrl(
      `./voices/${entry.file}`,
      customSubtitle || entry.subtitle,
      entry,
      customSubtitleCn ?? entry.subtitleCn ?? '',
      customSpeaker ?? entry.speaker,
    );
  }

  async playForExpression(expression: string): Promise<boolean> {
    const list = this.expressionVoicesMap.get(expression);
    if (!list || list.length === 0) return false;
    const prevId = this.lastPlayedByKey.get(`expr:${expression}`);
    const pool = list.length > 1 ? list.filter((v) => v.id !== prevId) : list;
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? list[0];
    this.lastPlayedByKey.set(`expr:${expression}`, chosen.id);
    return this.playVoiceId(chosen.id);
  }

  async playBySituation(situationTag: string, fallbackExpression?: string, customSubtitleJp?: string, customSubtitleCn?: string): Promise<VoiceEntry | null> {
    const all = this.getVoices().filter((v) => v.source === 'custom_pack' || v.source === 'recording');
    const bySit = all.filter((v) => Array.isArray(v.situations) && v.situations.includes(situationTag));
    const byExpr = fallbackExpression ? all.filter((v) => v.expression === fallbackExpression) : [];
    const list = bySit.length > 0 ? bySit : (byExpr.length > 0 ? byExpr : all);
    if (list.length === 0) return null;
    const key = `sit:${situationTag}`;
    const prevId = this.lastPlayedByKey.get(key);
    const pool = list.length > 1 ? list.filter((v) => v.id !== prevId) : list;
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? list[0];
    this.lastPlayedByKey.set(key, chosen.id);
    await this.playVoiceId(
      chosen.id,
      customSubtitleJp || chosen.subtitle,
      customSubtitleCn ?? chosen.subtitleCn ?? '',
      chosen.speaker,
    );
    return chosen;
  }

  async playRandomOfficial(categories?: string[]): Promise<VoiceEntry | null> {
    const all = this.getVoices();
    const filtered = categories && categories.length > 0 ? all.filter((v) => categories.includes(v.category)) : all;
    const list = filtered.length > 0 ? filtered : all;
    if (list.length === 0) return null;
    const key = `cat:${(categories ?? ['all']).join(',')}`;
    const prevId = this.lastPlayedByKey.get(key);
    const pool = list.length > 1 ? list.filter((v) => v.id !== prevId) : list;
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? list[0];
    this.lastPlayedByKey.set(key, chosen.id);
    await this.playVoiceId(chosen.id);
    return chosen;
  }

  async playAudioUrl(
    url: string,
    subtitle = '',
    entry?: VoiceEntry,
    subtitleCn?: string,
    speaker?: string,
  ): Promise<boolean> {
    // Silent cleanup prevents a spurious speaking:false callback from clearing/scheduling bubble dismissal
    this.stop(true);
    const seq = ++this.playSeq;
    this.activeEntry = entry ?? null;
    this.speaking = true;
    this.startedAt = performance.now();
    this.onStateChange?.({
      speaking: true,
      subtitle: subtitle || entry?.subtitle || '',
      subtitleCn: subtitleCn ?? entry?.subtitleCn ?? '',
      voiceId: entry?.id,
      speaker: speaker ?? entry?.speaker ?? 'rin',
    });

    const scheduleFallbackEnd = (audio: HTMLAudioElement) => {
      if (this.playSeq !== seq || this.currentEl !== audio || this.fallbackTimer !== null) return;
      const durMs = Math.max(1200, Math.round((entry?.duration ?? 2.5) * 1000));
      this.fallbackTimer = setTimeout(() => {
        this.fallbackTimer = null;
        if (this.playSeq === seq && this.currentEl === audio) {
          this.stop();
        }
      }, durMs);
    };

    try {
      this.ensureAudioContext();
      const audio = new Audio(url);
      audio.crossOrigin = 'anonymous';
      audio.muted = this.muted;
      audio.volume = this.volume;
      this.currentEl = audio;

      if (this.audioCtx && this.analyser) {
        try {
          const src = this.audioCtx.createMediaElementSource(audio);
          src.connect(this.analyser);
          this.currentSource = src;
        } catch {
          // Fallback to envelope lip-sync if cross-origin media element source fails
        }
      }

      audio.onended = () => {
        if (this.playSeq === seq && this.currentEl === audio) {
          this.stop();
        }
      };
      audio.onerror = () => {
        if (this.playSeq === seq && this.currentEl === audio) {
          // Run deterministic envelope playback for the exact clip duration if audio device fails (headless QA)
          scheduleFallbackEnd(audio);
        }
      };

      await audio.play().catch(() => {
        // Autoplay or headless fallback: still animate lip-sync & hold bubble for exact clip duration
        scheduleFallbackEnd(audio);
      });
      return true;
    } catch {
      if (this.playSeq === seq) this.stop();
      return false;
    }
  }

  async playBase64Audio(
    base64Data: string,
    mimeType = 'audio/mpeg',
    subtitle = '',
    subtitleCn = '',
    speaker?: string,
  ): Promise<boolean> {
    const dataUrl = base64Data.startsWith('data:') ? base64Data : `data:${mimeType};base64,${base64Data}`;
    return this.playAudioUrl(dataUrl, subtitle, undefined, subtitleCn, speaker);
  }

  sampleLipSync(dt: number): LipSyncSample {
    if (!this.speaking) {
      this.smoothOpen += (0 - this.smoothOpen) * (1 - Math.exp(-dt * 18));
      return { openY: this.smoothOpen, vowelA: 0, vowelI: 0, vowelU: 0, vowelE: 0, vowelO: 0, speaking: false };
    }

    let rawOpen = 0;
    let lowBand = 0;
    let midBand = 0;
    let highBand = 0;

    // 1. Live Web Audio FFT + RMS analysis
    if (this.analyser && this.timeBuf && this.freqBuf && this.currentEl && !this.currentEl.paused) {
      this.analyser.getByteTimeDomainData(this.timeBuf);
      this.analyser.getByteFrequencyData(this.freqBuf);
      let sumSq = 0;
      for (let i = 0; i < this.timeBuf.length; i++) {
        const v = (this.timeBuf[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.timeBuf.length);
      rawOpen = Math.min(1, rms * 5.2);

      // Rough vowel formant energy bands (24kHz-48kHz sample rate -> ~93 Hz per bin)
      for (let i = 2; i < 10; i++) lowBand += this.freqBuf[i];
      for (let i = 10; i < 28; i++) midBand += this.freqBuf[i];
      for (let i = 28; i < 60; i++) highBand += this.freqBuf[i];
      lowBand /= 8 * 255;
      midBand /= 18 * 255;
      highBand /= 32 * 255;
    }

    // 2. Deterministic precomputed 30fps RMS envelope fallback (guarantees synced mouth even when muted/headless)
    if (rawOpen < 0.02 && this.activeEntry && this.activeEntry.rms_30fps.length > 0) {
      const elapsedSec = (performance.now() - this.startedAt) / 1000;
      const idx = Math.floor(elapsedSec * 30);
      if (idx >= 0 && idx < this.activeEntry.rms_30fps.length) {
        rawOpen = Math.min(1,this.activeEntry.rms_30fps[idx]*5.2);
        const ph = elapsedSec * 7.5;
        lowBand = rawOpen * (0.5 + 0.5 * Math.sin(ph));
        midBand = rawOpen * (0.5 + 0.5 * Math.cos(ph * 1.3));
        highBand = rawOpen * (0.4 + 0.4 * Math.sin(ph * 2.1));
      }
    }

    const rate = 1 - Math.exp(-dt * 24);
    this.smoothOpen += (rawOpen - this.smoothOpen) * rate;
    const o = this.smoothOpen;
    return {
      openY: o,
      vowelA: Math.min(1, o * (0.55 + midBand * 0.7)),
      vowelI: Math.min(1, o * highBand * 1.2),
      vowelU: Math.min(1, o * lowBand * 1.1),
      vowelE: Math.min(1, o * (midBand + highBand) * 0.65),
      vowelO: Math.min(1, o * (lowBand + midBand) * 0.7),
      speaking: true,
    };
  }
}
