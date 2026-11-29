import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * What every vehicle model hands to the generic Car: a body that rolls
 * and pitches, where its wheels go and how they look, where the driver
 * sits, and the tail-lamp material that glows when braking.
 */
export interface VehicleModel {
  body: THREE.Group;
  wheels: { x: number; z: number; front: boolean; width: number }[];
  wheel: WheelStyle;
  driverSeat: THREE.Vector3;
  taillight: THREE.MeshStandardMaterial;
  /** Contact-shadow footprint (width, length) in metres. */
  shadow: [number, number];
  dispose: () => void;
}

export interface WheelStyle {
  kind: 'split5' | 'aero';
  radius: number;
  /** Tyre inner (rim) radius. */
  inner: number;
  caliper: number;
}

/** Small helper for placing meshes on a model; tracks what to dispose. */
export class Kit {
  readonly group = new THREE.Group();
  private readonly owned: { dispose: () => void }[] = [];

  own<T extends { dispose: () => void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = false, parent: THREE.Object3D = this.group) {
    this.own(geo);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    parent.add(m);
    return m;
  }

  box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, shadow = false) {
    const m = this.mesh(new THREE.BoxGeometry(w, h, d), mat, shadow);
    m.position.set(x, y, z);
    return m;
  }

  /** Box with rounded edges. */
  rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, x: number, y: number, z: number, shadow = false) {
    const m = this.mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat, shadow);
    m.position.set(x, y, z);
    return m;
  }

  /** Capsule lying along X (then yawed). */
  capsule(r: number, len: number, mat: THREE.Material, x: number, y: number, z: number, yaw: number, sy = 1) {
    const g = new THREE.CapsuleGeometry(r, len, 4, 10);
    g.rotateZ(Math.PI / 2);
    g.scale(1, sy, 1);
    const m = this.mesh(g, mat);
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    return m;
  }

  /** Rectangular bar from a to b (pillars, trim). */
  beam(a: THREE.Vector3, b: THREE.Vector3, w: number, d: number, mat: THREE.Material) {
    const dir = b.clone().sub(a);
    const m = this.mesh(new THREE.BoxGeometry(w, dir.length(), d), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  }

  dispose() {
    this.owned.forEach((o) => o.dispose());
  }
}
