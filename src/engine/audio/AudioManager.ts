import { clamp } from '../utils/math';
import { EngineSound } from './EngineSound';
import { EvSound } from './EvSound';
import { Ambience } from './Ambience';
import { makeNoise, noiseSource, type NoiseBank } from './Noise';

/**
 * All game sound, synthesised live with the Web Audio API: no audio
 * files to download. Browsers only allow sound after the player
 * interacts, so the context is created on the first tap or key press.
 *
 * Mix: engine / effects / ambience buses → master → limiter → speakers.
 */

export interface AudioFrame {
  /** Electric drivetrain instead of the six-cylinder. */
  electric: boolean;
  rpm: number;
  /** 0..1 how hard the engine is working. */
  load: number;
  /** m/s */
  speed: number;
  offRoad: boolean;
  /** 0..1 tyre slip (cornering or braking at the limit). */
  slip: number;
  village: boolean;
  /** Menu backdrop: quieter, more distant mix. */
  menu: boolean;
}

export interface Volumes {
  master: number;
  engine: number;
  effects: number;
  ambience: number;
  muted: boolean;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private noise!: NoiseBank;
  private master!: GainNode;
  private engineBus!: GainNode;
  private sfxBus!: GainNode;
  private ambBus!: GainNode;
  private engine!: EngineSound;
  private ev!: EvSound;
  private ambience!: Ambience;
  private road!: { gain: GainNode; filter: BiquadFilterNode };
  private gravel!: { gain: GainNode; filter: BiquadFilterNode };
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private screech!: { gain: GainNode; a: BiquadFilterNode; b: BiquadFilterNode };
  private horn!: GainNode;
  private volumes: Volumes = { master: 0.8, engine: 0.8, effects: 0.8, ambience: 0.6, muted: false };
  private paused = false;
  private lastImpact = 0;
  private analyser: AnalyserNode | null = null;

  get started() {
    return this.ctx !== null;
  }

  /** Call from a user gesture (tap, click, key). Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.paused) void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx({ latencyHint: 'interactive' }));
    this.noise = makeNoise(ctx);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    limiter.connect(ctx.destination);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 8192;
    limiter.connect(this.analyser);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(limiter);
    this.engineBus = this.bus();
    this.sfxBus = this.bus();
    this.ambBus = this.bus();

    this.engine = new EngineSound(ctx, this.noise, this.engineBus);
    this.ev = new EvSound(ctx, this.engineBus);
    this.ambience = new Ambience(ctx, this.noise, this.ambBus);
    this.road = this.noiseLayer(this.noise.brown, 'lowpass', 420, 0.7);
    this.gravel = this.noiseLayer(this.noise.white, 'bandpass', 1900, 0.8);
    this.wind = this.noiseLayer(this.noise.pink, 'bandpass', 650, 0.45);
    // Tyre squeal: two resonant bands an awkward interval apart.
    const sq = ctx.createGain();
    sq.gain.value = 0;
    const a = ctx.createBiquadFilter();
    a.type = 'bandpass';
    a.frequency.value = 2700;
    a.Q.value = 9;
    const b = ctx.createBiquadFilter();
    b.type = 'bandpass';
    b.frequency.value = 3550;
    b.Q.value = 11;
    const src = noiseSource(ctx, this.noise.white);
    src.connect(a).connect(sq);
    src.connect(b).connect(sq);
    sq.connect(this.sfxBus);
    this.screech = { gain: sq, a, b };
    this.horn = this.makeHorn();

    this.applyVolumes(0.3); // gentle fade-in
  }

  /** Output loudness and strongest frequency (for the debug overlay and tests). */
  level(): { rms: number; peakHz: number; state: string } {
    if (!this.ctx || !this.analyser) return { rms: 0, peakHz: 0, state: 'not started' };
    const a = this.analyser;
    const time = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(time);
    let sum = 0;
    for (const x of time) sum += x * x;
    const freq = new Float32Array(a.frequencyBinCount);
    a.getFloatFrequencyData(freq);
    let best = 0;
    for (let i = 2; i < freq.length; i++) if (freq[i] > freq[best]) best = i;
    return { rms: Math.sqrt(sum / time.length), peakHz: (best * this.ctx.sampleRate) / a.fftSize, state: this.ctx.state };
  }

  setVolumes(v: Volumes) {
    this.volumes = v;
    this.applyVolumes();
  }

  /** Pause menu / hidden tab: silence everything. */
  setPaused(paused: boolean) {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  setHorn(on: boolean) {
    if (!this.ctx) return;
    this.horn.gain.setTargetAtTime(on ? 0.22 : 0, this.ctx.currentTime, on ? 0.008 : 0.03);
  }

  /** Thud plus metal scrape, scaled by how hard the hit was (0..1). */
  impact(strength: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (t - this.lastImpact < 0.25) return;
    this.lastImpact = t;
    const s = clamp(strength, 0.1, 1);

    const thud = ctx.createOscillator();
    thud.frequency.setValueAtTime(140, t);
    thud.frequency.exponentialRampToValueAtTime(42, t + 0.25);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.9 * s, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    thud.connect(tg).connect(this.sfxBus);
    thud.start(t);
    thud.stop(t + 0.4);

    const crunch = ctx.createBufferSource();
    crunch.buffer = this.noise.white;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.7 * s, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    crunch.connect(lp).connect(cg).connect(this.sfxBus);
    crunch.start(t, Math.random() * 2, 0.25);

    const scrape = ctx.createBufferSource();
    scrape.buffer = this.noise.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3200, t);
    bp.frequency.linearRampToValueAtTime(1800, t + 0.5);
    bp.Q.value = 3;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.linearRampToValueAtTime(0.35 * s, t + 0.03);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    scrape.connect(bp).connect(sg).connect(this.sfxBus);
    scrape.start(t, Math.random() * 2, 0.6);
  }

  /** Short mechanical clunk on each gear change. */
  shift() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 260;
    bp.Q.value = 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    src.connect(bp).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 2, 0.08);
  }

  update(f: AudioFrame) {
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    const t = ctx.currentTime;
    const k = 0.06;
    const v = f.speed;
    const menu = f.menu ? 0.55 : 1;

    if (f.electric) {
      this.engine.silence();
      this.ev.update(v, f.load, menu);
    } else {
      this.ev.silence();
      this.engine.update(f.rpm, f.load, menu);
    }

    // Tyre roar on asphalt; crunching gravel on the verge.
    const roll = clamp(v / 52, 0, 1);
    this.road.gain.gain.setTargetAtTime(f.offRoad ? 0.05 * roll : 0.42 * Math.pow(roll, 1.2) * menu, t, k);
    this.road.filter.frequency.setTargetAtTime(220 + roll * 500, t, k);
    const crunch = f.offRoad ? clamp(v / 25, 0, 1) * (0.55 + Math.random() * 0.45) : 0;
    this.gravel.gain.gain.setTargetAtTime(crunch * 0.32 * menu, t, 0.02);
    this.gravel.filter.frequency.setTargetAtTime(1400 + Math.random() * 1400, t, 0.02);

    // Wind grows with the square of speed.
    this.wind.gain.gain.setTargetAtTime(0.32 * roll * roll * menu, t, k);
    this.wind.filter.frequency.setTargetAtTime(450 + roll * 900, t, k);

    // Squeal only above walking pace, with a little wobble.
    const slip = v > 8 && !f.offRoad ? clamp(f.slip, 0, 1) : 0;
    this.screech.gain.gain.setTargetAtTime(slip * 0.22 * menu, t, 0.04);
    const wob = 1 + Math.sin(t * 31) * 0.03;
    this.screech.a.frequency.setTargetAtTime(2600 * wob + slip * 300, t, 0.02);
    this.screech.b.frequency.setTargetAtTime(3500 * wob + slip * 250, t, 0.02);

    this.ambience.update(f.village);
  }

  private bus() {
    const g = this.ctx!.createGain();
    g.connect(this.master);
    return g;
  }

  private noiseLayer(buffer: AudioBuffer, type: BiquadFilterType, freq: number, q: number) {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    noiseSource(ctx, buffer).connect(filter).connect(gain).connect(this.sfxBus);
    return { gain, filter };
  }

  /** Dual-tone electric horn, the soundtrack of every Indian road. */
  private makeHorn(): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 3);
    }
    shaper.curve = curve;
    for (const f of [415, 497]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = 0.5;
      o.connect(og).connect(shaper);
      o.start();
    }
    shaper.connect(lp).connect(g).connect(this.sfxBus);
    return g;
  }

  private applyVolumes(fade = 0.05) {
    if (!this.ctx) return;
    const v = this.volumes;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.muted ? 0 : v.master, t, fade);
    this.engineBus.gain.setTargetAtTime(v.engine, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(v.effects, t, 0.05);
    this.ambBus.gain.setTargetAtTime(v.ambience, t, 0.05);
  }
}
