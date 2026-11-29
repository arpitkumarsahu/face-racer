import * as THREE from 'three';

/**
 * Smooth sports-coupe body built by lofting cross-sections along the
 * car's length. Proportions follow the classic long-bonnet roadster
 * coupe: cabin set far back, short tail, wide rear haunches. Original
 * design, no manufacturer grille or badge. Car faces −Z; y=0 is ground.
 */

export const DIMENSIONS = {
  frontAxle: -1.3,
  rearAxle: 1.24,
  track: 0.8,
  tyreRadius: 0.335,
  archRadius: 0.405,
} as const;

/** Body profile keyframes, front (−z) to rear (+z). */
const BODY = {
  z: [-2.18, -2.1, -1.95, -1.7, -1.3, -0.9, -0.45, 0.0, 0.5, 0.9, 1.25, 1.6, 1.9, 2.08, 2.18],
  w: [0.62, 0.77, 0.84, 0.88, 0.91, 0.89, 0.87, 0.86, 0.87, 0.905, 0.935, 0.925, 0.9, 0.875, 0.84],
  top: [0.5, 0.6, 0.68, 0.76, 0.85, 0.88, 0.9, 0.915, 0.93, 0.945, 0.955, 0.955, 0.95, 0.945, 0.925],
  bottom: [0.33, 0.24, 0.2, 0.19, 0.19, 0.19, 0.19, 0.19, 0.19, 0.19, 0.2, 0.22, 0.26, 0.3, 0.33],
};

/** Greenhouse (windows + roof), sits on the body. */
const CABIN = {
  z: [-0.52, -0.3, -0.05, 0.25, 0.55, 0.85, 1.1, 1.32, 1.52],
  roof: [0.885, 1.02, 1.15, 1.235, 1.265, 1.24, 1.155, 1.05, 0.975],
  w: [0.8, 0.79, 0.77, 0.76, 0.76, 0.75, 0.72, 0.66, 0.55],
};

/** Catmull-Rom through keyframes. */
function profile(zs: number[], vs: number[], z: number): number {
  if (z <= zs[0]) return vs[0];
  if (z >= zs[zs.length - 1]) return vs[vs.length - 1];
  let i = 0;
  while (z > zs[i + 1]) i++;
  const t = (z - zs[i]) / (zs[i + 1] - zs[i]);
  const p0 = vs[Math.max(0, i - 1)], p1 = vs[i], p2 = vs[i + 1], p3 = vs[Math.min(vs.length - 1, i + 2)];
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

const spow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);

/** Underside rises into an arch over each wheel. */
function archBottom(z: number, base: number): number {
  let y = base;
  for (const zc of [DIMENSIONS.frontAxle, DIMENSIONS.rearAxle]) {
    const dz = z - zc;
    const r = DIMENSIONS.archRadius;
    if (Math.abs(dz) < r) y = Math.max(y, DIMENSIONS.tyreRadius + Math.sqrt(r * r - dz * dz) * 0.98);
  }
  return y;
}

type Ring = (a: number, z: number) => [number, number];

function loft(zFrom: number, zTo: number, sections: number, ringPts: number, ring: Ring, arc: [number, number] = [0, Math.PI * 2], caps = false): THREE.BufferGeometry {
  const closed = arc[1] - arc[0] >= Math.PI * 2 - 1e-6;
  const cols = closed ? ringPts : ringPts + 1;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= sections; i++) {
    const t = i / sections;
    // Denser sections near the ends where curvature is highest.
    const z = zFrom + (zTo - zFrom) * (0.5 - 0.5 * Math.cos(t * Math.PI));
    for (let j = 0; j < cols; j++) {
      const a = arc[0] + ((arc[1] - arc[0]) * j) / ringPts;
      const [x, y] = ring(a, z);
      pos.push(x, y, z);
    }
  }
  for (let i = 0; i < sections; i++) {
    for (let j = 0; j < (closed ? cols : cols - 1); j++) {
      const a = i * cols + j;
      const b = i * cols + ((j + 1) % cols);
      const c = (i + 1) * cols + j;
      const d = (i + 1) * cols + ((j + 1) % cols);
      idx.push(a, b, c, b, d, c);
    }
  }
  if (caps) {
    for (const [i, flip] of [[0, true], [sections, false]] as const) {
      let cx = 0, cy = 0;
      for (let j = 0; j < cols; j++) {
        cx += pos[(i * cols + j) * 3];
        cy += pos[(i * cols + j) * 3 + 1];
      }
      const center = pos.length / 3;
      pos.push(cx / cols, cy / cols, pos[i * cols * 3 + 2]);
      for (let j = 0; j < cols; j++) {
        const a = i * cols + j;
        const b = i * cols + ((j + 1) % cols);
        // Front cap faces −z, rear cap faces +z.
        if (flip) idx.push(center, b, a);
        else idx.push(center, a, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function bodyTop(z: number) {
  return profile(BODY.z, BODY.top, z);
}

export function buildBodyShell(): THREE.BufferGeometry {
  return loft(-2.18, 2.18, 96, 48, (a, z) => {
    const w = profile(BODY.z, BODY.w, z);
    const top = profile(BODY.z, BODY.top, z);
    const bottom = archBottom(z, profile(BODY.z, BODY.bottom, z));
    const mid = bottom + (top - bottom) * 0.42;
    const c = Math.cos(a), s = Math.sin(a);
    const upper = s >= 0;
    // Flat, crisp shoulders above the waist; rounder rocker below.
    let x = w * spow(c, upper ? 0.3 : 0.36);
    const y = mid + (upper ? top - mid : mid - bottom) * spow(s, upper ? 0.27 : 0.4);
    if (upper) x *= 1 - 0.06 * s * s; // slight tumblehome
    return [x, y];
  }, undefined, true);
}

function cabinRing(lift = 0): Ring {
  return (a, z) => {
    const w = profile(CABIN.z, CABIN.w, z);
    const roof = profile(CABIN.z, CABIN.roof, z) + lift;
    const base = bodyTop(z) - 0.04;
    const c = Math.cos(a), s = Math.sin(a);
    const y = base + (roof - base) * Math.max(0, spow(s, 0.3)) - (s < 0 ? 0.08 * -s : 0);
    const rel = Math.max(0, Math.min(1, (y - base) / Math.max(0.01, roof - base)));
    const x = (w + lift) * spow(c, 0.25) * (1 - 0.2 * rel * rel);
    return [x, y];
  };
}

export function buildGreenhouse(): THREE.BufferGeometry {
  return loft(-0.52, 1.52, 60, 36, cabinRing());
}

/** Painted roof panel over the glass, leaving windscreen, side and rear windows clear. */
export function buildRoof(): THREE.BufferGeometry {
  return loft(-0.02, 1.16, 40, 24, cabinRing(0.006), [Math.PI * 0.2, Math.PI * 0.8]);
}

/** Tyre: lathe of a rounded cross-section around the X axis. */
export function buildTyre(width: number, r: number = DIMENSIONS.tyreRadius, inner = 0.245): THREE.BufferGeometry {
  const h = width / 2;
  const mid = inner + (r - inner) * 0.6;
  const pts = [
    [inner, -h], [mid, -h - 0.004], [r - 0.01, -h + 0.015], [r, -h + 0.05], [r, h - 0.05], [r - 0.01, h - 0.015], [mid, h + 0.004], [inner, h],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 40);
  g.rotateZ(Math.PI / 2);
  return g;
}

/** Five double-spoke alloy, face toward +X. */
export function buildRim(width: number): THREE.BufferGeometry[] {
  const face = width / 2 - 0.02;
  const parts: THREE.BufferGeometry[] = [];
  const barrel = new THREE.CylinderGeometry(0.236, 0.236, width - 0.02, 28, 1, true);
  barrel.rotateZ(Math.PI / 2);
  parts.push(barrel);
  const lip = new THREE.TorusGeometry(0.232, 0.012, 6, 36);
  lip.rotateY(Math.PI / 2);
  lip.translate(face, 0, 0);
  parts.push(lip);
  for (let i = 0; i < 10; i++) {
    const a = (Math.floor(i / 2) / 5) * Math.PI * 2 + (i % 2 ? 0.13 : -0.13);
    const spoke = new THREE.BoxGeometry(0.03, 0.17, 0.028);
    spoke.translate(0, 0.145, 0);
    spoke.rotateX(a);
    spoke.translate(face - 0.025, 0, 0);
    parts.push(spoke);
  }
  const hub = new THREE.CylinderGeometry(0.06, 0.07, 0.05, 16);
  hub.rotateZ(Math.PI / 2);
  hub.translate(face - 0.03, 0, 0);
  parts.push(hub);
  return parts;
}

export interface CarMaterials {
  paint: THREE.MeshPhysicalMaterial;
  glass: THREE.MeshPhysicalMaterial;
  gloss: THREE.MeshPhysicalMaterial;
  matte: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  disc: THREE.MeshStandardMaterial;
  caliper: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  interior: THREE.MeshStandardMaterial;
  plate: THREE.MeshStandardMaterial;
  shadow: THREE.MeshBasicMaterial;
}

export function createCarMaterials(bodyColor: number): CarMaterials {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: bodyColor, metalness: 0.6, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0d1218, metalness: 0, roughness: 0.09, transparent: true, opacity: 0.62, envMapIntensity: 1.3, depthWrite: false }),
    gloss: new THREE.MeshPhysicalMaterial({ color: 0x080809, roughness: 0.22, clearcoat: 0.6 }),
    matte: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.75 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe6e6e6, metalness: 1, roughness: 0.12 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xc6cad0, metalness: 1, roughness: 0.26 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 0.85, roughness: 0.42 }),
    caliper: new THREE.MeshStandardMaterial({ color: 0xb3201c, roughness: 0.45 }),
    headlight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe4ecff, emissiveIntensity: 3.2, roughness: 0.2 }),
    taillight: new THREE.MeshStandardMaterial({ color: 0x330404, emissive: 0xff1a0a, emissiveIntensity: 2.2, roughness: 0.25 }),
    interior: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.8 }),
    plate: new THREE.MeshStandardMaterial({ color: 0xf2f0e8, roughness: 0.5 }),
    shadow: new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false, opacity: 0.8 }),
  };
}

/** Soft dark blob under the car so it always looks grounded. */
function contactShadow(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  // Ellipse filling the canvas: radius 31 px across, stretched 2x along.
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(0,0,0,0.7)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.4)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.setTransform(1, 0, 0, 2, 0, 0);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}
