import { ENGINE } from '../player/Gearbox';
import { noiseSource, type NoiseBank } from './Noise';

/**
 * Straight-six engine, synthesised.
 *
 * A four-stroke engine repeats every two revolutions (rpm / 120 Hz).
 * A straight six fires six times in that cycle, so its sound is built
 * on harmonics 6, 12, 18… of the cycle, with weaker in-between orders
 * for the uneven, throaty character of a real exhaust. Layered on top:
 * pulsing exhaust roar, intake noise, soft-clip grit and a filter that
 * opens with throttle. Lifting off at high revs gives overrun crackles.
 */
export class EngineSound {
  readonly output: GainNode;
  private readonly ctx: AudioContext;
  private readonly noise: NoiseBank;
  private readonly cycle: OscillatorNode; // rpm/120, rich harmonic wave
  private readonly firing: OscillatorNode; // rpm/20, drives the roar pulses
  private readonly roarFilter: BiquadFilterNode;
  private readonly roarAmp: GainNode;
  private readonly roarGain: GainNode;
  private readonly intakeFilter: BiquadFilterNode;
  private readonly intakeGain: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly body: GainNode;
  private lastLoad = 0;
  private crackleUntil = 0;
  private nextPop = 0;

  constructor(ctx: AudioContext, noise: NoiseBank, out: AudioNode) {
    this.ctx = ctx;
    this.noise = noise;
    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(out);

    // Grit: soft clipping, then a low-pass that opens with throttle.
    const shaper = ctx.createWaveShaper();
    shaper.curve = softClip(2.2);
    shaper.oversample = '2x';
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.8;
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 180;
    lowShelf.gain.value = 5;
    shaper.connect(this.tone).connect(lowShelf).connect(this.output);

    // 1. Combustion: one oscillator per engine cycle with a crafted spectrum.
    this.cycle = ctx.createOscillator();
    this.cycle.setPeriodicWave(straightSixWave(ctx));
    this.body = ctx.createGain();
    this.body.gain.value = 0.55;
    this.cycle.connect(this.body).connect(shaper);

    // 2. Exhaust roar: band-passed noise pulsed at the firing rate.
    this.firing = ctx.createOscillator();
    this.firing.type = 'sine';
    this.roarFilter = ctx.createBiquadFilter();
    this.roarFilter.type = 'bandpass';
    this.roarFilter.Q.value = 0.9;
    this.roarAmp = ctx.createGain();
    this.roarAmp.gain.value = 0.5;
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.5;
    this.firing.connect(pulseDepth).connect(this.roarAmp.gain);
    this.roarGain = ctx.createGain();
    this.roarGain.gain.value = 0;
    noiseSource(ctx, noise.pink).connect(this.roarFilter).connect(this.roarAmp).connect(this.roarGain).connect(shaper);

    // 3. Intake: airy noise that rises with revs and throttle.
    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = 'bandpass';
    this.intakeFilter.Q.value = 1.4;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    noiseSource(ctx, noise.white).connect(this.intakeFilter).connect(this.intakeGain).connect(this.output);

    this.cycle.start();
    this.firing.start();
  }

  update(rpm: number, load: number, volume: number) {
    const t = this.ctx.currentTime;
    const k = 0.035; // smoothing time constant (s)
    const r = (rpm - ENGINE.idle) / (ENGINE.redline - ENGINE.idle); // 0..1
    // Tiny idle wobble so it never sounds like a pure tone.
    const wobble = 1 + (rpm < 1100 ? Math.sin(t * 7.3) * 0.012 : 0);
    this.cycle.frequency.setTargetAtTime((rpm / 120) * wobble, t, k);
    this.firing.frequency.setTargetAtTime(rpm / 20, t, k);

    this.roarFilter.frequency.setTargetAtTime(120 + (rpm / 20) * 2.2, t, k);
    this.roarGain.gain.setTargetAtTime(0.25 + load * 0.9, t, k);
    this.intakeFilter.frequency.setTargetAtTime(900 + r * 2600, t, k);
    this.intakeGain.gain.setTargetAtTime(load * (0.015 + r * 0.05), t, k);
    this.tone.frequency.setTargetAtTime(320 + (500 + 3600 * load) * (0.25 + 0.75 * Math.pow(r, 0.8)), t, k);
    this.body.gain.setTargetAtTime(0.45 + load * 0.25, t, k);
    this.output.gain.setTargetAtTime(volume * (0.16 + r * 0.22) * (0.6 + 0.4 * load), t, 0.05);

    // Overrun: lifting off sharply at high revs crackles for a moment.
    if (this.lastLoad - load > 0.25 && rpm > 4200) this.crackleUntil = t + 0.4 + Math.random() * 0.6;
    this.lastLoad = load;
    if (t < this.crackleUntil && load < 0.2 && t >= this.nextPop) {
      this.pop(volume);
      this.nextPop = t + 0.03 + Math.random() * 0.16;
    }
  }

  silence() {
    this.output.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    this.crackleUntil = 0;
  }

  private pop(volume: number) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500 + Math.random() * 900;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    const peak = volume * (0.25 + Math.random() * 0.35);
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.03 + Math.random() * 0.04);
    src.connect(bp).connect(g).connect(this.output);
    src.start(t, Math.random() * 2, 0.1);
  }
}

function straightSixWave(ctx: AudioContext): PeriodicWave {
  const n = 64;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    let a: number;
    if (i % 6 === 0) a = 1.0 / Math.pow(i / 6, 0.85); // firing orders
    else if (i % 3 === 0) a = 0.22 / Math.pow(i / 3, 0.7); // half-orders: exhaust character
    else a = 0.05 + 0.04 * Math.sin(i * 12.9898); // fixed "roughness"
    if (i <= 2) a = 0.18; // deep cycle rumble
    imag[i] = a;
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function softClip(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}
