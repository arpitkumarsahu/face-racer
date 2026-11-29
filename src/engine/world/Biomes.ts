import * as THREE from 'three';

/**
 * Biome rules. Phase 1 ships the village; greenery and mountain
 * plug in here in Phase 4 with their own curvature, hills, palette
 * and prop tables.
 */

export interface BiomeDef {
  id: 'village';
  name: string;
  /** Sharpest road curvature (1/m). 1/170 → tightest radius 170 m. */
  maxCurvature: number;
  /** Road elevation amplitude (m). */
  roadHillAmp: number;
  /** Terrain bumpiness beside the road (m). */
  terrainAmp: number;
  /** How much the land rises toward the horizon (m). */
  farRise: number;
  palette: {
    skyTop: THREE.Color;
    skyHorizon: THREE.Color;
    fog: THREE.Color;
    dirt: THREE.Color;
    verge: THREE.Color;
    grass: THREE.Color;
    grassDark: THREE.Color;
    crop: THREE.Color;
    mustard: THREE.Color;
    ploughed: THREE.Color;
  };
}

const c = (hex: number) => new THREE.Color(hex);

export const VILLAGE: BiomeDef = {
  id: 'village',
  name: 'Village',
  maxCurvature: 1 / 170,
  roadHillAmp: 9,
  terrainAmp: 5,
  farRise: 34,
  palette: {
    skyTop: c(0x5d9fd6),
    skyHorizon: c(0xcfe3ea),
    fog: c(0xc9dde0),
    dirt: c(0xa9855a),
    verge: c(0x9a9a55),
    grass: c(0x6f9a3f),
    grassDark: c(0x4f7f36),
    crop: c(0x93ad45),
    mustard: c(0xd6b83a),
    ploughed: c(0x8a6a48),
  },
};

export function biomeAt(_s: number): BiomeDef {
  return VILLAGE;
}
