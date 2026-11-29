import * as THREE from 'three';
import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { ROAD } from '../../config';
import { SeededRandom } from '../utils/SeededRandom';
import { smoothstep } from '../utils/math';
import type { BiomeDef } from './Biomes';

/** Surface mix for one ground vertex. */
export interface GroundMix {
  /** 0..1 dirt instead of grass. */
  dirt: number;
  /** 0..1 crop field instead of grass. */
  field: number;
  /** Crop colour (linear). */
  color: THREE.Color;
}

const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const MUSTARD = srgb(206, 176, 58);
const CROP = srgb(96, 138, 46);
const YOUNG = srgb(132, 164, 70);
const STUBBLE = srgb(178, 152, 96);

/**
 * Land beside the road. Height and surface depend on the road height,
 * the distance from the road and world-space noise, so neighbouring
 * chunks always line up exactly.
 */
export class Terrain {
  private readonly hills: NoiseFunction2D;
  private readonly fields: NoiseFunction2D;
  private readonly detail: NoiseFunction2D;

  constructor(seed: number) {
    const rng = new SeededRandom(seed ^ 0x5eed);
    this.hills = createNoise2D(rng.next);
    this.fields = createNoise2D(rng.next);
    this.detail = createNoise2D(rng.next);
  }

  /** Ground height at `offset` metres from the centerline. */
  height(offset: number, wx: number, wz: number, roadY: number, biome: BiomeDef): number {
    const o = Math.abs(offset);
    const base = roadY - 0.04;
    if (o <= ROAD.vergeEdge) return base - smoothstep(4.4, 6, o) * 0.06;
    // Shallow drainage ditch just past the verge.
    const ditch = -0.6 * smoothstep(ROAD.vergeEdge, ROAD.vergeEdge + 1.8, o) * (1 - smoothstep(ROAD.vergeEdge + 2.4, ROAD.vergeEdge + 5.5, o));
    const t = smoothstep(ROAD.vergeEdge + 2, ROAD.vergeEdge + 45, o);
    const n = this.hills(wx / 170, wz / 170) * 0.75 + this.hills(wx / 60, wz / 60) * 0.25;
    const far = smoothstep(55, ROAD.terrainExtent, o) ** 1.5 * biome.farRise;
    const bumps = this.detail(wx / 9, wz / 9) * 0.22 * smoothstep(ROAD.vergeEdge + 3, ROAD.vergeEdge + 12, o);
    return base - 0.06 + ditch + t * n * biome.terrainAmp + far * (0.6 + 0.4 * n) + bumps;
  }

  /** What the ground is made of at this spot. */
  mix(offset: number, wx: number, wz: number, rise: number, out: GroundMix): GroundMix {
    const o = Math.abs(offset);
    const patches = this.detail(wx / 7, wz / 7);
    out.field = 0;
    out.color.copy(CROP);
    // Packed-earth shoulder next to the asphalt, fading into the verge.
    out.dirt = 1 - smoothstep(4.7, 6.4, o) + (o < ROAD.vergeEdge + 3 ? Math.max(0, patches - 0.55) * 1.5 : 0);
    if (o > ROAD.vergeEdge + 4 && rise < 9) {
      const f = this.fields(wx / 75, wz / 75);
      const edge = (x: number, at: number) => smoothstep(at - 0.025, at + 0.025, x);
      const mustard = edge(f, 0.42);
      const crop = edge(f, 0.17) * (1 - mustard);
      const young = edge(-f, 0.62);
      out.field = Math.max(mustard, crop, young * 0.9);
      out.color.copy(CROP).lerp(MUSTARD, mustard).lerp(YOUNG, young);
      const g = this.fields(wx / 31 + 40, wz / 31 - 17);
      if (crop > 0.5 && g > 0.45) out.color.lerp(STUBBLE, 0.8);
      // Ploughed plots between the fields.
      const plough = edge(-f, 0.48) * (1 - young);
      out.dirt = Math.max(out.dirt, plough);
      // Fade fields out on the hillsides.
      out.field *= 1 - smoothstep(5, 9, rise);
    }
    out.dirt = Math.min(1, Math.max(0, out.dirt));
    return out;
  }
}
