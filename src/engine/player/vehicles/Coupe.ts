import * as THREE from 'three';
import type { CarSpec } from '../../../config';
import { DIMENSIONS, bodyTop, buildBodyShell, buildGreenhouse, buildRoof, createCarMaterials } from '../CarBody';
import { Kit, type VehicleModel } from './Kit';
import { makePlateTexture, plateMesh } from './Plate';

/**
 * Long-bonnet sports coupe: lofted body with clear-coat metallic paint,
 * tinted glass, swept LED headlights, a cut-off tail with a full-width
 * light bar, ducktail lip, diffuser and twin exhausts. Faces −Z.
 */
export function buildCoupe(spec: CarSpec): VehicleModel {
  const k = new Kit();
  const m = createCarMaterials(spec.bodyColor);
  Object.values(m).forEach((mat) => k.own(mat));

  k.mesh(buildBodyShell(), m.paint, true);
  const glass = k.mesh(buildGreenhouse(), m.glass);
  glass.renderOrder = 2;
  k.mesh(buildRoof(), m.paint, true);
  k.box(1.6, 0.02, 4.0, m.matte, 0, 0.2, 0);
  for (const z of [DIMENSIONS.frontAxle, DIMENSIONS.rearAxle]) k.box(1.36, 0.36, 0.86, m.matte, 0, 0.56, z);

  // Front: wide lower intake, side intakes
  k.box(1.15, 0.16, 0.08, m.gloss, 0, 0.35, -2.11);
  for (const s of [-1, 1]) k.box(0.28, 0.12, 0.06, m.gloss, s * 0.62, 0.34, -2.04).rotation.y = s * 0.45;

  // Headlights: swept LED units in dark housings at the corners.
  for (const s of [-1, 1]) {
    k.capsule(0.075, 0.4, m.gloss, s * 0.58, 0.64, -1.93, s * 0.5, 0.55);
    k.capsule(0.03, 0.36, m.headlight, s * 0.59, 0.648, -1.955, s * 0.5, 0.5);
    k.capsule(0.01, 0.3, m.headlight, s * 0.6, 0.615, -1.965, s * 0.5, 1);
  }
  // Rear: slim wraparound lamps, light bar, ducktail lip, diffuser, exhausts
  for (const s of [-1, 1]) {
    k.box(0.5, 0.075, 0.03, m.gloss, s * 0.55, 0.835, 2.182);
    k.box(0.46, 0.04, 0.035, m.taillight, s * 0.55, 0.84, 2.186);
    k.box(0.03, 0.04, 0.28, m.taillight, s * 0.83, 0.84, 2.04).rotation.y = s * 0.12;
  }
  k.box(0.62, 0.014, 0.03, m.taillight, 0, 0.845, 2.186);
  k.box(1.62, 0.035, 0.12, m.paint, 0, 0.94, 2.13, true);
  k.box(1.5, 0.17, 0.05, m.gloss, 0, 0.32, 2.17);
  for (let i = -2; i <= 2; i++) k.box(0.012, 0.15, 0.12, m.matte, i * 0.16, 0.3, 2.14);
  for (const s of [-1, 1]) {
    const pipe = k.mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.16, 18, 1, true), m.chrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(s * 0.5, 0.31, 2.16);
  }

  // Number plates
  const plateTex = k.own(makePlateTexture(spec.plate, spec.electric));
  for (const [z, y, facing] of [[-2.175, 0.47, -1], [2.19, 0.58, 1]] as const) {
    const p = plateMesh(plateTex, facing);
    k.own(p);
    p.mesh.position.set(0, y, z);
    k.group.add(p.mesh);
  }

  // Mirrors and side gills
  for (const s of [-1, 1]) {
    k.capsule(0.055, 0.1, m.paint, s * 0.93, 0.98, -0.32, 0, 0.8).castShadow = true;
    k.box(0.012, 0.05, 0.26, m.chrome, s * 0.915, 0.66, -0.95);
  }

  // Cabin interior
  k.box(1.4, 0.12, 0.3, m.interior, 0, bodyTop(-0.25) - 0.075, -0.25);
  for (const x of [-0.36, 0.36]) k.box(0.48, 0.62, 0.12, m.interior, x, 0.78, 0.82).rotation.x = -0.25;

  return {
    body: k.group,
    wheels: [
      { x: -DIMENSIONS.track, z: DIMENSIONS.frontAxle, front: true, width: 0.245 },
      { x: DIMENSIONS.track, z: DIMENSIONS.frontAxle, front: true, width: 0.245 },
      { x: -DIMENSIONS.track, z: DIMENSIONS.rearAxle, front: false, width: 0.265 },
      { x: DIMENSIONS.track, z: DIMENSIONS.rearAxle, front: false, width: 0.265 },
    ],
    wheel: { kind: 'split5', radius: DIMENSIONS.tyreRadius, inner: 0.245, caliper: 0xb3201c },
    driverSeat: new THREE.Vector3(0.36, 0, 0.55),
    taillight: m.taillight,
    shadow: [2.15, 4.7],
    dispose: () => k.dispose(),
  };
}
