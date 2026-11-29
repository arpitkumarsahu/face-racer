import * as THREE from 'three';
import { SeededRandom } from '../utils/SeededRandom';
import { box, merge, piece, projectUV } from './GeoUtil';

/**
 * Village buildings and roadside objects. Each model is split by
 * material so one InstancedMesh per part draws every copy at once.
 * Front doors face +Z (placement turns +Z toward the road).
 */

export type MaterialKey = 'plaster' | 'tiles' | 'concrete' | 'trim' | 'rock' | 'straw';
export type PartList = Partial<Record<MaterialKey, THREE.BufferGeometry>>;

const WOOD = new THREE.Color().setRGB(0.22, 0.12, 0.06);
const GRILL = new THREE.Color().setRGB(0.05, 0.16, 0.14);
const GLASS = new THREE.Color().setRGB(0.02, 0.025, 0.03);
const STEEL = new THREE.Color().setRGB(0.18, 0.19, 0.2);
const CERAMIC = new THREE.Color().setRGB(0.75, 0.74, 0.7);
const SAFFRON = new THREE.Color().setRGB(0.95, 0.35, 0.03);

function window_(x: number, y: number, z: number, faceZ: boolean, parts: THREE.BufferGeometry[]) {
  // Painted frame with dark glass and three vertical grill bars.
  const [w, h] = [1.0, 1.15];
  if (faceZ) {
    parts.push(box(w + 0.14, h + 0.14, 0.06, x, y, z, GRILL), box(w, h, 0.07, x, y, z + 0.005, GLASS));
    for (const dx of [-0.25, 0, 0.25]) parts.push(box(0.04, h, 0.09, x + dx, y, z + 0.01, GRILL));
  } else {
    parts.push(box(0.06, h + 0.14, w + 0.14, x, y, z, GRILL), box(0.07, h, w, x + Math.sign(x) * 0.005, y, z, GLASS));
    for (const dz of [-0.25, 0, 0.25]) parts.push(box(0.09, h, 0.04, x + Math.sign(x) * 0.01, y, z + dz, GRILL));
  }
}

/** Flat-roofed plastered house with a parapet and window shades. */
export function buildFlatHouse(seed: number): PartList {
  const rng = new SeededRandom(seed);
  const W = rng.range(5.8, 7.2);
  const D = rng.range(4.8, 5.8);
  const H = rng.range(3.1, 3.5);
  const plaster = [box(W, H, D, 0, H / 2, 0)];
  const t = 0.16;
  plaster.push(
    box(W + 0.1, 0.55, t, 0, H + 0.45, D / 2 + 0.02),
    box(W + 0.1, 0.55, t, 0, H + 0.45, -D / 2 - 0.02),
    box(t, 0.55, D + 0.1, W / 2 + 0.02, H + 0.45, 0),
    box(t, 0.55, D + 0.1, -W / 2 - 0.02, H + 0.45, 0),
  );
  const concrete = [
    box(W + 0.22, 0.18, D + 0.22, 0, H + 0.09, 0),
    box(W + 0.4, 0.4, D + 0.4, 0, 0.2, 0),
    box(1.6, 0.08, 0.6, 0.4, 2.45, D / 2 + 0.3), // door shade
    box(1.4, 0.08, 0.5, -W / 2 + 1.3, 2.35, D / 2 + 0.25),
    box(1.3, 0.2, 0.9, 0.4, 0.1, D / 2 + 0.6), // step
  ];
  const trim: THREE.BufferGeometry[] = [box(1.0, 2.15, 0.08, 0.4, 1.08 + 0.2, D / 2 + 0.03, WOOD)];
  window_(-W / 2 + 1.3, 1.65, D / 2 + 0.03, true, trim);
  window_(W / 2 - 1.1, 1.65, D / 2 + 0.03, true, trim);
  window_(W / 2 + 0.03, 1.65, rng.range(-1, 1), false, trim);
  window_(-W / 2 - 0.03, 1.65, rng.range(-1, 1), false, trim);
  return {
    plaster: projectUV(merge(plaster), 2.4),
    concrete: projectUV(merge(concrete), 2),
    trim: merge(trim),
  };
}

/** Traditional house with a clay-tile gable roof and a front verandah. */
export function buildTiledHouse(seed: number): PartList {
  const rng = new SeededRandom(seed);
  const W = rng.range(5.2, 6.4);
  const D = rng.range(4.2, 5.0);
  const H = 2.7;
  const rise = 1.5;
  const plaster: THREE.BufferGeometry[] = [box(W, H, D, 0, H / 2, 0)];
  // Gable ends (triangles) at both sides.
  const tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, rise)]);
  for (const x of [-W / 2, W / 2 - 0.2]) {
    const g = piece(new THREE.ExtrudeGeometry(tri, { depth: 0.2, bevelEnabled: false }));
    g.rotateY(Math.PI / 2);
    g.translate(x, H, 0);
    plaster.push(g);
  }
  const tiles: THREE.BufferGeometry[] = [];
  const half = D / 2 + 0.55;
  const slope = Math.hypot(half, rise + 0.3);
  const ang = Math.atan2(rise + 0.3, half);
  for (const s of [-1, 1]) {
    const g = box(W + 0.9, 0.1, slope, 0, 0, 0);
    g.rotateX(s * ang);
    g.translate(0, H + rise / 2 - 0.12, (s * half) / 2);
    tiles.push(g);
  }
  // Verandah roof sloping out over the front door.
  const vDepth = 1.8;
  const vr = box(W * 0.8, 0.08, vDepth + 0.2, 0, 0, 0);
  vr.rotateX(0.32);
  vr.translate(0, H - 0.25, D / 2 + vDepth / 2);
  tiles.push(vr);
  const trim: THREE.BufferGeometry[] = [box(0.95, 2.05, 0.08, -0.3, 1.25, D / 2 + 0.03, WOOD)];
  for (const x of [-W * 0.38, 0, W * 0.38]) trim.push(box(0.14, 1.8, 0.14, x, 1.25, D / 2 + vDepth - 0.1, WOOD));
  trim.push(box(W * 0.8, 0.1, 0.14, 0, 2.12, D / 2 + vDepth - 0.1, WOOD));
  window_(W / 2 - 1.1, 1.55, D / 2 + 0.03, true, trim);
  window_(W / 2 + 0.03, 1.55, 0, false, trim);
  const concrete = [box(W + 0.4, 0.35, D + vDepth + 0.3, 0, 0.17, vDepth / 2), box(1.1, 0.18, 0.5, -0.3, 0.09, D / 2 + vDepth + 0.35)];
  return {
    plaster: projectUV(merge(plaster), 2.4),
    tiles: projectUV(merge(tiles), 1.6),
    concrete: projectUV(merge(concrete), 2),
    trim: merge(trim),
  };
}

/** Small whitewashed roadside shrine with a saffron flag. */
export function buildShrine(): PartList {
  const profile = [
    [0, 0], [0.95, 0], [0.95, 0.35], [0.7, 0.4], [0.7, 1.55], [0.85, 1.6], [0.8, 1.75], [0.6, 2.1], [0.35, 2.6], [0.12, 2.95], [0.05, 3.1], [0, 3.15],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const body = piece(new THREE.LatheGeometry(profile, 8));
  body.rotateY(Math.PI / 8);
  const trim = [
    box(0.55, 0.85, 0.05, 0, 0.9, 0.72, GLASS),
    piece(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 5), STEEL).translate(0, 3.8, 0),
    box(0.55, 0.35, 0.02, 0.29, 4.4, 0, SAFFRON),
  ];
  return { plaster: projectUV(merge([body]), 1.5), trim: merge(trim) };
}

/** Concrete electricity pole; the cross-arm runs across the road (local Z). */
export function buildPole(): PartList {
  const shaft = piece(new THREE.CylinderGeometry(0.09, 0.15, 8.6, 4));
  shaft.rotateY(Math.PI / 4);
  shaft.translate(0, 4.3, 0);
  const trim = [box(0.1, 0.1, 1.9, 0, 7.6, 0, STEEL)];
  for (const z of [-0.85, 0.85]) trim.push(piece(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 6), CERAMIC).translate(0, 7.74, z));
  trim.push(piece(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 6), CERAMIC).translate(0, 8.68, 0));
  return { concrete: projectUV(merge([shaft]), 1.2), trim: merge(trim) };
}

/** Weathered boulder: displaced icosahedron. */
export function buildRock(seed: number): PartList {
  const rng = new SeededRandom(seed);
  const g = piece(new THREE.IcosahedronGeometry(1, 2));
  const pos = g.getAttribute('position');
  const cache = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let k = cache.get(key);
    if (k === undefined) {
      k = rng.range(0.78, 1.18);
      cache.set(key, k);
    }
    pos.setXYZ(i, pos.getX(i) * k * 1.2, pos.getY(i) * k * 0.65, pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  return { rock: projectUV(merge([g]), 2.5) };
}

/** Domed haystack. */
export function buildHaystack(): PartList {
  const profile = [[0, 0], [1.3, 0], [1.48, 0.55], [1.42, 1.3], [1.12, 2.0], [0.62, 2.55], [0.15, 2.85], [0, 2.9]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = piece(new THREE.LatheGeometry(profile, 16));
  return { straw: projectUV(merge([g]), 0.8) };
}
