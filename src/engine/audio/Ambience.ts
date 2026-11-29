import { noiseSource, type NoiseBank } from './Noise';

/**
 * Indian countryside soundscape, synthesised: a breeze, small birds,
 * the Asian koel's rising "ku-oo" call, and now and then a distant
 * temple bell. Everything is scheduled at random and panned around
 * the listener so it never loops audibly.
 */
export class Ambience {
  private readonly breeze: GainNode;
  private nextBird = 0;
  private nextKoel = 0;
  private nextBell = 0;
  private started = false;

  constructor(private readonly ctx: AudioContext, noise: NoiseBank, private readonly out: AudioNode) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    this.breeze = ctx.createGain();
    this.breeze.gain.value = 0.05;
    noiseSource(ctx, noise.pink).connect(lp).connect(this.breeze).connect(out);
  }

  update(village: boolean) {
    const t = this.ctx.currentTime;
    if (!this.started) {
      this.started = true;
      this.nextBird = t + 1;
      this.nextKoel = t + 6 + Math.random() * 8;
      this.nextBell = t + 20 + Math.random() * 20;
    }
    // Gusts: the breeze swells and fades slowly.
    const gust = 0.035 + 0.03 * (0.5 + 0.5 * Math.sin(t * 0.23) * Math.sin(t * 0.071 + 1.3));
    this.breeze.gain.setTargetAtTime(gust, t, 0.5);

    if (t >= this.nextBird) {
      this.birdSong();
      this.nextBird = t + 0.8 + Math.random() * 3.5;
    }
    if (t >= this.nextKoel) {
      this.koel();
      this.nextKoel = t + 14 + Math.random() * 22;
    }
    if (village && t >= this.nextBell) {
      this.templeBell();
      this.nextBell = t + 25 + Math.random() * 35;
    }
  }

  private voice(pan: number, gain: number) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    g.connect(p).connect(this.out);
    return g;
  }

  /** A few quick chirps from a small bird somewhere nearby. */
  private birdSong() {
    const ctx = this.ctx;
    const dest = this.voice(Math.random() * 1.6 - 0.8, 0.02 + Math.random() * 0.03);
    let t = ctx.currentTime + 0.02;
    const base = 2600 + Math.random() * 2200;
    const notes = 2 + Math.floor(Math.random() * 5);
    for (let i = 0; i < notes; i++) {
      const dur = 0.04 + Math.random() * 0.09;
      const o = ctx.createOscillator();
      o.type = 'sine';
      const f0 = base * (0.85 + Math.random() * 0.3);
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * (Math.random() < 0.5 ? 1.35 : 0.72), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur + 0.03 + Math.random() * 0.08;
    }
  }

  /** Asian koel: "ku-oo", repeated, each call a little higher. */
  private koel() {
    const ctx = this.ctx;
    const dest = this.voice(Math.random() * 1.4 - 0.7, 0.035);
    let t = ctx.currentTime + 0.05;
    const calls = 3 + Math.floor(Math.random() * 3);
    let pitch = 700 + Math.random() * 80;
    for (let i = 0; i < calls; i++) {
      for (const [from, to, dur] of [[pitch, pitch * 1.06, 0.16], [pitch * 1.25, pitch * 1.42, 0.3]] as const) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(from, t);
        o.frequency.linearRampToValueAtTime(to, t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(1, t + 0.04);
        g.gain.setValueAtTime(1, t + dur - 0.06);
        g.gain.linearRampToValueAtTime(0, t + dur);
        o.connect(g).connect(dest);
        o.start(t);
        o.stop(t + dur + 0.02);
        t += dur + 0.05;
      }
      t += 0.35;
      pitch *= 1.07;
    }
  }

  /** Distant brass bell: inharmonic partials with a long decay. */
  private templeBell() {
    const ctx = this.ctx;
    const dest = this.voice(Math.random() * 1.6 - 0.8, 0.03);
    const t = ctx.currentTime + 0.05;
    const f = 480 + Math.random() * 120;
    const strikes = 1 + Math.floor(Math.random() * 3);
    for (let s = 0; s < strikes; s++) {
      const ts = t + s * 1.4;
      for (const [ratio, amp, decay] of [[1, 1, 3.5], [2.0, 0.5, 2.5], [2.76, 0.4, 2], [5.4, 0.22, 1.2], [8.9, 0.1, 0.7]] as const) {
        const o = ctx.createOscillator();
        o.frequency.value = f * ratio;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, ts);
        g.gain.linearRampToValueAtTime(amp, ts + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0005, ts + decay);
        o.connect(g).connect(dest);
        o.start(ts);
        o.stop(ts + decay + 0.05);
      }
    }
  }
}
