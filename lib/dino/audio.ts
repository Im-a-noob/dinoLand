export interface PreloadedAudioSpec {
  key: string;
  label: string;
  factory: (ctx: BaseAudioContext) => AudioBuffer;
}

/**
 * Deterministic procedural AudioBuffer factories preloaded by GameAssetManager
 * before the game loop starts (zero network 404s, immune to autoplay blocking).
 */
export function createPreloadedAudioSpecs(): PreloadedAudioSpec[] {
  return [
    {
      key: 'noise_white',
      label: 'Audio: Roar & Melee Noise Buffer',
      factory: (ctx) => {
        const len = Math.floor(ctx.sampleRate * 1.2);
        const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let seed = 13379;
        for (let i = 0; i < len; i++) {
          seed = (seed * 16807) % 2147483647;
          data[i] = ((seed - 1) / 2147483646) * 2 - 1;
        }
        return buffer;
      },
    },
    {
      key: 'noise_rumble',
      label: 'Audio: Seismic Impact Buffer',
      factory: (ctx) => {
        const len = Math.floor(ctx.sampleRate * 1.0);
        const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let last = 0;
        let seed = 48271;
        for (let i = 0; i < len; i++) {
          seed = (seed * 16807) % 2147483647;
          const white = ((seed - 1) / 2147483646) * 2 - 1;
          // Simple 1-pole brownian rumble filter
          last = (last + 0.04 * white) / 1.04;
          const env = Math.pow(1 - i / len, 1.35);
          data[i] = Math.max(-1, Math.min(1, last * 3.8 * env));
        }
        return buffer;
      },
    },
    {
      key: 'sfx_water_splash',
      label: 'Audio: Lagoon Water Splash Buffer',
      factory: (ctx) => {
        const len = Math.floor(ctx.sampleRate * 0.45);
        const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let lp = 0;
        let seed = 91823;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          seed = (seed * 16807) % 2147483647;
          const white = ((seed - 1) / 2147483646) * 2 - 1;
          lp += 0.18 * (white - lp);
          const attack = Math.min(1, t * 18);
          const decay = Math.pow(1 - t, 1.9);
          data[i] = lp * attack * decay * 1.4;
        }
        return buffer;
      },
    },
    {
      key: 'sfx_impact_crack',
      label: 'Audio: Kinetic Impact Transient',
      factory: (ctx) => {
        const len = Math.floor(ctx.sampleRate * 0.28);
        const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let seed = 77321;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          seed = (seed * 16807) % 2147483647;
          const white = ((seed - 1) / 2147483646) * 2 - 1;
          const thump = Math.sin(2 * Math.PI * (145 * Math.pow(0.28, t)) * (i / ctx.sampleRate));
          const env = Math.pow(1 - t, 2.4);
          data[i] = Math.max(-1, Math.min(1, (thump * 0.72 + white * 0.45 * Math.pow(1 - t, 3.2)) * env));
        }
        return buffer;
      },
    },
  ];
}

export class DinoAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;
  private preloadedBuffers = new Map<string, AudioBuffer>();
  private rainSrc: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private waterfallSrc: AudioBufferSourceNode | null = null;
  private waterfallGain: GainNode | null = null;
  private ambienceReady = false;
  private natureChirpTimer = 1.8;

  constructor(muted = false) {
    this.muted = muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.ctx) {
      const now = this.ctx.currentTime;
      this.rainGain?.gain.setTargetAtTime(0, now, 0.06);
      this.waterfallGain?.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Attaches preloaded AudioBuffers synthesized or decoded by GameAssetManager
   * before the game loop begins.
   */
  public attachPreloadedBuffers(buffers: ReadonlyMap<string, AudioBuffer>): void {
    buffers.forEach((buf, key) => {
      this.preloadedBuffers.set(key, buf);
    });
    const white = buffers.get('noise_white');
    if (white) {
      this.noiseBuffer = white;
    }
  }

  public getPreloadedBufferCount(): number {
    return this.preloadedBuffers.size;
  }

  /**
   * Plays any preloaded AudioBuffer clip (procedural or decoded URL) with
   * optional volume and playback pitch rate.
   */
  public playPreloadedBuffer(
    key: string,
    volume = 0.22,
    playbackRate = 1.0,
  ): boolean {
    if (this.muted) return false;
    this.unlock();
    if (!this.ctx) return false;
    const buf = this.preloadedBuffers.get(key);
    if (!buf) return false;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(playbackRate, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, volume), now);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    return true;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      if (!this.noiseBuffer) {
        this.buildNoiseBuffer();
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public playRoar(basePitchHz: number, growthFactor: number): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const pitch = basePitchHz * (1.35 - growthFactor * 0.45);
    const duration = 0.9 + growthFactor * 0.35;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(pitch * 1.15, now);
    osc1.frequency.exponentialRampToValueAtTime(pitch * 1.5, now + 0.16);
    osc1.frequency.exponentialRampToValueAtTime(pitch * 0.58, now + duration);

    osc2.frequency.setValueAtTime(pitch * 0.5, now);
    osc2.frequency.exponentialRampToValueAtTime(pitch * 0.34, now + duration);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(pitch * 3.4, now);
    filter.frequency.exponentialRampToValueAtTime(pitch * 1.3, now + duration);
    filter.Q.value = 2.4;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.04);
    osc2.stop(now + duration + 0.04);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(520, now);
      nFilter.Q.value = 1.5;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.12, now + 0.1);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.9);
      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + duration);
    }
  }

  public playBite(hit: boolean): void {
    this.playSlash(1, hit, false);
  }

  public playSlash(comboStep: number, hit: boolean, isCrit: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Whoosh noise layer for melee swing
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const startFreq = comboStep === 3 ? 620 : 950 + comboStep * 140;
      filter.frequency.setValueAtTime(startFreq, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.13);
      filter.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.15);
    }

    if (hit) {
      // Punchy impact thud
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isCrit ? 'sawtooth' : 'square';
      const baseHz = isCrit ? 220 : 170 + comboStep * 22;
      osc.frequency.setValueAtTime(baseHz, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + (isCrit ? 0.2 : 0.13));

      gain.gain.setValueAtTime(isCrit ? 0.24 : 0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (isCrit ? 0.21 : 0.14));

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);

      // Metallic ARPG critical ring accent
      if (isCrit) {
        const ring = this.ctx.createOscillator();
        const rGain = this.ctx.createGain();
        ring.type = 'triangle';
        ring.frequency.setValueAtTime(1046, now);
        ring.frequency.exponentialRampToValueAtTime(620, now + 0.24);
        rGain.gain.setValueAtTime(0.12, now);
        rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        ring.connect(rGain);
        rGain.connect(this.ctx.destination);
        ring.start(now);
        ring.stop(now + 0.27);
      }
    }
  }

  public playHeavyImpact(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Deep sub-bass seismic slam
    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.34);
    sGain.gain.setValueAtTime(0.32, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    sub.connect(sGain);
    sGain.connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + 0.38);

    // Crushing crunch noise
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1100, now);
      filt.frequency.exponentialRampToValueAtTime(180, now + 0.28);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      src.connect(filt);
      filt.connect(nGain);
      nGain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.32);
    }
  }

  public playTailWhip(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(340, now);
      filt.frequency.exponentialRampToValueAtTime(1400, now + 0.14);
      filt.frequency.exponentialRampToValueAtTime(260, now + 0.32);
      filt.Q.value = 1.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.35);
    }
  }

  public playDash(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.setValueAtTime(650, now);
    filt.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.21);
  }

  public playDodge(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.12);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playPotion(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [392, 523.25, 659.25, 783.99];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playHitTaken(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playLegendaryDrop(isElite: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Resonant gothic bronze gong + ascending shimmer
    const base = isElite ? 220 : 293.66;
    const partials = isElite ? [1, 1.5, 2.02, 3.01] : [1, 1.5];
    partials.forEach((mult, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(base * mult, now + idx * 0.03);
      g.gain.setValueAtTime(0.001, now + idx * 0.03);
      g.gain.linearRampToValueAtTime(
        isElite ? 0.13 / (idx + 1) : 0.09 / (idx + 1),
        now + idx * 0.03 + 0.03,
      );
      g.gain.exponentialRampToValueAtTime(0.001, now + (isElite ? 1.15 : 0.55));
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + idx * 0.03);
      osc.stop(now + (isElite ? 1.2 : 0.6));
    });
  }

  public playFootstep(heavyFactor: number, inWater: boolean): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (inWater && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(750, now);
      filt.frequency.exponentialRampToValueAtTime(320, now + 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.15);
      return;
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = 95 - heavyFactor * 36;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.08);

    gain.gain.setValueAtTime(0.04 + heavyFactor * 0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playDrink(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280 + i * 75, t);
      osc.frequency.exponentialRampToValueAtTime(480 + i * 70, t + 0.07);
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.085);
    }
  }

  public playEat(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.11;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920 - i * 180, t);
      filter.Q.value = 2.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(filter);
      filtConnect(src, filter, g, this.ctx.destination);
      src.start(t);
      src.stop(t + 0.1);
    }
  }

  public playChime(type: 'quest' | 'evolve' | 'hatch'): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const notes =
      type === 'evolve'
        ? [293.66, 369.99, 440, 587.33]
        : type === 'hatch'
          ? [392, 523.25, 659.25]
          : [330, 440, 554.37];

    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public playMeteorSlam(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Massive subterranean earthquake drop
    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.65);
    sGain.gain.setValueAtTime(0.38, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    sub.connect(sGain);
    sGain.connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + 0.7);

    // Molten roar crackle
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1650, now);
      filt.frequency.exponentialRampToValueAtTime(140, now + 0.58);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.28, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      src.connect(filt);
      filt.connect(nGain);
      nGain.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.62);
    }
  }

  public playFlurryHit(step: number, isCrit: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isCrit ? 'sawtooth' : 'triangle';
    const pitch = 240 + step * 75;
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.11);
    g.gain.setValueAtTime(isCrit ? 0.2 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playAegisActivate(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const chord = [261.63, 392.0, 523.25];
    chord.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.04, now + 0.35);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);
    });
  }

  public playAegisCounter(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.26);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playSkillUnlock(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [349.23, 440.0, 523.25, 698.46];
    notes.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public playShrineActivate(type: 'conduit' | 'frenzy' | 'protection'): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes =
      type === 'conduit'
        ? [392, 587.33, 783.99, 1046.5]
        : type === 'frenzy'
          ? [293.66, 440, 587.33, 880]
          : [261.63, 329.63, 392, 523.25];
    notes.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type === 'conduit' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(type === 'conduit' ? 0.09 : 0.13, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playConduitZap(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.13);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playGloryOrbPickup(stacks: number): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = 440 + stacks * 85;
    [base, base * 1.25, base * 1.5].forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.04;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playFrozenShatter(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [1320, 1760, 990].forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.025;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.18);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  public playMoltenDetonate(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.45);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playEggTap(progress01: number): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const baseFreq = 320 + Math.max(0, Math.min(1, progress01)) * 280;

    // Crisp hollow shell tap
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.4, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.08);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);

    // Cheerful rising harmonic ping
    const ping = this.ctx.createOscillator();
    const pg = this.ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(baseFreq * 1.5, now + 0.02);
    pg.gain.setValueAtTime(0.001, now + 0.02);
    pg.gain.linearRampToValueAtTime(0.11, now + 0.04);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    ping.connect(pg);
    pg.connect(this.ctx.destination);
    ping.start(now + 0.02);
    ping.stop(now + 0.21);
  }

  public playMudSplash(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(620, now);
      filt.frequency.exponentialRampToValueAtTime(220, now + 0.35);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      filtConnect(src, filt, g, this.ctx.destination);
      src.start(now);
      src.stop(now + 0.4);
    }
    [210, 315].forEach((f, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.08;
      const b = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      b.type = 'sine';
      b.frequency.setValueAtTime(f, t);
      b.frequency.exponentialRampToValueAtTime(f * 1.65, t + 0.09);
      bg.gain.setValueAtTime(0.12, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      b.connect(bg);
      bg.connect(this.ctx.destination);
      b.start(t);
      b.stop(t + 0.12);
    });
  }

  public playClawSharpen(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 3.2;
      filt.frequency.setValueAtTime(1100, now);
      filt.frequency.exponentialRampToValueAtTime(3400, now + 0.22);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      filtConnect(src, filt, g, this.ctx.destination);
      src.start(now);
      src.stop(now + 0.28);
    }
    const ring = this.ctx.createOscillator();
    const rg = this.ctx.createGain();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(880, now + 0.1);
    ring.frequency.exponentialRampToValueAtTime(1320, now + 0.28);
    rg.gain.setValueAtTime(0.1, now + 0.1);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    ring.connect(rg);
    rg.connect(this.ctx.destination);
    ring.start(now + 0.1);
    ring.stop(now + 0.36);
  }

  public playFruitChomp(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.13, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  public playBounceBoing(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.3);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playTreeShake(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(920, now);
      filt.Q.value = 0.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      filtConnect(src, filt, g, this.ctx.destination);
      src.start(now);
      src.stop(now + 0.3);
    }
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(145, now);
    thud.frequency.exponentialRampToValueAtTime(58, now + 0.18);
    tg.gain.setValueAtTime(0.18, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    thud.connect(tg);
    tg.connect(this.ctx.destination);
    thud.start(now);
    thud.stop(now + 0.22);
  }

  public playRockSmash(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1100, now);
      filt.frequency.exponentialRampToValueAtTime(220, now + 0.32);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      filtConnect(src, filt, g, this.ctx.destination);
      src.start(now);
      src.stop(now + 0.36);
    }
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.24);
    og.gain.setValueAtTime(0.2, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playSniff(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    [0, 0.13].forEach((offset) => {
      if (!this.ctx || !this.noiseBuffer) return;
      const t = now + offset;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(1850, t);
      filt.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      filtConnect(src, filt, g, this.ctx.destination);
      src.start(t);
      src.stop(t + 0.1);
    });
  }

  public playWildEggFound(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playFlowerGateChime(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [587.33, 739.99, 880].forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = now + idx * 0.06;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.13, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  private ensureAmbienceLoops(): void {
    if (this.ambienceReady || !this.ctx || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;

    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilt = this.ctx.createBiquadFilter();
    rainFilt.type = 'bandpass';
    rainFilt.frequency.value = 1650;
    rainFilt.Q.value = 0.65;
    const rainGain = this.ctx.createGain();
    rainGain.gain.value = 0;
    filtConnect(rainSrc, rainFilt, rainGain, this.ctx.destination);
    rainSrc.start();

    const wfSrc = this.ctx.createBufferSource();
    wfSrc.buffer = this.noiseBuffer;
    wfSrc.loop = true;
    const wfFilt = this.ctx.createBiquadFilter();
    wfFilt.type = 'lowpass';
    wfFilt.frequency.value = 540;
    const wfGain = this.ctx.createGain();
    wfGain.gain.value = 0;
    filtConnect(wfSrc, wfFilt, wfGain, this.ctx.destination);
    wfSrc.start();

    this.rainSrc = rainSrc;
    this.rainGain = rainGain;
    this.waterfallSrc = wfSrc;
    this.waterfallGain = wfGain;
    this.ambienceReady = true;
  }

  public updateAmbience(
    dt: number,
    state: {
      isNight: boolean;
      rainIntensity: number;
      waterfallProx: number;
      active: boolean;
    },
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.ensureAmbienceLoops();
    const now = this.ctx.currentTime;

    if (this.muted || !state.active) {
      this.rainGain?.gain.setTargetAtTime(0, now, 0.12);
      this.waterfallGain?.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    const targetRain = Math.max(0, Math.min(1, state.rainIntensity)) * 0.045;
    const targetWf = Math.max(0, Math.min(1, state.waterfallProx)) * 0.06;
    this.rainGain?.gain.setTargetAtTime(targetRain, now, 0.25);
    this.waterfallGain?.gain.setTargetAtTime(targetWf, now, 0.25);

    this.natureChirpTimer -= dt;
    if (this.natureChirpTimer <= 0) {
      this.natureChirpTimer = state.isNight ? 2.4 + Math.random() * 2.2 : 3.2 + Math.random() * 3.4;
      if (state.rainIntensity < 0.65) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        if (state.isNight) {
          // Gentle nighttime cricket trill
          osc.type = 'sine';
          osc.frequency.setValueAtTime(3400 + Math.random() * 450, now);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.018, now + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
          osc.connect(g);
          g.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.14);
        } else {
          // Soft daytime tropical bird chirp
          const f0 = 1450 + Math.random() * 550;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f0, now);
          osc.frequency.exponentialRampToValueAtTime(f0 * 1.32, now + 0.07);
          osc.frequency.exponentialRampToValueAtTime(f0 * 0.92, now + 0.16);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.022, now + 0.025);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          osc.connect(g);
          g.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.2);
        }
      }
    }
  }

  public dispose(): void {
    try {
      this.rainSrc?.stop();
      this.waterfallSrc?.stop();
    } catch {
      // Ignore already stopped sources
    }
    this.rainSrc = null;
    this.rainGain = null;
    this.waterfallSrc = null;
    this.waterfallGain = null;
    this.ambienceReady = false;
    this.preloadedBuffers.clear();
    this.noiseBuffer = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

function filtConnect(
  src: AudioBufferSourceNode,
  filter: BiquadFilterNode,
  gain: GainNode,
  dest: AudioDestinationNode,
): void {
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
}
