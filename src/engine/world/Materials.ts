import * as THREE from 'three';
import type { GameAssets } from '../core/Assets';
import { SeededRandom } from '../utils/SeededRandom';

/**
 * Every shared material in the world, built once from the loaded
 * textures. Foliage sways in the wind through a shared time uniform.
 */

export const wind = { value: 0 };

export interface WorldMaterials {
  terrain: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  paint: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  leaves: THREE.MeshStandardMaterial;
  fronds: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  tiles: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  straw: THREE.MeshStandardMaterial;
  wire: THREE.LineBasicMaterial;
}

export function createMaterials(a: GameAssets): WorldMaterials {
  const leafAtlas = makeLeafAtlas();
  const frondAtlas = makeFrondAtlas();

  const asphalt = new THREE.MeshStandardMaterial({
    map: a.asphalt.map,
    normalMap: a.asphalt.normal,
    roughnessMap: a.asphalt.arm,
    aoMap: a.asphalt.arm,
    color: 0x8c8c8c,
    roughness: 1,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  asphalt.normalScale.set(0.9, 0.9);

  const leaves = foliage(
    new THREE.MeshStandardMaterial({ map: leafAtlas, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78 }),
    0.06,
  );
  const fronds = foliage(
    new THREE.MeshStandardMaterial({ map: frondAtlas, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 }),
    0.1,
  );
  const grass = foliage(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }), 0.12);

  return {
    terrain: terrainMaterial(a),
    asphalt,
    paint: new THREE.MeshStandardMaterial({ color: 0xc9c7c0, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    bark: new THREE.MeshStandardMaterial({ map: a.bark.map, normalMap: a.bark.normal, vertexColors: true, roughness: 0.95 }),
    leaves,
    fronds,
    grass,
    plaster: new THREE.MeshStandardMaterial({ map: a.plaster.map, normalMap: a.plaster.normal, roughness: 0.92 }),
    tiles: new THREE.MeshStandardMaterial({ map: a.roofTiles.map, normalMap: a.roofTiles.normal, roughness: 0.8 }),
    concrete: new THREE.MeshStandardMaterial({ map: a.concrete, roughness: 0.9 }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 }),
    rock: new THREE.MeshStandardMaterial({ map: a.rock.map, normalMap: a.rock.normal, roughness: 0.95 }),
    straw: new THREE.MeshStandardMaterial({ color: 0xc9a45b, normalMap: a.bark.normal, roughness: 1 }),
    wire: new THREE.LineBasicMaterial({ color: 0x2a2a2a }),
  };
}

/**
 * Ground: two-scale grass (breaks up tiling), dirt for shoulders and
 * ploughed land, and tinted crop fields with visible rows.
 * Per-vertex `weights` = (dirt, field); `fieldColor` = crop colour.
 */
function terrainMaterial(a: GameAssets): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: a.grass.map, normalMap: a.grass.normal, roughness: 0.96, metalness: 0 });
  mat.normalScale.set(0.85, 0.85);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.dirtMap = { value: a.dirt.map };
    shader.uniforms.dirtNor = { value: a.dirt.normal };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 weights;\nattribute vec3 fieldColor;\nvarying vec2 vW;\nvarying vec3 vField;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = weights;\nvField = fieldColor;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D dirtMap;\nuniform sampler2D dirtNor;\nvarying vec2 vW;\nvarying vec3 vField;')
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec3 g1 = texture2D(map, vMapUv).rgb;
        vec3 g2 = texture2D(map, vMapUv * 0.21 + vec2(0.37, 0.11)).rgb;
        vec3 grassC = mix(g1, g2, 0.45) * vec3(0.78, 1.0, 0.62);
        vec3 dirtC = mix(texture2D(dirtMap, vMapUv * 1.5).rgb, texture2D(dirtMap, vMapUv * 0.33).rgb, 0.4) * vec3(0.78, 0.7, 0.6);
        float lum = dot(grassC, vec3(0.299, 0.587, 0.114));
        float rows = 0.9 + 0.1 * sin(vMapUv.x * 48.0);
        vec3 fieldC = vField * (0.42 + lum * 2.4) * rows;
        vec3 albedo = mix(mix(grassC, dirtC, vW.x), fieldC, vW.y);
        float macro = dot(texture2D(map, vMapUv * 0.027 + vec2(0.5, 0.2)).rgb, vec3(0.333));
        albedo *= 0.72 + macro * 0.75;
        diffuseColor.rgb *= albedo;`,
      )
      .replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        'vec3 mapN = mix(texture2D( normalMap, vNormalMapUv ).xyz, texture2D( dirtNor, vNormalMapUv * 1.5 ).xyz, vW.x) * 2.0 - 1.0;',
      );
  };
  return mat;
}

/** Gentle wind sway, stronger higher up the model. */
function foliage(mat: THREE.MeshStandardMaterial, amount: number) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.0);
        #endif
        float sway = max(position.y, 0.0);
        float ph = ip.x * 0.13 + ip.z * 0.17;
        transformed.x += sin(uWind * 1.6 + ph) * ${amount.toFixed(3)} * sway;
        transformed.z += cos(uWind * 1.3 + ph * 1.3) * ${(amount * 0.6).toFixed(3)} * sway;`,
      );
    // Thin leaves and blades: light both faces alike instead of
    // flipping the normal for the back face (which turns them black).
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n  normal = normalize( vNormal );',
    );
  };
  return mat;
}

/** A clump of small leaves on transparent ground, used on leaf cards. */
function makeLeafAtlas(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rng = new SeededRandom(7);
  // Twigs
  g.strokeStyle = 'rgba(70,52,34,0.9)';
  g.lineWidth = 3;
  for (let i = 0; i < 9; i++) {
    const a = rng.range(0, Math.PI * 2);
    g.beginPath();
    g.moveTo(size / 2, size / 2);
    g.lineTo(size / 2 + Math.cos(a) * 200, size / 2 + Math.sin(a) * 200);
    g.stroke();
  }
  for (let i = 0; i < 150; i++) {
    const r = Math.sqrt(rng.next()) * 215;
    const a = rng.range(0, Math.PI * 2);
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const len = rng.range(22, 40);
    const rot = rng.range(0, Math.PI * 2);
    const l = rng.range(26, 46);
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.fillStyle = `hsl(${rng.range(78, 108)}, ${rng.range(32, 55)}%, ${l}%)`;
    g.beginPath();
    g.ellipse(0, 0, len, len * 0.36, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = `hsla(70, 40%, ${l + 14}%, 0.6)`;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(-len, 0);
    g.lineTo(len, 0);
    g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A coconut-palm frond: central rib with long drooping leaflets. */
function makeFrondAtlas(): THREE.CanvasTexture {
  const w = 256;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const rng = new SeededRandom(11);
  g.strokeStyle = '#8b7a3e';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(w / 2, 0);
  g.lineTo(w / 2, h);
  g.stroke();
  for (let y = 20; y < h - 10; y += 9) {
    const t = y / h;
    const len = (1 - t * 0.75) * (w / 2 - 6);
    for (const side of [-1, 1]) {
      g.strokeStyle = `hsl(${rng.range(72, 95)}, ${rng.range(35, 55)}%, ${rng.range(24, 40)}%)`;
      g.lineWidth = rng.range(4, 6.5);
      g.beginPath();
      g.moveTo(w / 2, y);
      g.quadraticCurveTo(w / 2 + side * len * 0.6, y + 8, w / 2 + side * len, y + 40 * (1 - t) + 12);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
