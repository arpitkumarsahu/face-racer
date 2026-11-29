import * as THREE from 'three';
import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { ROAD } from '../../config';
import { SeededRandom, hashSeed } from '../utils/SeededRandom';
import { RoadPath, newSample, type RoadSample } from './RoadGenerator';
import { Terrain, type GroundMix } from './Terrain';
import { biomeAt } from './Biomes';
import { PropPool, PER_CHUNK, type Placement, type PropType } from './Props';
import type { WorldMaterials } from './Materials';

/** Terrain columns (m from centerline), ascending, for each side. */
const LEFT = [-170, -140, -115, -95, -78, -64, -52, -42, -34, -27, -21.5, -17, -13.5, -11.5, -10, -8.5, -7, -5.6, -4.6, -3.9];
const RIGHT = LEFT.map((o) => -o).reverse();
const ROAD_EDGE = ROAD.halfWidth + 0.25;
const ROAD_COLS = [-ROAD_EDGE, -2.2, 0, 2.2, ROAD_EDGE];
const GROUND_TILE = 6; // metres per grass texture tile
const ASPHALT_TILE = 4;

/** Road surface rises slightly at the centre so rain runs off (and light plays across it). */
export function roadCrown(offset: number): number {
  const t = Math.min(1, Math.abs(offset) / ROAD_EDGE);
  return 0.05 * (1 - t * t);
}

interface Chunk {
  index: number;
  slot: number;
  meshes: THREE.Object3D[];
}

/**
 * Keeps a window of road chunks around the car: builds the ones
 * coming into range and recycles the ones left behind.
 */
export class ChunkManager {
  readonly group = new THREE.Group();
  road!: RoadPath;
  private terrain!: Terrain;
  private villageNoise!: NoiseFunction2D;
  private seed = 0;
  private poleSide: 1 | -1 = 1;
  private readonly chunks = new Map<number, Chunk>();
  private readonly slots = ROAD.chunksBehind + ROAD.chunksAhead + 3;
  private readonly props: PropPool;
  private readonly s = newSample();
  private readonly mixOut: GroundMix = { dirt: 0, field: 0, color: new THREE.Color() };

  constructor(
    private readonly mats: WorldMaterials,
    private readonly density: () => { props: number; grass: number },
  ) {
    this.props = new PropPool(this.slots, mats);
    this.group.add(this.props.group);
  }

  /** True where the road runs through a village (for ambient sound). */
  isVillage(s: number): boolean {
    const s0 = Math.floor(s / ROAD.chunkLength) * ROAD.chunkLength;
    return this.villageNoise(s0 / 900, 3.3) > 0.05 && s0 > ROAD.runUp * 0.5;
  }

  get chunkCount() {
    return this.chunks.size;
  }

  reset(seed: number) {
    for (const index of [...this.chunks.keys()]) this.remove(index);
    this.seed = seed;
    this.road = new RoadPath(seed);
    this.terrain = new Terrain(seed);
    const rng = new SeededRandom(hashSeed(seed, 77));
    this.villageNoise = createNoise2D(rng.next);
    this.poleSide = rng.sign();
    this.update(0, Infinity);
  }

  /** Call every frame with the car's distance along the road. */
  update(carS: number, maxBuilds = 1) {
    const current = Math.floor(carS / ROAD.chunkLength);
    const first = Math.max(0, current - ROAD.chunksBehind);
    const last = current + ROAD.chunksAhead;
    for (const index of [...this.chunks.keys()]) {
      if (index < first || index > last) this.remove(index);
    }
    this.road.ensure((last + 2) * ROAD.chunkLength);
    let built = 0;
    for (let i = first; i <= last && built < maxBuilds; i++) {
      if (!this.chunks.has(i)) {
        this.build(i);
        built++;
      }
    }
    this.road.trim(first * ROAD.chunkLength - ROAD.chunkLength * 0.5);
  }

  dispose() {
    for (const index of [...this.chunks.keys()]) this.remove(index);
    this.props.dispose();
  }

  private remove(index: number) {
    const chunk = this.chunks.get(index);
    if (!chunk) return;
    for (const m of chunk.meshes) {
      this.group.remove(m);
      (m as THREE.Mesh).geometry.dispose();
    }
    this.props.clear(chunk.slot);
    this.chunks.delete(index);
  }

  private build(index: number) {
    const s0 = index * ROAD.chunkLength;
    const origin = this.road.sample(s0, newSample());
    const at = (m: THREE.Object3D) => {
      m.position.set(origin.x, origin.y, origin.z);
      return m;
    };

    const terrain = at(new THREE.Mesh(this.buildTerrain(s0, origin), this.mats.terrain));
    terrain.receiveShadow = true;
    const road = at(new THREE.Mesh(this.buildRoad(s0, origin), this.mats.asphalt));
    road.receiveShadow = true;
    const lines = at(new THREE.Mesh(this.buildMarkings(s0, origin), this.mats.paint));
    lines.receiveShadow = true;
    const wires = at(new THREE.LineSegments(this.buildWires(s0, origin), this.mats.wire));

    const meshes = [terrain, road, lines, wires];
    this.group.add(...meshes);
    const slot = index % this.slots;
    this.props.fill(slot, this.placeProps(index, s0));
    this.chunks.set(index, { index, slot, meshes });
  }

  /** Offset → world position at distance s (writes into out). */
  private worldAt(s: number, offset: number, out: THREE.Vector3): RoadSample {
    const c = this.road.sample(s, this.s);
    out.set(c.x + Math.cos(c.heading) * offset, c.y, c.z + Math.sin(c.heading) * offset);
    return c;
  }

  private buildRoad(s0: number, origin: RoadSample): THREE.BufferGeometry {
    const rows = ROAD.chunkLength / ROAD.step + 1;
    const cols = ROAD_COLS.length;
    const pos = new Float32Array(rows * cols * 3);
    const uv = new Float32Array(rows * cols * 2);
    const idx: number[] = [];
    const p = new THREE.Vector3();
    for (let r = 0; r < rows; r++) {
      const s = s0 + r * ROAD.step;
      for (let k = 0; k < cols; k++) {
        const o = ROAD_COLS[k];
        const c = this.worldAt(s, o, p);
        const v = r * cols + k;
        pos.set([p.x - origin.x, c.y + roadCrown(o) + 0.015 - origin.y, p.z - origin.z], v * 3);
        uv.set([(o + ROAD_EDGE) / ASPHALT_TILE, s / ASPHALT_TILE], v * 2);
        if (r < rows - 1 && k < cols - 1) idx.push(v, v + 1, v + cols, v + 1, v + cols + 1, v + cols);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /** White edge lines and a dashed centre line (3 m paint, 6 m gap). */
  private buildMarkings(s0: number, origin: RoadSample): THREE.BufferGeometry {
    const pos: number[] = [];
    const p = new THREE.Vector3();
    const strip = (o: number, width: number, from: number, to: number) => {
      const step = 1;
      for (let s = from; s < to - 1e-6; s += step) {
        const s1 = Math.min(to, s + step);
        const quad: [number, number][] = [[s, o - width / 2], [s, o + width / 2], [s1, o - width / 2], [s, o + width / 2], [s1, o + width / 2], [s1, o - width / 2]];
        for (const [ss, oo] of quad) {
          const c = this.worldAt(ss, oo, p);
          pos.push(p.x - origin.x, c.y + roadCrown(oo) + 0.025 - origin.y, p.z - origin.z);
        }
      }
    };
    const end = s0 + ROAD.chunkLength;
    strip(-3.95, 0.12, s0, end);
    strip(3.95, 0.12, s0, end);
    for (let s = Math.ceil(s0 / 9) * 9; s < end; s += 9) strip(0, 0.1, s, Math.min(end, s + 3));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const n = new Float32Array(pos.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    return geo;
  }

  /** Sagging power lines between this chunk's poles and the next. */
  private buildWires(s0: number, origin: RoadSample): THREE.BufferGeometry {
    const pts: number[] = [];
    const a = new THREE.Vector3();
    const side = this.poleSide;
    for (let s = s0; s < s0 + ROAD.chunkLength; s += 50) {
      for (const [dz, h] of [[-0.85, 7.82], [0.85, 7.82], [0, 8.76]] as const) {
        // Cross-arm runs across the road: inner/outer insulators.
        const o = side * 11.2 + dz;
        const ga = this.groundY(s, side * 11.2) + h;
        const gb = this.groundY(s + 50, side * 11.2) + h;
        const segs = 10;
        for (let i = 0; i < segs; i++) {
          for (const t of [i / segs, (i + 1) / segs]) {
            this.worldAt(s + 50 * t, o, a);
            const y = ga + (gb - ga) * t - 0.7 * 4 * t * (1 - t);
            pts.push(a.x - origin.x, y - origin.y, a.z - origin.z);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }

  private groundY(s: number, offset: number): number {
    const p = new THREE.Vector3();
    const c = this.worldAt(s, offset, p);
    return this.terrain.height(offset, p.x, p.z, c.y, biomeAt(s));
  }

  private buildTerrain(s0: number, origin: RoadSample): THREE.BufferGeometry {
    const rows = ROAD.chunkLength / ROAD.step + 1;
    const cols = LEFT.length;
    const biome = biomeAt(s0);
    const sides = [LEFT, RIGHT];
    const vertsPerSide = rows * cols;
    const total = vertsPerSide * 2;
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    const weights = new Float32Array(total * 2);
    const fieldColor = new Float32Array(total * 3);
    const idx: number[] = [];

    // Grid with one extra row before and after, for seamless normals.
    const grid = new Float32Array((rows + 2) * cols * 3);
    const roadY = new Float32Array(rows + 2);
    const p = new THREE.Vector3();
    const A = new THREE.Vector3();
    const T = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    const get = (r: number, k: number, out: THREE.Vector3) => out.fromArray(grid, ((r + 1) * cols + k) * 3);

    sides.forEach((offsets, si) => {
      for (let r = -1; r <= rows; r++) {
        const s = s0 + r * ROAD.step;
        for (let k = 0; k < cols; k++) {
          const c = this.worldAt(s, offsets[k], p);
          roadY[r + 1] = c.y;
          p.y = this.terrain.height(offsets[k], p.x, p.z, c.y, biome);
          p.toArray(grid, ((r + 1) * cols + k) * 3);
        }
      }
      const base = si * vertsPerSide;
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          const v = base + r * cols + k;
          get(r, k, p);
          // Normal from neighbours: across (A) × along (T).
          get(r, Math.min(cols - 1, k + 1), A).sub(get(r, Math.max(0, k - 1), tmp));
          get(r + 1, k, T).sub(get(r - 1, k, tmp));
          A.cross(T).normalize();
          A.toArray(nor, v * 3);
          pos.set([p.x - origin.x, p.y - origin.y, p.z - origin.z], v * 3);
          uv.set([p.x / GROUND_TILE, p.z / GROUND_TILE], v * 2);
          const m = this.terrain.mix(offsets[k], p.x, p.z, p.y - roadY[r + 1], this.mixOut);
          weights.set([m.dirt, m.field], v * 2);
          m.color.toArray(fieldColor, v * 3);
          if (r < rows - 1 && k < cols - 1) idx.push(v, v + 1, v + cols, v + 1, v + cols + 1, v + cols);
        }
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('weights', new THREE.BufferAttribute(weights, 2));
    geo.setAttribute('fieldColor', new THREE.BufferAttribute(fieldColor, 3));
    geo.setIndex(idx);
    return geo;
  }

  private placeProps(index: number, s0: number): Map<PropType, Placement[]> {
    const rng = new SeededRandom(hashSeed(this.seed, index));
    const { props: density, grass: grassDensity } = this.density();
    const out = new Map<PropType, Placement[]>();
    const L = ROAD.chunkLength;
    const c = newSample();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();

    const add = (type: PropType, s: number, o: number, yaw: number, scale: number | THREE.Vector3, sink = 0.08, color?: THREE.Color) => {
      const list = out.get(type) ?? [];
      if (list.length >= PER_CHUNK[type]) return;
      this.road.sample(s, c);
      pos.set(c.x + Math.cos(c.heading) * o, 0, c.z + Math.sin(c.heading) * o);
      pos.y = this.terrain.height(o, pos.x, pos.z, c.y, biomeAt(s)) - sink;
      q.setFromAxisAngle(up, yaw);
      const sc = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
      list.push({ matrix: new THREE.Matrix4().compose(pos.clone(), q, sc), color });
      out.set(type, list);
    };
    /** Yaw that turns a model's front (+Z) toward the road. */
    const faceRoad = (s: number, side: number) => {
      this.road.sample(s, c);
      return Math.atan2(-side * Math.cos(c.heading), -side * Math.sin(c.heading));
    };
    const n = (count: number) => Math.round(count * density);
    const leafTint = () => new THREE.Color().setHSL(rng.range(0.2, 0.28), rng.range(0.25, 0.45), rng.range(0.42, 0.55)).multiplyScalar(1.9);

    // Electricity poles every 50 m on one side of the road.
    for (let s = s0; s < s0 + L; s += 50) add('pole', s, this.poleSide * 11.2, faceRoad(s, this.poleSide), 1, 0.2);

    // Near-road buildings use 12 m slots per side so they never overlap.
    const taken: Record<number, Set<number>> = { [-1]: new Set(), [1]: new Set() };
    const nearRoadSpot = (side: 1 | -1) => {
      for (let tries = 0; tries < 6; tries++) {
        const slot = rng.int(0, 7);
        if (!taken[side].has(slot)) {
          taken[side].add(slot);
          return s0 + slot * 12.5 + rng.range(2, 10);
        }
      }
      return null;
    };
    const PAINT = [0xf4f1ea, 0xf1e2b8, 0xf3d68a, 0xb9d7f0, 0xf2c6c8, 0xc8e6cf, 0x9fc3e8, 0xe9e2d0];

    const village = this.villageNoise(s0 / 900, 3.3) > 0.05 && s0 > ROAD.runUp * 0.5;
    if (village) {
      for (let i = 0; i < n(rng.int(4, 7)); i++) {
        const side = rng.sign();
        const s = nearRoadSpot(side);
        if (s === null) continue;
        const type: PropType = rng.chance(0.55) ? 'houseFlat' : 'houseTiled';
        const tint = new THREE.Color(rng.pick(PAINT));
        add(type, s, side * rng.range(17, 30), faceRoad(s, side) + rng.range(-0.12, 0.12), rng.range(0.92, 1.08), 0.25, tint);
      }
      if (rng.chance(0.45)) {
        const side = rng.sign();
        const s = nearRoadSpot(side);
        if (s !== null) add('shrine', s, side * 13.4, faceRoad(s, side), 1, 0.15);
      }
      for (let i = 0; i < n(rng.int(2, 5)); i++) add('haystack', s0 + rng.range(0, L), rng.sign() * rng.range(24, 50), rng.range(0, 6.28), rng.range(0.8, 1.15), 0.2);
      for (let i = 0; i < n(rng.int(4, 8)); i++) add('palm', s0 + rng.range(0, L), rng.sign() * rng.range(15, 45), rng.range(0, 6.28), rng.range(0.85, 1.15), 0.1, leafTint());
      for (let i = 0; i < n(rng.int(6, 10)); i++) add('neem', s0 + rng.range(0, L), rng.sign() * rng.range(16, 75), rng.range(0, 6.28), rng.range(0.85, 1.2), 0.1, leafTint());
    } else {
      for (let i = 0; i < n(rng.int(10, 18)); i++) add('neem', s0 + rng.range(0, L), rng.sign() * rng.range(16, 160), rng.range(0, 6.28), rng.range(0.8, 1.3), 0.1, leafTint());
      // A grove: trees bunched together on one side.
      if (rng.chance(0.45)) {
        const side = rng.sign();
        const cs = s0 + rng.range(10, L - 10);
        const co = rng.range(40, 140);
        for (let i = 0; i < n(rng.int(6, 12)); i++) add('neem', cs + rng.range(-14, 14), side * (co + rng.range(-12, 12)), rng.range(0, 6.28), rng.range(0.8, 1.3), 0.1, leafTint());
      }
      // A row of tall eucalyptus marking a field boundary.
      if (rng.chance(0.55)) {
        const side = rng.sign();
        const o = side * rng.range(18, 30);
        const start = s0 + rng.range(0, 40);
        const end = Math.min(s0 + L, start + rng.range(40, 70));
        for (let s = start; s < end; s += rng.range(6, 8)) add('tall', s, o + rng.range(-0.6, 0.6), rng.range(0, 6.28), rng.range(0.85, 1.15), 0.1, leafTint());
      }
      for (let i = 0; i < n(rng.int(2, 6)); i++) add('tall', s0 + rng.range(0, L), rng.sign() * rng.range(35, 150), rng.range(0, 6.28), rng.range(0.8, 1.2), 0.1, leafTint());
      for (let i = 0; i < n(rng.int(0, 3)); i++) add('palm', s0 + rng.range(0, L), rng.sign() * rng.range(20, 90), rng.range(0, 6.28), rng.range(0.85, 1.15), 0.1, leafTint());
      if (rng.chance(0.3)) add('haystack', s0 + rng.range(0, L), rng.sign() * rng.range(25, 60), rng.range(0, 6.28), 1, 0.2);
    }
    for (let i = 0; i < n(rng.int(10, 22)); i++) {
      add('bush', s0 + rng.range(0, L), rng.sign() * rng.range(12.8, 90), rng.range(0, 6.28), rng.range(0.6, 1.4), 0.15, leafTint());
    }
    for (let i = 0; i < n(rng.int(2, 6)); i++) {
      const sc = rng.range(0.4, 1.3);
      add('rock', s0 + rng.range(0, L), rng.sign() * rng.range(12.8, 120), rng.range(0, 6.28), new THREE.Vector3(sc, sc * rng.range(0.7, 1.1), sc), 0.25);
    }

    // Roadside grass, thickest along the verge.
    const grass = Math.round(PER_CHUNK.grass * grassDensity);
    const dry = new THREE.Color(1.55, 1.25, 0.8);
    const lush = new THREE.Color(0.9, 1.05, 0.8);
    for (let i = 0; i < grass; i++) {
      const o = rng.sign() * (5.6 + Math.pow(rng.next(), 1.4) * 24);
      const tint = lush.clone().lerp(dry, Math.pow(rng.next(), 2.2));
      add('grass', s0 + rng.range(0, L), o, rng.range(0, 6.28), rng.range(0.7, 1.35), 0.02, tint);
    }
    return out;
  }
}
