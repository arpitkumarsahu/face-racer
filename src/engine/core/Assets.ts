import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/**
 * Downloads every texture the world needs, reporting progress.
 * All files are CC0 from Poly Haven (see CREDITS.md) and served
 * from our own site, so nothing is fetched from third parties.
 */

export interface PbrSet {
  map: THREE.Texture;
  normal: THREE.Texture;
  arm?: THREE.Texture;
}

export interface GameAssets {
  skyBackground: THREE.Texture;
  skyHdr: THREE.DataTexture;
  asphalt: PbrSet;
  grass: PbrSet;
  dirt: PbrSet;
  plaster: PbrSet;
  roofTiles: PbrSet;
  bark: PbrSet;
  rock: PbrSet;
  concrete: THREE.Texture;
}

const BASE = import.meta.env.BASE_URL;

export async function loadAssets(onProgress: (p: number) => void, anisotropy: number): Promise<GameAssets> {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress(loaded / total);
  const tex = new THREE.TextureLoader(manager);
  const hdr = new HDRLoader(manager);

  const color = (path: string) =>
    tex.loadAsync(BASE + path).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      return tiled(t, anisotropy);
    });
  const data = (path: string) => tex.loadAsync(BASE + path).then((t) => tiled(t, anisotropy));
  const pbr = async (name: string, arm = false): Promise<PbrSet> => {
    const [map, normal, armTex] = await Promise.all([
      color(`textures/${name}/diff.jpg`),
      data(`textures/${name}/nor.jpg`),
      arm ? data(`textures/${name}/arm.jpg`) : Promise.resolve(undefined),
    ]);
    return { map, normal, arm: armTex };
  };

  const [skyBackground, skyHdr, asphalt, grass, dirt, plaster, roofTiles, bark, rock, concrete] = await Promise.all([
    tex.loadAsync(BASE + 'hdri/sky_bg.jpg').then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.mapping = THREE.EquirectangularReflectionMapping;
      return t;
    }),
    hdr.loadAsync(BASE + 'hdri/sky_1k.hdr'),
    pbr('asphalt_02', true),
    pbr('aerial_grass_rock'),
    pbr('dry_ground_rocks'),
    pbr('painted_plaster_wall'),
    pbr('clay_roof_tiles_02'),
    pbr('bark_brown_02'),
    pbr('rock_face'),
    color('textures/concrete_floor_02/diff.jpg'),
  ]);
  skyHdr.mapping = THREE.EquirectangularReflectionMapping;

  return { skyBackground, skyHdr, asphalt, grass, dirt, plaster, roofTiles, bark, rock, concrete };
}

function tiled(t: THREE.Texture, anisotropy: number) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}
