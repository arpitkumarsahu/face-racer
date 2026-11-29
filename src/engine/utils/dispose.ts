import * as THREE from 'three';

/**
 * Free GPU memory held by an object tree.
 * Pass `keepShared` for materials/geometries reused elsewhere.
 */
export function disposeObject(root: THREE.Object3D, keepShared: Set<unknown> = new Set()): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !keepShared.has(mesh.geometry)) mesh.geometry.dispose();
    const mat = mesh.material;
    if (!mat) return;
    const mats = Array.isArray(mat) ? mat : [mat];
    for (const m of mats) {
      if (keepShared.has(m)) continue;
      for (const value of Object.values(m)) {
        if (value instanceof THREE.Texture && !keepShared.has(value)) value.dispose();
      }
      m.dispose();
    }
  });
}
