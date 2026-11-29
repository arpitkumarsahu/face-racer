import * as THREE from 'three';
import { buildRim, buildTyre } from '../CarBody';
import type { WheelStyle } from './Kit';

export interface WheelMaterials {
  rubber: THREE.Material;
  rim: THREE.Material;
  rimDark: THREE.Material;
  disc: THREE.Material;
  caliper: THREE.Material;
}

export function createWheelMaterials(style: WheelStyle): WheelMaterials {
  return {
    rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: 0xc6cad0, metalness: 1, roughness: 0.26 }),
    rimDark: new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.7, roughness: 0.35 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 0.85, roughness: 0.42 }),
    caliper: new THREE.MeshStandardMaterial({ color: style.caliper, roughness: 0.45 }),
  };
}

/**
 * One wheel, face toward +X. Returns the group that steers/flips
 * (`side`) and the group that spins (`spin`); the caliper stays put.
 */
export function buildWheel(style: WheelStyle, width: number, m: WheelMaterials, owned: { dispose: () => void }[]) {
  const side = new THREE.Group();
  const spin = new THREE.Group();
  side.add(spin);
  const add = (g: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, shadow = true) => {
    owned.push(g);
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = shadow;
    parent.add(mesh);
    return mesh;
  };

  add(buildTyre(width, style.radius, style.inner), m.rubber, spin);
  if (style.kind === 'split5') {
    for (const g of buildRim(width)) add(g, m.rim, spin);
  } else {
    for (const [g, mat] of aeroRim(width, style.inner)) add(g, mat === 'dark' ? m.rimDark : m.rim, spin);
  }
  const disc = add(new THREE.CylinderGeometry(style.inner * 0.7, style.inner * 0.7, 0.028, 28), m.disc, spin, false);
  disc.rotation.z = Math.PI / 2;
  disc.position.x = -0.03;
  const caliper = add(new THREE.BoxGeometry(0.06, style.inner * 0.55, 0.09), m.caliper, side, false);
  caliper.position.set(-0.01, style.inner * 0.32, style.inner * 0.45);
  return { side, spin };
}

/** Aero alloy: dark flat face with five broad machined blades. */
function aeroRim(width: number, r: number): [THREE.BufferGeometry, 'dark' | 'bright'][] {
  const face = width / 2 - 0.02;
  const parts: [THREE.BufferGeometry, 'dark' | 'bright'][] = [];
  const barrel = new THREE.CylinderGeometry(r + 0.002, r + 0.002, width - 0.02, 32, 1, true);
  barrel.rotateZ(Math.PI / 2);
  parts.push([barrel, 'dark']);
  const disc = new THREE.CylinderGeometry(r - 0.005, r - 0.02, 0.03, 40);
  disc.rotateZ(Math.PI / 2);
  disc.translate(face - 0.02, 0, 0);
  parts.push([disc, 'dark']);
  for (let i = 0; i < 5; i++) {
    const shape = new THREE.Shape();
    // A tapering blade from hub to rim, slightly swept.
    shape.moveTo(-0.025, 0.06);
    shape.lineTo(0.025, 0.06);
    shape.lineTo(0.075, r - 0.025);
    shape.lineTo(-0.035, r - 0.025);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.rotateX((i / 5) * Math.PI * 2);
    g.translate(face, 0, 0);
    parts.push([g, 'bright']);
  }
  const lip = new THREE.TorusGeometry(r - 0.006, 0.01, 6, 40);
  lip.rotateY(Math.PI / 2);
  lip.translate(face + 0.003, 0, 0);
  parts.push([lip, 'bright']);
  const cap = new THREE.CylinderGeometry(0.055, 0.06, 0.03, 20);
  cap.rotateZ(Math.PI / 2);
  cap.translate(face + 0.005, 0, 0);
  parts.push([cap, 'bright']);
  return parts;
}
