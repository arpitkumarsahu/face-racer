import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CarSpec } from '../../../config';
import { Kit, type VehicleModel } from './Kit';
import { makePlateTexture, plateMesh } from './Plate';

/**
 * Boxy electric SUV modelled on the Tata Sierra EV: upright body with
 * short overhangs, pearl-white paint, black floating roof and pillars,
 * the "Alpine" rear quarter glass running up into the roof, a
 * full-width LED bar across the bonnet, a connected tail-lamp bar,
 * black wheel-arch cladding, silver skid plates and aero alloys.
 * No manufacturer logos or lettering. Faces −Z; y = 0 is the ground.
 */

const FRONT_AXLE = -1.36;
const REAR_AXLE = 1.37;
const ARCH_R = 0.475;
const ARCH_Y = 0.4;
const WIDTH = 1.84;
const BEVEL = 0.055;

/** Side profile (x = car z, y = height), extruded across the car with rounded edges. */
function extrudeProfile(points: [number, number][], arches: boolean, width: number, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  let i = 1;
  if (arches) {
    // Bottom edge from the front, notching up over each wheel.
    for (const zc of [FRONT_AXLE, REAR_AXLE]) {
      shape.lineTo(zc - ARCH_R, ARCH_Y);
      shape.absarc(zc, ARCH_Y, ARCH_R, Math.PI, 0, true);
    }
  }
  for (; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const depth = width - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
    bevelSegments: 5,
    curveSegments: 28,
  });
  // Shape X → car Z, extrusion → car X, centred.
  geo.rotateY(-Math.PI / 2);
  geo.translate(depth / 2, 0, 0);
  const creased = toCreasedNormals(geo, 0.55);
  geo.dispose();
  return creased;
}

/** Split a non-indexed mesh into triangles in front of / behind a z plane. */
function splitByZ(geo: THREE.BufferGeometry, z: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const parts = [{ p: [] as number[], n: [] as number[] }, { p: [] as number[], n: [] as number[] }];
  for (let t = 0; t < pos.count; t += 3) {
    const cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    const target = parts[cz < z ? 0 : 1];
    for (let v = t; v < t + 3; v++) {
      target.p.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      target.n.push(nor.getX(v), nor.getY(v), nor.getZ(v));
    }
  }
  geo.dispose();
  return parts.map(({ p, n }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    return g;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry];
}

export function buildSierraEv(spec: CarSpec): VehicleModel {
  const k = new Kit();
  const mat = <T extends THREE.Material>(m: T) => k.own(m);

  const paint = mat(new THREE.MeshPhysicalMaterial({
    color: spec.bodyColor, metalness: 0.05, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035,
    iridescence: 0.12, iridescenceIOR: 1.35,
  }));
  // Front glass lighter (so the driver shows), rear glass privacy-dark.
  const glassFront = mat(new THREE.MeshPhysicalMaterial({ color: 0x0a0d11, roughness: 0.16, transparent: true, opacity: 0.74, envMapIntensity: 0.9, depthWrite: false }));
  const glassRear = mat(new THREE.MeshPhysicalMaterial({ color: 0x050608, roughness: 0.16, transparent: true, opacity: 0.93, envMapIntensity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  const gloss = mat(new THREE.MeshPhysicalMaterial({ color: 0x070708, roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.05 }));
  // Satin black for pillars: no mirror-like sun streaks.
  const pillar = mat(new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.45 }));
  const matte = mat(new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.82 }));
  const silver = mat(new THREE.MeshStandardMaterial({ color: 0xb9bdc2, metalness: 0.85, roughness: 0.3 }));
  const led = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef3ff, emissiveIntensity: 3.4 }));
  const projector = mat(new THREE.MeshStandardMaterial({ color: 0xd9e4ff, emissive: 0xcfdcff, emissiveIntensity: 2.2, metalness: 0.5, roughness: 0.15 }));
  const tail = mat(new THREE.MeshStandardMaterial({ color: 0x330404, emissive: 0xff1a0a, emissiveIntensity: 2.2, roughness: 0.25 }));
  const amber = mat(new THREE.MeshStandardMaterial({ color: 0x3a2000, emissive: 0xff8a00, emissiveIntensity: 0.6 }));
  const interior = mat(new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.85 }));
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // ── Lower body: white, with real wheel-arch cut-outs ─────────────
  const body = extrudeProfile(
    [
      [-2.17, 0.4], // front bottom (arches follow)
      [2.15, 0.4], // rear bottom
      [2.15, 0.94],
      [2.11, 1.06],
      [-0.82, 1.06], // belt line / base of windscreen
      [-2.0, 1.0], // bonnet front edge
      [-2.14, 0.93],
      [-2.17, 0.8],
    ],
    true,
    WIDTH,
    BEVEL,
  );
  k.mesh(body, paint, true);
  const frontZ = -2.17 - BEVEL * 0.9;
  const rearZ = 2.15 + BEVEL * 0.9;
  const sideX = WIDTH / 2;

  // ── Glasshouse: tinted glass all round ──────────────────────────
  const cabinW = 1.64;
  const cabin = extrudeProfile(
    [
      [-0.8, 1.02],
      [-0.24, 1.6],
      [-0.1, 1.66],
      [1.88, 1.68],
      [2.03, 1.62],
      [2.09, 1.1],
      [2.09, 1.02],
    ],
    false,
    cabinW,
    0.05,
  );
  // Tumblehome: side glass leans inward toward the roof.
  const pos = cabin.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 1.06) pos.setX(i, pos.getX(i) * (1 - 0.075 * Math.min(1, (y - 1.06) / 0.62)));
  }
  const [front, rear] = splitByZ(toCreasedNormals(cabin, 0.55), 0.5);
  k.mesh(front, glassFront).renderOrder = 2;
  k.mesh(rear, glassRear).renderOrder = 2;
  cabin.dispose();

  // ── Floating black roof and pillars ─────────────────────────────
  const roofTop = 1.725;
  const halfRoof = (cabinW / 2) * (1 - 0.075);
  // Solid roof over the front seats; behind it the "Alpine" glass carries
  // on into the roof, framed by a black C-pillar.
  k.rbox(halfRoof * 2 - 0.04, 0.035, 2.1, 0.015, gloss, 0, roofTop, 0.88, true);
  for (const s of [-1, 1]) {
    // Glass surface x at height y (follows the tumblehome).
    const x = (y: number) => s * ((cabinW / 2 + 0.006) * (1 - 0.075 * Math.min(1, Math.max(0, (y - 1.06) / 0.62))));
    k.beam(v(x(1.05), 1.05, -0.79), v(x(1.6), 1.6, -0.24), 0.05, 0.07, pillar); // A
    k.beam(v(x(1.08), 1.08, 0.5), v(x(1.66), 1.66, 0.5), 0.05, 0.1, pillar); // B
    k.beam(v(x(1.08), 1.08, 1.2), v(x(1.69), 1.69, 1.2), 0.05, 0.12, pillar); // C
    k.beam(v(x(1.08), 1.08, 2.04), v(x(1.6), 1.6, 2.0), 0.05, 0.08, pillar); // D
    // Roof rails
    k.box(0.04, 0.03, 1.95, silver, s * (halfRoof - 0.1), roofTop + 0.05, 0.88);
    for (const z of [-0.05, 1.82]) k.box(0.05, 0.05, 0.08, matte, s * (halfRoof - 0.1), roofTop + 0.025, z);
    // Silver belt-line trim
    k.box(0.01, 0.02, 2.75, silver, s * (cabinW / 2 + 0.008), 1.07, 0.62);
  }
  // Kinked rear-quarter window line: white body panel below the
  // rising window edge, and a thick white D-pillar behind the glass.
  const kink = new THREE.Shape([
    new THREE.Vector2(1.18, 1.02),
    new THREE.Vector2(2.11, 1.02),
    new THREE.Vector2(2.07, 1.6),
    new THREE.Vector2(1.84, 1.66),
    new THREE.Vector2(1.84, 1.36),
    new THREE.Vector2(1.18, 1.12),
  ]);
  const panelPaint = mat((paint as THREE.MeshPhysicalMaterial).clone());
  panelPaint.side = THREE.DoubleSide;
  for (const s of [-1, 1]) {
    const g = new THREE.ShapeGeometry(kink);
    const gp = g.getAttribute('position');
    for (let i = 0; i < gp.count; i++) {
      const z = gp.getX(i);
      const y = gp.getY(i);
      const t = Math.min(1, Math.max(0, (y - 1.06) / 0.62));
      gp.setXYZ(i, s * ((cabinW / 2 + 0.012) * (1 - 0.075 * t)), y, z);
    }
    g.computeVertexNormals();
    k.mesh(g, panelPaint, true);
  }

  // Rear roof spoiler overhanging the glass, and a shark-fin antenna.
  k.rbox(1.46, 0.04, 0.22, 0.014, gloss, 0, 1.705, 2.0, true).rotation.x = 0.1;
  const fin = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.2, 0), new THREE.Vector2(0.15, 0.075), new THREE.Vector2(0.04, 0.03)]);
  const finGeo = new THREE.ExtrudeGeometry(fin, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3 });
  finGeo.rotateY(-Math.PI / 2);
  const finMesh = k.mesh(finGeo, gloss, true);
  finMesh.position.set(0.025, roofTop + 0.017, 1.66);

  // ── Front ────────────────────────────────────────────────────────
  // Slim gloss-black visor band across the full width under the bonnet
  // edge, a thin LED bar along its top, headlamps tucked into its ends.
  const visorY = 0.85;
  const visorZ = -2.197; // face curves back slightly toward the bonnet
  k.rbox(1.82, 0.115, 0.06, 0.025, gloss, 0, visorY, visorZ);
  k.box(1.6, 0.014, 0.02, led, 0, visorY + 0.05, visorZ - 0.026);
  for (const s of [-1, 1]) {
    k.box(0.3, 0.022, 0.02, led, s * 0.66, visorY - 0.012, visorZ - 0.032); // LED headlamp strip
    for (const dx of [0.5, 0.58]) {
      const p = k.mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 18), projector);
      p.rotation.x = Math.PI / 2;
      p.position.set(s * dx, visorY - 0.012, visorZ - 0.032);
    }
    // Slim vertical lamp pods at the bumper corners (fog + turn).
    k.rbox(0.075, 0.16, 0.03, 0.012, gloss, s * 0.79, 0.6, frontZ - 0.004);
    k.box(0.022, 0.12, 0.02, led, s * 0.79, 0.61, frontZ - 0.016);
    k.box(0.05, 0.02, 0.02, amber, s * 0.79, 0.54, frontZ - 0.016);
  }
  // Lower black intake with horizontal slats, black corners, skid plate.
  k.rbox(1.9, 0.21, 0.12, 0.03, matte, 0, 0.405, frontZ + 0.052); // sits 8 mm proud of the body
  k.rbox(1.24, 0.15, 0.04, 0.02, gloss, 0, 0.44, frontZ - 0.002);
  for (const y of [0.41, 0.445, 0.48]) k.box(1.14, 0.012, 0.02, silver, 0, y, frontZ - 0.027);
  k.rbox(1.25, 0.075, 0.05, 0.015, silver, 0, 0.32, frontZ - 0.012);

  // ── Rear ─────────────────────────────────────────────────────────
  // Slim full-width light bar right under the rear glass, wrapping round
  // the corners; big flat white tailgate below.
  const tailZ = 2.181;
  k.box(1.8, 0.05, 0.03, gloss, 0, 0.995, tailZ - 0.004);
  k.box(1.74, 0.018, 0.03, tail, 0, 0.997, tailZ + 0.006);
  for (const s of [-1, 1]) {
    k.box(0.03, 0.018, 0.16, tail, s * (sideX - 0.01), 0.997, 2.1); // wrap round the corner
    k.box(0.006, 0.42, 0.006, matte, s * 0.74, 0.77, rearZ + 0.002); // tailgate shut lines
  }
  k.box(1.48, 0.006, 0.006, matte, 0, 0.56, rearZ + 0.002);
  // Black lower bumper with slim red reflector strips either side of the plate.
  k.rbox(1.9, 0.27, 0.12, 0.03, matte, 0, 0.43, rearZ - 0.052); // sits 8 mm proud of the body
  for (const s of [-1, 1]) k.box(0.3, 0.026, 0.02, tail, s * 0.52, 0.5, rearZ + 0.014);
  k.rbox(1.46, 0.09, 0.05, 0.02, silver, 0, 0.33, rearZ + 0.016);

  // ── Sides: arch cladding, sills, door lines, handles, mirrors ───
  for (const s of [-1, 1]) {
    for (const zc of [FRONT_AXLE, REAR_AXLE]) {
      const arch = k.mesh(new THREE.TorusGeometry(ARCH_R + 0.055, 0.085, 6, 28, Math.PI), matte, true);
      arch.rotation.y = Math.PI / 2;
      arch.scale.set(1, 1, 0.45);
      arch.position.set(s * (sideX - 0.005), ARCH_Y, zc);
    }
    // Sills between and beyond the arches
    const sill = (z0: number, z1: number) => k.box(0.06, 0.27, z1 - z0, matte, s * (sideX - 0.005), 0.465, (z0 + z1) / 2);
    sill(FRONT_AXLE + ARCH_R + 0.03, REAR_AXLE - ARCH_R - 0.03);
    sill(-2.2, FRONT_AXLE - ARCH_R - 0.03);
    sill(REAR_AXLE + ARCH_R + 0.03, 2.2);
    for (const z of [-0.74, 0.5, 1.42]) k.box(0.006, 0.6, 0.008, matte, s * (sideX + 0.002), 0.77, z); // door shut lines
    for (const z of [-0.12, 0.95]) k.box(0.012, 0.028, 0.18, gloss, s * (sideX + 0.004), 0.95, z); // flush handles
    // Mirror on a short stalk
    k.rbox(0.2, 0.12, 0.13, 0.03, gloss, s * (sideX + 0.1), 1.14, -0.6, true);
    k.box(0.1, 0.04, 0.05, gloss, s * (sideX + 0.03), 1.1, -0.62);
  }

  // Underbody and wheel-well liners
  k.box(1.7, 0.02, 4.1, matte, 0, 0.24, 0);
  for (const z of [FRONT_AXLE, REAR_AXLE]) k.box(1.5, 0.45, 0.95, matte, 0, 0.62, z);

  // Number plates: OD 15 AG 2814
  const plateTex = k.own(makePlateTexture(spec.plate, spec.electric));
  for (const [z, y, facing] of [[frontZ - 0.008, 0.65, -1], [rearZ + 0.02, 0.445, 1]] as const) {
    const p = plateMesh(plateTex, facing);
    k.own(p);
    p.mesh.position.set(0, y, z);
    k.group.add(p.mesh);
  }

  // Interior: dark floor, roof lining, dashboard and seats behind the glass.
  k.box(1.66, 0.012, 2.95, interior, 0, 1.118, 0.6);
  k.box(1.4, 0.012, 2.0, interior, 0, 1.66, 0.85);
  k.box(1.56, 0.16, 0.42, interior, 0, 1.06, -0.58);
  for (const [x, z] of [[-0.4, 0.42], [0.4, 0.42], [-0.4, 1.32], [0.4, 1.32]]) k.box(0.5, 0.66, 0.12, interior, x, 1.0, z).rotation.x = -0.2;

  return {
    body: k.group,
    wheels: [
      { x: -0.8, z: FRONT_AXLE, front: true, width: 0.235 },
      { x: 0.8, z: FRONT_AXLE, front: true, width: 0.235 },
      { x: -0.8, z: REAR_AXLE, front: false, width: 0.235 },
      { x: 0.8, z: REAR_AXLE, front: false, width: 0.235 },
    ],
    wheel: { kind: 'aero', radius: 0.375, inner: 0.272, caliper: 0x3a3d42 },
    driverSeat: new THREE.Vector3(0.4, 0.3, 0.2),
    taillight: tail,
    shadow: [2.3, 4.9],
    dispose: () => k.dispose(),
  };
}
