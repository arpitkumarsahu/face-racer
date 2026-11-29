import * as THREE from 'three';
import { lerp } from '../utils/math';

/**
 * The driver, in a low sports seat. In Phase 2 the head gets the
 * player's own photo (cropped and masked in the browser); `setFace`
 * is the hook for that.
 */
export class Driver {
  readonly root = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly skull: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private readonly materials: THREE.Material[] = [];
  private tilt = 0;
  private bob = 0;

  constructor() {
    const skin = this.mat({ color: 0xb98563, roughness: 0.6 });
    const shirt = this.mat({ color: 0x23262c, roughness: 0.85 });
    const hair = this.mat({ color: 0x141210, roughness: 0.9 });
    const wheelMat = this.mat({ color: 0x111112, roughness: 0.5 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.3, 4, 10), shirt);
    torso.position.set(0, 0.72, 0.05);
    torso.rotation.x = -0.25;
    torso.scale.set(1.15, 1, 0.75);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 8), skin);
    neck.position.set(0, 0.97, -0.0);

    this.skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 16), skin as THREE.MeshStandardMaterial);
    this.skull.scale.set(0.92, 1.1, 1);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.108, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hair);
    hairCap.rotation.x = 0.4;
    hairCap.scale.set(0.95, 1.1, 1.05);
    this.head.position.set(0, 1.09, -0.01);
    this.head.add(this.skull, hairCap);

    // Arms reaching to the wheel.
    for (const x of [-0.17, 0.17]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.42, 4, 8), shirt);
      arm.position.set(x, 0.82, -0.22);
      arm.rotation.x = 1.15;
      this.root.add(arm);
    }
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 28), wheelMat);
    wheel.position.set(0, 0.86, -0.47);
    wheel.rotation.x = -0.35;
    this.root.add(torso, neck, this.head, wheel);
  }

  /** Phase 2: the player's face, already cropped and masked. */
  setFace(texture: THREE.Texture) {
    this.skull.material.map = texture;
    this.skull.material.needsUpdate = true;
  }

  update(dt: number, bodyRoll: number, rumble: number, steer: number, time: number) {
    const k = 1 - Math.exp(-6 * dt);
    this.tilt = lerp(this.tilt, bodyRoll * 1.5 + steer * 0.6, k);
    this.bob = lerp(this.bob, rumble, k);
    this.head.rotation.z = this.tilt;
    this.head.rotation.y = -steer * 1.2;
    this.head.position.y = 1.09 + Math.abs(Math.sin(time * 19)) * 0.012 * this.bob;
  }

  dispose() {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.materials.forEach((m) => m.dispose());
  }

  private mat(p: THREE.MeshStandardMaterialParameters) {
    const m = new THREE.MeshStandardMaterial(p);
    this.materials.push(m);
    return m;
  }
}
