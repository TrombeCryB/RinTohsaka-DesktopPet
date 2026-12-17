import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceEngine } from '../src/engine/voiceEngine';

class FakeAudio {
  static instances: FakeAudio[] = [];
  src: string;
  crossOrigin = '';
  muted = false;
  volume = 1;
  paused = true;
  currentTime = 0;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  shouldRejectPlay = false;

  constructor(url: string) {
    this.src = url;
    FakeAudio.instances.push(this);
  }

  play(): Promise<void> {
    if (this.shouldRejectPlay) {
      return Promise.reject(new Error('Autoplay blocked'));
    }
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }

  finish(): void {
    this.paused = true;
    this.onended?.();
  }
}

describe('VoiceEngine & speech bubble lifetime synchronization', () => {
  const originalAudio = globalThis.Audio;

  afterEach(() => {
    FakeAudio.instances = [];
    vi.useRealTimers();
    if (originalAudio) {
      globalThis.Audio = originalAudio;
    } else {
      delete (globalThis as any).Audio;
    }
  });

  it('keeps speech bubble open for the full audio duration and ends simultaneously on audio.onended', async () => {
    vi.useFakeTimers();
    globalThis.Audio = FakeAudio as any;

    const events: Array<{ speaking: boolean; subtitle: string; subtitleCn?: string }> = [];
    const engine = new VoiceEngine((st) => events.push(st));

    await engine.playAudioUrl('./voices/long.mp3', '長いセリフよ。最後まで聞きなさい。', {
      id: 'long_clip',
      category: 'science',
      expression: 'Smile',
      speaker: 'rin',
      language: 'Japanese',
      text: '長いセリフよ。最後まで聞きなさい。',
      subtitle: '長いセリフよ。最後まで聞きなさい。',
      subtitleCn: '是很长的台词哦，听到最后吧。',
      file: 'long.mp3',
      duration: 6.5,
      rms_30fps: [0.3, 0.5, 0.4],
    });

    // Must emit ONLY speaking: true (no spurious speaking: false that used to arm a 1.8s kill timer!)
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      speaking: true,
      subtitle: '長いセリフよ。最後まで聞きなさい。',
      subtitleCn: '是很长的台词哦，听到最后吧。',
    });

    // Even 5 seconds into playback (well past old 1.8s bug), bubble MUST still be active
    vi.advanceTimersByTime(5000);
    expect(engine.isSpeaking()).toBe(true);
    expect(events).toHaveLength(1);

    // Exact moment audio finishes -> speaking: false emitted immediately to hide bubble
    FakeAudio.instances[0].finish();
    expect(engine.isSpeaking()).toBe(false);
    expect(events).toHaveLength(2);
    expect(events[1].speaking).toBe(false);
  });

  it('interrupts an active clip without emitting a spurious speaking:false between clips', async () => {
    vi.useFakeTimers();
    globalThis.Audio = FakeAudio as any;

    const events: Array<{ speaking: boolean; subtitle: string }> = [];
    const engine = new VoiceEngine((st) => events.push({ speaking: st.speaking, subtitle: st.subtitle }));

    await engine.playAudioUrl('./voices/first.mp3', 'First line');
    await engine.playAudioUrl('./voices/second.mp3', 'Second line');

    // Only two speaking:true transitions, zero intermediate speaking:false!
    expect(events).toEqual([
      { speaking: true, subtitle: 'First line' },
      { speaking: true, subtitle: 'Second line' },
    ]);

    // Stale end on first audio must NOT stop second audio
    FakeAudio.instances[0].finish();
    expect(engine.isSpeaking()).toBe(true);
    expect(events).toHaveLength(2);

    // Finishing second audio ends bubble cleanly
    FakeAudio.instances[1].finish();
    expect(engine.isSpeaking()).toBe(false);
    expect(events).toHaveLength(3);
    expect(events[2].speaking).toBe(false);
  });

  it('holds fallback envelope playback for the full entry.duration when audio.play() fails', async () => {
    vi.useFakeTimers();
    class BlockedAudio extends FakeAudio {
      constructor(url: string) {
        super(url);
        this.shouldRejectPlay = true;
      }
    }
    globalThis.Audio = BlockedAudio as any;

    const events: boolean[] = [];
    const engine = new VoiceEngine((st) => events.push(st.speaking));

    await engine.playAudioUrl('./voices/fallback.mp3', 'Fallback line', {
      id: 'fb',
      category: 'daily',
      expression: 'Neutral',
      speaker: 'rin',
      language: 'Japanese',
      text: 'Fallback line',
      subtitle: 'Fallback line',
      file: 'fallback.mp3',
      duration: 5.0,
      rms_30fps: [0.4],
    });

    vi.advanceTimersByTime(4900);
    expect(engine.isSpeaking()).toBe(true);
    expect(events).toEqual([true]);

    vi.advanceTimersByTime(150);
    expect(engine.isSpeaking()).toBe(false);
    expect(events).toEqual([true, false]);
  });
});
