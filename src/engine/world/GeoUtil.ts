import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Geometry helpers for building props from simple pieces.
 * Every piece is normalised to non-indexed with position, normal,
 * uv and color, so any set of pieces can be merged.
 */

export function piece(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation = 0xffffff): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  if (!g.getAttribute('color')) setColor(g, color);
  for (const name of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
  }
  return g;
}

export function setColor(g: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts.map((p) => piece(p)), false);
  if (!merged) throw new Error('mergeGeometries failed');
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Planar UVs in metres, picked per face from its dominant normal axis.
 * Lets brick/plaster/tile textures keep real-world scale on any box.
 */
export function projectUV(g: THREE.BufferGeometry, metresPerTile: number) {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) [u, v] = [x, z];
    else if (ax >= az) [u, v] = [z, y];
    else [u, v] = [x, y];
    uv[i * 2] = u / metresPerTile;
    uv[i * 2 + 1] = v / metresPerTile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** A box placed with its centre at (x, y, z). */
export function box(w: number, h: number, d: number, x = 0, y = 0, z = 0, color: THREE.ColorRepresentation = 0xffffff) {
  const g = piece(new THREE.BoxGeometry(w, h, d), color);
  g.translate(x, y, z);
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Tapered cylinder from a to b, with bark-friendly UVs (metres). */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, radial = 8, color: THREE.ColorRepresentation = 0xffffff) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const g = piece(new THREE.CylinderGeometry(r1, r0, len, radial, 2, true), color);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ((Math.PI * 2 * (r0 + r1)) / 2) / 1.2, uv.getY(i) * len / 1.6);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
