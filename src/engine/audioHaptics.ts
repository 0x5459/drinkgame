import type { GameId, MultiplierTier, MutationMeta } from '../config/gameConfig';

/**
 * Procedural Web Audio synthesizer + safe mobile haptics controller.
 * Zero external audio files — ultra-low latency and responsive to live probability.
 */
class AudioHapticsEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.6);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public vibrate(pattern: number | number[]) {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Silently ignore on unsupported platforms (e.g. iOS Safari)
      }
    }
  }

  public playSafeAction(gameId: GameId, prob: number) {
    const intensity = Math.min(1, Math.max(0, prob));
    this.vibrate(Math.round(14 + intensity * 24));
    const ctx = this.ensureContext();
    if (!ctx) return;

    switch (gameId) {
      case 'bottle':
        this.synthBottlePump(ctx, intensity);
        break;
      case 'revolver':
        this.synthRevolverClick(ctx, intensity);
        break;
      case 'lantern':
        this.synthHeartbeatPair(ctx, intensity, 0.32);
        break;
      case 'cups':
        this.synthCupClink(ctx, intensity);
        break;
    }
  }

  public playHoldChargeTick(prob: number) {
    const intensity = Math.min(1, Math.max(0, prob));
    this.vibrate([12, 24, 18]);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Fizzy gas hiss
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600 + intensity * 2400, now);
      filter.Q.value = 2.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08 + intensity * 0.08, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.17);
    }

    // Rising tension ping
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240 + intensity * 380, now);
    osc.frequency.exponentialRampToValueAtTime(340 + intensity * 520, now + 0.12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playAmbientHeartbeat(prob: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const intensity = Math.min(1, Math.max(0, prob));
    this.synthHeartbeatPair(ctx, intensity, 0.08 + intensity * 0.14);
  }

  public playPassTurn() {
    this.vibrate(10);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.09);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playTensionBuild(prob: number, durationMs: number) {
    const intensity = Math.min(1, Math.max(0, prob));
    this.vibrate(durationMs > 300 ? [15, 45, 22] : 12);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const durSec = Math.max(0.14, durationMs / 1000);

    // Rising taiko-drum + tension pitch sweep
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1450 + intensity * 1200, now + durSec);

    osc.frequency.setValueAtTime(110 + intensity * 70, now);
    osc.frequency.exponentialRampToValueAtTime(240 + intensity * 260, now + durSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08 + intensity * 0.06, now + durSec * 0.85);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.02);
  }

  public playSafeRelief(prob: number) {
    if (prob < 0.32) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Crisp joyful Japanese pentatonic festival chime (Yo scale)
    const notes = prob >= 0.55 ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  public playMutation(tone: MutationMeta['tone']) {
    this.vibrate([20, 40, 30]);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes: Record<MutationMeta['tone'], number[]> = {
      danger: [330, 466, 622],
      cool: [660, 523, 392],
      gold: [440, 554, 659],
      party: [523, 659, 784, 1046],
    };
    const seq = notes[tone];
    seq.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      osc.type = tone === 'danger' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playBoom(tier: MultiplierTier) {
    this.vibrate(tier === 3 ? [120, 50, 160, 50, 220] : [100, 45, 160]);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Cork POP transient + sub drop
    const popOsc = ctx.createOscillator();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime(220, now);
    popOsc.frequency.exponentialRampToValueAtTime(42, now + 0.34);
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.45, now);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    popOsc.connect(popGain).connect(ctx.destination);
    popOsc.start(now);
    popOsc.stop(now + 0.4);

    // 2. Erupting sparkling foam spray
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1200, now);
      filter.frequency.exponentialRampToValueAtTime(3400, now + 0.25);
      filter.Q.value = 0.9;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.28, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now + 0.02);
      noise.stop(now + 0.55);
    }

    // 3. Festive Izakaya gong / warm brass power chord
    const chord = tier === 3 ? [261.6, 329.6, 392, 523.3] : [261.6, 329.6, 392];
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.06 + i * 0.02);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + 0.06);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + 0.06);
      osc.stop(now + 0.75);
    });
  }

  private synthBottlePump(ctx: AudioContext, intensity: number) {
    const now = ctx.currentTime;
    // Bubble fizz
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1800 + intensity * 1500, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.15);
    }
    // Hollow glass thump rising in pitch with pressure
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startFreq = 190 + intensity * 240;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.48, now + 0.11);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private synthRevolverClick(ctx: AudioContext, intensity: number) {
    const now = ctx.currentTime;
    // 2 quick brass cylinder ratchet ticks + crisp metallic dry-fire snap
    const clicks = [0, 0.045, 0.11];
    clicks.forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = idx === 2 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(idx === 2 ? 1350 + intensity * 480 : 880 + idx * 180, t);
      osc.frequency.exponentialRampToValueAtTime(idx === 2 ? 260 : 320, t + 0.035);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(idx === 2 ? 0.19 : 0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    });
  }

  private synthHeartbeatPair(ctx: AudioContext, intensity: number, volume: number) {
    const now = ctx.currentTime;
    const beats = [0, 0.14 - intensity * 0.03];
    beats.forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 96 + intensity * 24 : 78 + intensity * 18, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.11);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume * (idx === 0 ? 1 : 0.72), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  private synthCupClink(ctx: AudioContext, intensity: number) {
    const now = ctx.currentTime;
    // Resonant stoneware/ceramic chime pair
    const freqs = [1180 + intensity * 340, 1790 + intensity * 420];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(idx === 0 ? 0.16 : 0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    });
  }
}

export const audioHaptics = new AudioHapticsEngine();
