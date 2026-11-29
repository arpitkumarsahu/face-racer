import * as THREE from 'three';
import type { WorldMaterials } from './Materials';
import { buildBush, buildGrassClump, buildNeem, buildPalm, buildTall } from './Foliage';
import { buildFlatHouse, buildHaystack, buildPole, buildRock, buildShrine, buildTiledHouse, type MaterialKey, type PartList } from './Buildings';

/**
 * Every prop type is drawn with one InstancedMesh per material part.
 * Each chunk borrows a fixed block of instances ("slot"), so the whole
 * world's trees cost a couple of draw calls, not hundreds.
 */

export type PropType =
  | 'neem' | 'tall' | 'palm' | 'bush' | 'grass' | 'rock'
  | 'houseFlat' | 'houseTiled' | 'shrine' | 'haystack' | 'pole';

export interface Placement {
  matrix: THREE.Matrix4;
  /** Optional per-instance tint (house paint, grass dryness). */
  color?: THREE.Color;
}

interface Part {
  mesh: THREE.InstancedMesh;
  tinted: boolean;
}

/** Max instances per chunk. Grass count is scaled by quality at placement. */
export const PER_CHUNK: Record<PropType, number> = {
  neem: 34,
  tall: 26,
  palm: 10,
  bush: 26,
  grass: 2400,
  rock: 8,
  houseFlat: 5,
  houseTiled: 4,
  shrine: 1,
  haystack: 5,
  pole: 3,
};

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const WHITE = new THREE.Color(1, 1, 1);

export class PropPool {
  readonly group = new THREE.Group();
  private readonly parts = new Map<PropType, Part[]>();

  constructor(private readonly slots: number, m: WorldMaterials) {
    const matFor: Record<MaterialKey, THREE.Material> = {
      plaster: m.plaster, tiles: m.tiles, concrete: m.concrete, trim: m.trim, rock: m.rock, straw: m.straw,
    };
    const fromParts = (list: PartList, tinted: MaterialKey[] = []) =>
      (Object.entries(list) as [MaterialKey, THREE.BufferGeometry][]).map(([k, g]) => ({ geo: g, mat: matFor[k], tinted: tinted.includes(k), shadow: true }));

    const neem = buildNeem(101);
    const tall = buildTall(202);
    const palm = buildPalm(303);
    const defs: Record<PropType, { geo: THREE.BufferGeometry; mat: THREE.Material; tinted: boolean; shadow: boolean }[]> = {
      neem: [{ geo: neem.wood, mat: m.bark, tinted: false, shadow: true }, { geo: neem.leaves, mat: m.leaves, tinted: true, shadow: true }],
      tall: [{ geo: tall.wood, mat: m.bark, tinted: false, shadow: true }, { geo: tall.leaves, mat: m.leaves, tinted: true, shadow: true }],
      palm: [{ geo: palm.wood, mat: m.bark, tinted: false, shadow: true }, { geo: palm.leaves, mat: m.fronds, tinted: true, shadow: true }],
      bush: [{ geo: buildBush(404), mat: m.leaves, tinted: true, shadow: false }],
      grass: [{ geo: buildGrassClump(505), mat: m.grass, tinted: true, shadow: false }],
      rock: fromParts(buildRock(606)),
      houseFlat: fromParts(buildFlatHouse(707), ['plaster']),
      houseTiled: fromParts(buildTiledHouse(808), ['plaster']),
      shrine: fromParts(buildShrine()),
      haystack: fromParts(buildHaystack()),
      pole: fromParts(buildPole()),
    };

    for (const type of Object.keys(defs) as PropType[]) {
      const cap = slots * PER_CHUNK[type];
      const parts = defs[type].map(({ geo, mat, tinted, shadow }) => {
        const mesh = new THREE.InstancedMesh(geo, mat, cap);
        mesh.frustumCulled = false; // instances span the whole visible world
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        for (let i = 0; i < cap; i++) mesh.setMatrixAt(i, HIDDEN);
        if (tinted) for (let i = 0; i < cap; i++) mesh.setColorAt(i, WHITE);
        this.group.add(mesh);
        return { mesh, tinted };
      });
      this.parts.set(type, parts);
    }
  }

  /** Write a chunk's instances; unused instances in the slot are hidden. */
  fill(slot: number, placements: Map<PropType, Placement[]>) {
    for (const [type, parts] of this.parts) {
      const cap = PER_CHUNK[type];
      const list = placements.get(type) ?? [];
      const start = slot * cap;
      for (const { mesh, tinted } of parts) {
        for (let i = 0; i < cap; i++) {
          const p = list[i];
          mesh.setMatrixAt(start + i, p ? p.matrix : HIDDEN);
          if (tinted) mesh.setColorAt(start + i, p?.color ?? WHITE);
        }
        mesh.instanceMatrix.addUpdateRange(start * 16, cap * 16);
        mesh.instanceMatrix.needsUpdate = true;
        if (tinted && mesh.instanceColor) {
          mesh.instanceColor.addUpdateRange(start * 3, cap * 3);
          mesh.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  clear(slot: number) {
    this.fill(slot, new Map());
  }

  get slotsCount() {
    return this.slots;
  }

  dispose() {
    for (const parts of this.parts.values()) {
      for (const { mesh } of parts) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
    }
  }
}
