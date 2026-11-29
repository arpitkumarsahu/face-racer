import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { ROAD } from '../../config';
import { SeededRandom } from '../utils/SeededRandom';
import { smoothstep } from '../utils/math';
import { biomeAt } from './Biomes';

/** A point on the road centerline. Heading 0 = facing -Z; positive turns right. */
export interface RoadSample {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** 1/m, positive = curving right. */
  curvature: number;
  /** rise / run */
  slope: number;
}

export const newSample = (): RoadSample => ({ x: 0, y: 0, z: 0, heading: 0, curvature: 0, slope: 0 });

/**
 * The endless road centerline, generated on demand from a seed.
 * Samples are stored every ROAD.step metres; old ones are trimmed.
 * Same seed → same road, every time.
 */
export class RoadPath {
  private readonly curveNoise: NoiseFunction2D;
  private readonly hillNoise: NoiseFunction2D;
  private base = 0; // index of xs[0]
  private xs: number[] = [];
  private ys: number[] = [];
  private zs: number[] = [];
  private hs: number[] = [];
  private ks: number[] = [];

  constructor(seed: number) {
    const rng = new SeededRandom(seed);
    this.curveNoise = createNoise2D(rng.next);
    this.hillNoise = createNoise2D(rng.next);
    this.push(0, 0, 0);
  }

  /** Make sure samples exist up to distance `s`. */
  ensure(s: number) {
    const target = Math.ceil(s / ROAD.step) + 2;
    while (this.base + this.xs.length <= target) {
      const i = this.base + this.xs.length - 1; // last index
      const j = i - this.base;
      const sMid = (i + 0.5) * ROAD.step;
      const kMid = this.curvatureAt(sMid);
      const h = this.hs[j] + kMid * ROAD.step;
      const hMid = (this.hs[j] + h) / 2;
      this.push(this.xs[j] + Math.sin(hMid) * ROAD.step, this.zs[j] - Math.cos(hMid) * ROAD.step, h);
    }
  }

  /** Drop samples before distance `s`. */
  trim(s: number) {
    const drop = Math.floor(s / ROAD.step) - this.base;
    if (drop <= 0 || drop >= this.xs.length - 2) return;
    this.xs.splice(0, drop);
    this.ys.splice(0, drop);
    this.zs.splice(0, drop);
    this.hs.splice(0, drop);
    this.ks.splice(0, drop);
    this.base += drop;
  }

  /** Interpolated centerline sample at distance `s`. */
  sample(s: number, out: RoadSample = newSample()): RoadSample {
    this.ensure(s + ROAD.step);
    const f = Math.max(0, s / ROAD.step - this.base);
    const i = Math.min(Math.floor(f), this.xs.length - 2);
    const t = f - i;
    out.x = this.xs[i] + (this.xs[i + 1] - this.xs[i]) * t;
    out.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * t;
    out.z = this.zs[i] + (this.zs[i + 1] - this.zs[i]) * t;
    out.heading = this.hs[i] + (this.hs[i + 1] - this.hs[i]) * t;
    out.curvature = this.ks[i] + (this.ks[i + 1] - this.ks[i]) * t;
    out.slope = (this.ys[i + 1] - this.ys[i]) / ROAD.step;
    return out;
  }

  private push(x: number, z: number, heading: number) {
    const s = (this.base + this.xs.length) * ROAD.step;
    this.xs.push(x);
    this.zs.push(z);
    this.hs.push(heading);
    this.ys.push(this.elevationAt(s));
    this.ks.push(this.curvatureAt(s));
  }

  private curvatureAt(s: number): number {
    const biome = biomeAt(s);
    // Two octaves: long sweeping bends plus occasional tighter ones.
    const n = this.curveNoise(s / 520, 0.5) * 0.75 + this.curveNoise(s / 190, 7.3) * 0.25;
    // Dead zone so the road has proper straights between bends.
    const shaped = Math.sign(n) * Math.max(0, Math.abs(n) - 0.18) / 0.82;
    const warm = smoothstep(ROAD.runUp, ROAD.runUp + 220, s);
    return shaped * biome.maxCurvature * warm;
  }

  private elevationAt(s: number): number {
    const biome = biomeAt(s);
    const n = this.hillNoise(s / 420, 1.7) * 0.8 + this.hillNoise(s / 150, 4.1) * 0.2;
    const warm = smoothstep(ROAD.runUp * 0.5, ROAD.runUp + 200, s);
    return n * biome.roadHillAmp * warm;
  }
}
