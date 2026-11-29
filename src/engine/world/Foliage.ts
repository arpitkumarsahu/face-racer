import * as THREE from 'three';
import { SeededRandom } from '../utils/SeededRandom';
import { limb, merge, piece } from './GeoUtil';

/**
 * Procedural trees, palms, bushes and grass. Trunks use the bark
 * texture; canopies are clusters of alpha-tested leaf cards whose
 * normals point out of the canopy, so they light like a soft volume.
 */

export interface TreeModel {
  wood: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const BARK = new THREE.Color(0.95, 0.9, 0.85);
const PALM_BARK = new THREE.Color(1.15, 1.1, 1.02);

function randomInSphere(rng: SeededRandom, out = new THREE.Vector3()) {
  do out.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1));
  while (out.lengthSq() > 1);
  return out;
}

/** `count` leaf cards scattered in an ellipsoid around `center`. */
function leafCluster(
  rng: SeededRandom,
  center: THREE.Vector3,
  radius: THREE.Vector3,
  count: number,
  size: number,
  canopyCenter: THREE.Vector3,
  tint: THREE.Color,
): THREE.BufferGeometry {
  const pos = new Float32Array(count * 6 * 3);
  const nor = new Float32Array(count * 6 * 3);
  const uv = new Float32Array(count * 6 * 2);
  const col = new Float32Array(count * 6 * 3);
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const corners = [v3(-0.5, -0.5, 0), v3(0.5, -0.5, 0), v3(0.5, 0.5, 0), v3(-0.5, 0.5, 0)];
  const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const order = [0, 1, 2, 0, 2, 3];
  const tmp = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    randomInSphere(rng, p).multiply(radius).add(center);
    e.set(rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2));
    q.setFromEuler(e);
    const s = size * rng.range(0.75, 1.2);
    // Normals point away from the canopy centre, tilted up a little.
    n.copy(p).sub(canopyCenter).normalize().multiplyScalar(0.8).add(tmp.set(0, 0.45, 0)).normalize();
    c.copy(tint).multiplyScalar(rng.range(0.82, 1.12));
    for (let k = 0; k < 6; k++) {
      const v = (i * 6 + k);
      tmp.copy(corners[order[k]]).multiplyScalar(s).applyQuaternion(q).add(p);
      tmp.toArray(pos, v * 3);
      n.toArray(nor, v * 3);
      uv[v * 2] = uvs[order[k]][0];
      uv[v * 2 + 1] = uvs[order[k]][1];
      c.toArray(col, v * 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Broad, rounded neem / mango tree, ~7 m tall. */
export function buildNeem(seed: number): TreeModel {
  const rng = new SeededRandom(seed);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const top = v3(rng.range(-0.2, 0.2), 2.7, rng.range(-0.2, 0.2));
  wood.push(limb(v3(0, -0.3, 0), top, 0.34, 0.22, 9, BARK));
  const canopyCenter = v3(0, 4.6, 0);
  const tint = new THREE.Color(0.86, 0.95, 0.78);
  const branches = 6;
  for (let i = 0; i < branches; i++) {
    const az = (i / branches) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const el = rng.range(0.55, 1.0);
    const len = rng.range(2.1, 2.9);
    const start = top.clone().add(v3(0, rng.range(-0.5, 0.1), 0));
    const end = start.clone().add(v3(Math.cos(az) * Math.sin(el), Math.cos(el), Math.sin(az) * Math.sin(el)).multiplyScalar(len));
    wood.push(limb(start, end, 0.14, 0.05, 6, BARK));
    leaves.push(leafCluster(rng, end.clone().add(v3(0, 0.35, 0)), v3(1.7, 1.25, 1.7), 34, 1.55, canopyCenter, tint));
  }
  leaves.push(leafCluster(rng, v3(0, 5.3, 0), v3(2.1, 1.3, 2.1), 44, 1.7, canopyCenter, tint));
  return { wood: merge(wood), leaves: merge(leaves) };
}

/** Tall, pale-barked eucalyptus that lines field edges, ~10 m. */
export function buildTall(seed: number): TreeModel {
  const rng = new SeededRandom(seed);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const lean = v3(rng.range(-0.4, 0.4), 0, rng.range(-0.4, 0.4));
  const top = v3(0, 9.4, 0).add(lean);
  const pale = new THREE.Color(1.35, 1.28, 1.15);
  wood.push(limb(v3(0, -0.3, 0), top, 0.24, 0.08, 8, pale));
  const canopyCenter = v3(lean.x * 0.8, 7.2, lean.z * 0.8);
  const tint = new THREE.Color(0.78, 0.92, 0.82);
  for (let i = 0; i < 5; i++) {
    const t = 0.5 + i * 0.11;
    const start = top.clone().multiplyScalar(t);
    const az = rng.range(0, Math.PI * 2);
    const end = start.clone().add(v3(Math.cos(az) * 1.3, 1.4, Math.sin(az) * 1.3));
    wood.push(limb(start, end, 0.07, 0.03, 5, pale));
    leaves.push(leafCluster(rng, end, v3(1.15, 1.0, 1.15), 22, 1.15, canopyCenter, tint));
  }
  leaves.push(leafCluster(rng, top.clone().add(v3(0, 0.3, 0)), v3(1.1, 1.0, 1.1), 20, 1.1, canopyCenter, tint));
  return { wood: merge(wood), leaves: merge(leaves) };
}

/** Coconut palm with a gently curved trunk, ~8.5 m. */
export function buildPalm(seed: number): TreeModel {
  const rng = new SeededRandom(seed);
  const bend = rng.range(0.6, 1.3);
  const curve = new THREE.CatmullRomCurve3([v3(0, -0.3, 0), v3(bend * 0.25, 2.8, 0), v3(bend * 0.7, 5.6, 0.1), v3(bend, 8.3, 0.15)]);
  const tube = piece(new THREE.TubeGeometry(curve, 14, 0.17, 7, false), PALM_BARK);
  const uv = tube.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 0.9);
  const crown = curve.getPoint(1);
  const wood: THREE.BufferGeometry[] = [tube];
  for (let i = 0; i < 5; i++) {
    const nut = piece(new THREE.SphereGeometry(0.15, 8, 6), i % 2 ? 0x6f7a2c : 0x7b5a2a);
    nut.translate(crown.x + Math.cos(i * 1.3) * 0.22, crown.y - 0.25, crown.z + Math.sin(i * 1.3) * 0.22);
    wood.push(nut);
  }

  const fronds: THREE.BufferGeometry[] = [];
  const count = 13;
  for (let i = 0; i < count; i++) {
    const az = (i / count) * Math.PI * 2 + rng.range(-0.15, 0.15);
    const pitch = rng.range(0.15, 0.7);
    const len = rng.range(3.2, 4.0);
    fronds.push(frond(crown, az, pitch, len, rng.range(0.9, 1.25), new THREE.Color(0.9, 1, 0.8).multiplyScalar(rng.range(0.85, 1.1))));
  }
  return { wood: merge(wood), leaves: merge(fronds) };
}

function frond(base: THREE.Vector3, az: number, pitch: number, len: number, droop: number, tint: THREE.Color) {
  const segs = 10;
  const dir = v3(Math.cos(az), 0, Math.sin(az));
  const side = v3(-dir.z, 0, dir.x);
  const width = 1.25;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = base.clone()
      .addScaledVector(dir, len * t * Math.cos(pitch))
      .add(v3(0, len * t * Math.sin(pitch) - droop * len * t * t * 0.55, 0));
    pts.push(p);
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const up = v3(0, 1, 0);
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    // Leaflets fold slightly down from the rib (V shape).
    const quad = [
      [pts[i], -1, t0], [pts[i], 1, t0], [pts[i + 1], 1, t1],
      [pts[i], -1, t0], [pts[i + 1], 1, t1], [pts[i + 1], -1, t1],
    ] as const;
    for (const [p, s, t] of quad) {
      const w = (width / 2) * (1 - t * 0.55);
      const q = p.clone().addScaledVector(side, s * w).add(v3(0, -Math.abs(s) * w * 0.25, 0));
      pos.push(q.x, q.y, q.z);
      nor.push(up.x, up.y, up.z);
      uv.push((s + 1) / 2, 1 - t);
      col.push(tint.r, tint.g, tint.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Low roadside shrub. */
export function buildBush(seed: number): THREE.BufferGeometry {
  const rng = new SeededRandom(seed);
  const c = v3(0, 0.45, 0);
  const tint = new THREE.Color(0.8, 0.9, 0.7);
  return merge([
    leafCluster(rng, v3(0, 0.65, 0), v3(0.95, 0.6, 0.95), 26, 0.95, c, tint),
    leafCluster(rng, v3(0.6, 0.45, 0.3), v3(0.6, 0.45, 0.6), 14, 0.8, c, tint),
  ]);
}

/** A clump of grass blades, root dark, tips sunlit. */
export function buildGrassClump(seed: number): THREE.BufferGeometry {
  const rng = new SeededRandom(seed);
  const blades = 9;
  const segs = 2;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const root = new THREE.Color().setRGB(0.06, 0.09, 0.025);
  const tip = new THREE.Color().setRGB(0.2, 0.3, 0.06);
  const c = new THREE.Color();
  for (let b = 0; b < blades; b++) {
    const bx = rng.range(-0.28, 0.28);
    const bz = rng.range(-0.28, 0.28);
    const h = rng.range(0.18, 0.46);
    const az = rng.range(0, Math.PI * 2);
    const lean = rng.range(0.05, 0.25);
    const face = rng.range(0, Math.PI * 2);
    const wx = Math.cos(face) * 0.026;
    const wz = Math.sin(face) * 0.026;
    const at = (t: number, s: number): [number, number, number] => {
      const w = s * (1 - t);
      return [bx + Math.cos(az) * lean * t * t * h + wx * w, h * t, bz + Math.sin(az) * lean * t * t * h + wz * w];
    };
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const tri = [at(t0, -1), at(t0, 1), at(t1, 1), at(t0, -1), at(t1, 1), at(t1, -1)];
      const ts = [t0, t0, t1, t0, t1, t1];
      tri.forEach((p, k) => {
        pos.push(...p);
        nor.push(Math.cos(face) * 0.3, 0.9, Math.sin(face) * 0.3);
        c.copy(root).lerp(tip, Math.pow(ts[k], 0.8));
        col.push(c.r, c.g, c.b);
      });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
