import * as THREE from 'three';
import { CAMERA } from '../../config';
import { damp, lerp, smoothstep, wrapAngle } from '../utils/math';

export type CameraMode = 'orbit' | 'chase';

/**
 * Chase camera that trails the car with smoothing, widens its field of
 * view with speed and shakes on impacts. In the menu it slowly orbits
 * the car instead, and blends into the chase view when play starts.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private mode: CameraMode = 'orbit';
  private blend = 1; // 0 = orbit, 1 = target mode reached
  private yaw = 0;
  private height = 0;
  private orbitAngle = 0.6;
  private trauma = 0;
  private fovBase: number = CAMERA.baseFov;
  private readonly chasePos = new THREE.Vector3();
  private readonly orbitPos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private initialised = false;
  private profile: { height: number; distance: number; lookHeight: number } = {
    height: CAMERA.height,
    distance: CAMERA.distance,
    lookHeight: CAMERA.lookHeight,
  };

  /** Taller vehicles get a higher, further chase camera. */
  setProfile(p: { height: number; distance: number; lookHeight: number }) {
    this.profile = p;
  }

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.baseFov, aspect, CAMERA.near, CAMERA.far);
    this.setAspect(aspect);
  }

  setAspect(aspect: number) {
    this.camera.aspect = aspect;
    // Portrait screens need a wider vertical view to see the road.
    this.fovBase = CAMERA.baseFov + (aspect < 1 ? CAMERA.portraitFovBoost * (1 - aspect) * 1.6 : 0);
    this.camera.updateProjectionMatrix();
  }

  setMode(mode: CameraMode, instant = false) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.blend = instant ? 1 : 0;
  }

  /** Snap to the car (after a reset). */
  snap() {
    this.initialised = false;
  }

  addTrauma(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number, carPos: THREE.Vector3, carYaw: number, speed: number, maxSpeed: number, time: number) {
    const ratio = Math.min(1, speed / maxSpeed);
    if (!this.initialised) {
      this.yaw = carYaw;
      this.height = carPos.y;
      this.initialised = true;
    }
    this.yaw += wrapAngle(carYaw - this.yaw) * damp(CAMERA.followSharpness, dt);
    this.height = lerp(this.height, carPos.y, damp(5, dt));

    // Chase position from smoothed heading; pulls back a little at speed.
    const dist = this.profile.distance + ratio * 1.4;
    const fx = Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    this.chasePos.set(carPos.x - fx * dist, this.height + this.profile.height - ratio * 0.25, carPos.z - fz * dist);
    const chaseLook = this.tmp.set(carPos.x + fx * CAMERA.lookAhead, this.height + this.profile.lookHeight, carPos.z + fz * CAMERA.lookAhead);

    this.orbitAngle += dt * 0.18;
    const oa = this.orbitAngle;
    this.orbitPos.set(carPos.x + Math.cos(oa) * 8.5, carPos.y + this.profile.height + 0.85, carPos.z + Math.sin(oa) * 8.5);

    this.blend = Math.min(1, this.blend + dt / 1.1);
    const t = smoothstep(0, 1, this.blend);
    const toChase = this.mode === 'chase' ? t : 1 - t;
    this.camera.position.lerpVectors(this.orbitPos, this.chasePos, toChase);
    this.look.set(carPos.x, carPos.y + 0.9, carPos.z).lerp(chaseLook, toChase);

    // Shake (squared trauma feels better than linear).
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const shake = this.trauma * this.trauma;
    if (shake > 0) {
      this.camera.position.x += Math.sin(time * 47.3) * 0.25 * shake;
      this.camera.position.y += Math.sin(time * 61.7 + 1.3) * 0.18 * shake;
      this.camera.position.z += Math.sin(time * 53.1 + 2.1) * 0.25 * shake;
    }
    this.camera.lookAt(this.look);

    const fov = this.fovBase + CAMERA.speedFov * ratio * ratio * toChase;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
