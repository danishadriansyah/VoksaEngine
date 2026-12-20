import type { AudioMixerSettings } from '../types/project';

export type RetroSfxName =
  | 'jump'
  | 'attack'
  | 'coin'
  | 'checkpoint'
  | 'explosion'
  | 'dialogue';

export class AudioMixer {
  private ctx: AudioContext | null = null;
  private activeElements = new Set<HTMLAudioElement>();
  private settings: AudioMixerSettings = {
    masterVolume: 0.85,
    bgmVolume: 0.55,
    sfxVolume: 0.8,
    muted: false,
    retroSfxEnabled: true,
  };

  updateSettings(next?: Partial<AudioMixerSettings>): void {
    if (!next) return;
    this.settings = { ...this.settings, ...next };
    for (const el of this.activeElements) {
      const baseVol = Number(el.dataset.baseVol ?? '0.8');
      const channel = el.dataset.channel === 'bgm' ? 'bgm' : 'sfx';
      el.volume = this.computeEffectiveVolume(baseVol, channel);
    }
  }

  private computeEffectiveVolume(base: number, channel: 'sfx' | 'bgm'): number {
    if (this.settings.muted) return 0;
    const chanVol =
      channel === 'bgm' ? this.settings.bgmVolume : this.settings.sfxVolume;
    return Math.max(0, Math.min(1, base * chanVol * this.settings.masterVolume));
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playClip(
    dataUrl: string,
    options: { volume?: number; loop?: boolean; channel?: 'sfx' | 'bgm' } = {}
  ): void {
    if (typeof Audio === 'undefined') return;
    const channel = options.channel ?? 'sfx';
    const baseVol = options.volume ?? 0.8;
    const audio = new Audio(dataUrl);
    audio.dataset.baseVol = String(baseVol);
    audio.dataset.channel = channel;
    audio.loop = Boolean(options.loop);
    audio.volume = this.computeEffectiveVolume(baseVol, channel);

    this.activeElements.add(audio);
    audio.addEventListener('ended', () => {
      if (!audio.loop) {
        this.activeElements.delete(audio);
      }
    });
    void audio.play().catch(() => {
      this.activeElements.delete(audio);
    });
  }

  playRetroSfx(kind: RetroSfxName): void {
    if (this.settings.muted || !this.settings.retroSfxEnabled) return;
    const gainLevel = this.computeEffectiveVolume(0.32, 'sfx');
    if (gainLevel <= 0.001) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (kind === 'explosion') {
      const bufferSize = Math.floor(ctx.sampleRate * 0.28);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.8);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(120, now + 0.26);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainLevel * 1.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now);
      return;
    }

    const playTone = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      startOffset: number,
      dur: number,
      volScale = 1
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, now + startOffset);
      if (fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, fEnd),
          now + startOffset + dur
        );
      }
      gain.gain.setValueAtTime(gainLevel * volScale, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.01);
    };

    switch (kind) {
      case 'jump':
        playTone('square', 220, 560, 0, 0.11, 0.7);
        break;
      case 'attack':
        playTone('sawtooth', 460, 120, 0, 0.09, 0.8);
        break;
      case 'coin':
        playTone('square', 987, 987, 0, 0.06, 0.65);
        playTone('square', 1318, 1318, 0.06, 0.12, 0.65);
        break;
      case 'checkpoint':
        playTone('triangle', 523, 523, 0, 0.08, 0.85);
        playTone('triangle', 659, 659, 0.08, 0.08, 0.85);
        playTone('triangle', 784, 1046, 0.16, 0.16, 0.9);
        break;
      case 'dialogue':
        playTone('square', 520, 480, 0, 0.035, 0.35);
        break;
    }
  }

  stopAll(): void {
    for (const el of this.activeElements) {
      el.pause();
      el.currentTime = 0;
    }
    this.activeElements.clear();
  }

  dispose(): void {
    this.stopAll();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
