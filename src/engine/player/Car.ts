import * as THREE from 'three';
import type { CarSpec } from '../../config';
import type { CarState } from './CarPhysics';
import { Driver } from './Driver';
import { lerp } from '../utils/math';
import {
  DIMENSIONS, bodyTop, buildBodyShell, buildGreenhouse, buildRim, buildRoof, buildTyre, createCarMaterials, type CarMaterials,
} from './CarBody';

/**
 * Sports coupe: lofted body with clear-coat metallic paint, tinted
 * glass, LED lights, five double-spoke alloys and brake calipers.
 * Right-hand drive, as in India. Faces −Z.
 */
export class Car {
  readonly root = new THREE.Group();
  readonly driver = new Driver();
  private readonly body = new THREE.Group();
  private readonly spinners: THREE.Object3D[] = [];
  private readonly steerPivots: THREE.Object3D[] = [];
  private readonly m: CarMaterials;
  private roll = 0;
  private pitch = 0;

  constructor(spec: CarSpec) {
    const m = (this.m = createCarMaterials(spec.bodyColor));
    m.rubber.side = THREE.DoubleSide;

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true, parent: THREE.Object3D = this.body) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = shadow;
      parent.add(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, shadow = false) => {
      const mesh = add(new THREE.BoxGeometry(w, h, d), mat, shadow);
      mesh.position.set(x, y, z);
      return mesh;
    };
    const capsule = (r: number, len: number, mat: THREE.Material, x: number, y: number, z: number, yaw: number, sy = 1) => {
      const g = new THREE.CapsuleGeometry(r, len, 4, 10);
      g.rotateZ(Math.PI / 2);
      g.scale(1, sy, 1);
      const mesh = add(g, mat, false);
      mesh.position.set(x, y, z);
      mesh.rotation.y = yaw;
      return mesh;
    };

    // Body, glass, roof
    add(buildBodyShell(), m.paint);
    const glass = add(buildGreenhouse(), m.glass, false);
    glass.renderOrder = 2;
    add(buildRoof(), m.paint);
    // Underbody so you can't see through the car from low angles.
    const floor = box(1.6, 0.02, 4.0, m.matte, 0, 0.2, 0);
    floor.receiveShadow = false;
    // Wheel-well liners fill the arches above the tyres.
    for (const z of [DIMENSIONS.frontAxle, DIMENSIONS.rearAxle]) box(1.36, 0.36, 0.86, m.matte, 0, 0.56, z);

    // Front: wide lower intake, side intakes, plate
    box(1.15, 0.16, 0.08, m.gloss, 0, 0.35, -2.11);
    for (const s of [-1, 1]) {
      const intake = box(0.28, 0.12, 0.06, m.gloss, s * 0.62, 0.34, -2.04);
      intake.rotation.y = s * 0.45;
    }
    box(0.52, 0.11, 0.02, m.plate, 0, 0.47, -2.17);

    // Headlights: swept LED units in dark housings at the corners.
    for (const s of [-1, 1]) {
      capsule(0.075, 0.4, m.gloss, s * 0.58, 0.64, -1.93, s * 0.5, 0.55);
      capsule(0.03, 0.36, m.headlight, s * 0.59, 0.648, -1.955, s * 0.5, 0.5);
      capsule(0.01, 0.3, m.headlight, s * 0.6, 0.615, -1.965, s * 0.5, 1); // LED daytime strip
    }
    // Rear: cut-off tail with slim wraparound lamps, light bar, ducktail lip,
    // black lower diffuser, twin exhausts and plate.
    for (const s of [-1, 1]) {
      box(0.5, 0.075, 0.03, m.gloss, s * 0.55, 0.835, 2.182);
      box(0.46, 0.04, 0.035, m.taillight, s * 0.55, 0.84, 2.186);
      const wrap = box(0.03, 0.04, 0.28, m.taillight, s * 0.83, 0.84, 2.04);
      wrap.rotation.y = s * 0.12;
    }
    box(0.62, 0.014, 0.03, m.taillight, 0, 0.845, 2.186);
    box(1.62, 0.035, 0.12, m.paint, 0, 0.94, 2.13, true); // ducktail lip
    box(1.5, 0.17, 0.05, m.gloss, 0, 0.32, 2.17);
    for (let i = -2; i <= 2; i++) box(0.012, 0.15, 0.12, m.matte, i * 0.16, 0.3, 2.14);
    for (const s of [-1, 1]) {
      const pipe = add(new THREE.CylinderGeometry(0.048, 0.048, 0.16, 18, 1, true), m.chrome, false);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(s * 0.5, 0.31, 2.16);
    }
    box(0.52, 0.11, 0.02, m.plate, 0, 0.58, 2.19);

    // Mirrors and side gills
    for (const s of [-1, 1]) {
      const mirror = capsule(0.055, 0.1, m.paint, s * 0.93, 0.98, -0.32, 0, 0.8);
      mirror.castShadow = true;
      box(0.012, 0.05, 0.26, m.chrome, s * 0.915, 0.66, -0.95);
    }

    // Cabin interior: dashboard, seats, driver on the right.
    box(1.4, 0.12, 0.3, m.interior, 0, bodyTop(-0.25) - 0.075, -0.25);
    for (const x of [-0.36, 0.36]) {
      const seat = box(0.48, 0.62, 0.12, m.interior, x, 0.78, 0.82);
      seat.rotation.x = -0.25;
    }
    this.driver.root.position.set(0.36, 0, 0.55);
    this.body.add(this.driver.root);

    // Wheels
    for (const [x, z, front] of [
      [-DIMENSIONS.track, DIMENSIONS.frontAxle, true],
      [DIMENSIONS.track, DIMENSIONS.frontAxle, true],
      [-DIMENSIONS.track, DIMENSIONS.rearAxle, false],
      [DIMENSIONS.track, DIMENSIONS.rearAxle, false],
    ] as const) {
      const width = front ? 0.245 : 0.265;
      const pivot = new THREE.Group();
      pivot.position.set(x, DIMENSIONS.tyreRadius, z);
      const side = new THREE.Group();
      side.rotation.y = x < 0 ? Math.PI : 0; // rim face points outward
      pivot.add(side);
      const spin = new THREE.Group();
      side.add(spin);
      add(buildTyre(width), m.rubber, true, spin);
      for (const g of buildRim(width)) add(g, m.rim, true, spin);
      const disc = add(new THREE.CylinderGeometry(0.17, 0.17, 0.028, 28), m.disc, false, spin);
      disc.rotation.z = Math.PI / 2;
      disc.position.x = -0.02;
      // Caliper stays put while the wheel spins.
      const caliper = add(new THREE.BoxGeometry(0.06, 0.14, 0.09), m.caliper, false, side);
      caliper.position.set(0.0, 0.08, 0.12);
      this.root.add(pivot);
      this.spinners.push(spin);
      if (front) this.steerPivots.push(pivot);
    }

    // Soft contact shadow under the car.
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 4.7), m.shadow);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.02;
    blob.renderOrder = 1;
    this.root.add(blob);

    this.root.add(this.body);
    this.root.rotation.order = 'YXZ';
  }

  /**
   * Place the car from interpolated physics state.
   * `worldYaw` is the heading in world space; `slope` is the road gradient.
   */
  update(dt: number, st: CarState, pos: THREE.Vector3, worldYaw: number, slope: number, maxSpeed: number, rumble: number, time: number) {
    this.root.position.copy(pos);
    this.root.rotation.y = -worldYaw;
    this.root.rotation.x = Math.atan(slope);

    const speedRatio = st.v / maxSpeed;
    // Body leans out of turns and pitches under accel/brake.
    const targetRoll = (st.steerAngle / 0.12) * speedRatio * 0.03;
    const targetPitch = THREE.MathUtils.clamp(st.accel * 0.0028, -0.03, 0.022);
    const k = 1 - Math.exp(-7 * dt);
    this.roll = lerp(this.roll, targetRoll, k);
    this.pitch = lerp(this.pitch, targetPitch, k);
    this.body.rotation.z = this.roll;
    this.body.rotation.x = this.pitch;
    this.body.position.y = Math.sin(time * 38) * 0.012 * rumble;

    for (const w of this.spinners) w.rotation.x = -st.wheelSpin;
    for (const p of this.steerPivots) p.rotation.y = -st.steerAngle * 1.6;

    // Brake lights flare when slowing hard.
    this.m.taillight.emissiveIntensity = st.accel < -4 ? 6 : 2.2;

    this.driver.update(dt, this.roll, rumble, st.steerAngle, time);
  }

  dispose() {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    Object.values(this.m).forEach((mat) => mat.dispose());
    this.driver.dispose();
  }
}
