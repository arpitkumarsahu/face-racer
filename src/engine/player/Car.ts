import * as THREE from 'three';
import type { CarSpec } from '../../config';
import type { CarState } from './CarPhysics';
import { Driver } from './Driver';
import { lerp } from '../utils/math';
import type { VehicleModel } from './vehicles/Kit';
import { buildCoupe } from './vehicles/Coupe';
import { buildSierraEv } from './vehicles/SierraEv';
import { buildWheel, createWheelMaterials } from './vehicles/Wheels';

const BUILDERS: Record<CarSpec['id'], (spec: CarSpec) => VehicleModel> = {
  coupe: buildCoupe,
  sierra: buildSierraEv,
};

/**
 * Any vehicle: its model body, four wheels that spin and steer, the
 * driver (right-hand drive, as in India), body roll and pitch, brake
 * lights and a soft contact shadow. Faces −Z.
 */
export class Car {
  readonly root = new THREE.Group();
  readonly driver = new Driver();
  private readonly model: VehicleModel;
  private readonly spinners: THREE.Object3D[] = [];
  private readonly steerPivots: THREE.Object3D[] = [];
  private readonly owned: { dispose: () => void }[] = [];
  private roll = 0;
  private pitch = 0;

  constructor(private readonly spec: CarSpec) {
    const model = (this.model = BUILDERS[spec.id](spec));
    const body = model.body;

    this.driver.root.position.copy(model.driverSeat);
    body.add(this.driver.root);

    const wm = createWheelMaterials(model.wheel);
    Object.values(wm).forEach((m) => this.owned.push(m));
    for (const w of model.wheels) {
      const pivot = new THREE.Group();
      pivot.position.set(w.x, model.wheel.radius, w.z);
      const { side, spin } = buildWheel(model.wheel, w.width, wm, this.owned);
      side.rotation.y = w.x < 0 ? Math.PI : 0; // rim face points outward
      pivot.add(side);
      this.root.add(pivot);
      this.spinners.push(spin);
      if (w.front) this.steerPivots.push(pivot);
    }

    const shadowTex = contactShadow();
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.8 });
    const shadowGeo = new THREE.PlaneGeometry(...model.shadow);
    this.owned.push(shadowTex, shadowMat, shadowGeo);
    const blob = new THREE.Mesh(shadowGeo, shadowMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.02;
    blob.renderOrder = 1;
    this.root.add(blob);

    this.root.add(body);
    this.root.rotation.order = 'YXZ';
  }

  update(dt: number, st: CarState, pos: THREE.Vector3, worldYaw: number, slope: number, rumble: number, time: number) {
    this.root.position.copy(pos);
    this.root.rotation.y = -worldYaw;
    this.root.rotation.x = Math.atan(slope);

    const speedRatio = st.v / this.spec.maxSpeed;
    // Body leans out of turns and pitches under accel/brake.
    const targetRoll = (st.steerAngle / 0.12) * speedRatio * this.spec.roll;
    const targetPitch = THREE.MathUtils.clamp(st.accel * 0.0028 * (this.spec.roll / 0.03), -0.04, 0.03);
    const k = 1 - Math.exp(-7 * dt);
    this.roll = lerp(this.roll, targetRoll, k);
    this.pitch = lerp(this.pitch, targetPitch, k);
    const body = this.model.body;
    body.rotation.z = this.roll;
    body.rotation.x = this.pitch;
    body.position.y = Math.sin(time * 38) * 0.012 * rumble;

    for (const w of this.spinners) w.rotation.x = -st.wheelSpin;
    for (const p of this.steerPivots) p.rotation.y = -st.steerAngle * 1.6;

    // Brake lights flare when slowing hard.
    this.model.taillight.emissiveIntensity = st.accel < -4 ? 6 : 2.2;

    this.driver.update(dt, this.roll, rumble, st.steerAngle, time);
  }

  dispose() {
    this.model.dispose();
    this.owned.forEach((o) => o.dispose());
    this.driver.dispose();
  }
}

/** Soft dark ellipse under the car so it always looks grounded. */
function contactShadow(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(0,0,0,0.7)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.4)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.setTransform(1, 0, 0, 2, 0, 0);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
