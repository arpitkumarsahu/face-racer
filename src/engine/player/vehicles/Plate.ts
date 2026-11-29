import * as THREE from 'three';

/**
 * Indian high-security registration plate (HSRP): white reflective
 * plate with black characters, or green with white characters for
 * electric vehicles; blue strip with "IND" and the hologram on the left.
 */
export function makePlateTexture(text: string, electric = false): THREE.CanvasTexture {
  const w = 1040;
  const h = 220; // 520 × 110 mm at 2 px/mm
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;

  g.fillStyle = electric ? '#0f7a3f' : '#f7f7f2';
  roundRect(g, 0, 0, w, h, 18);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = electric ? '#f2f2ee' : '#111';
  roundRect(g, 10, 10, w - 20, h - 20, 12);
  g.stroke();

  if (text) {
    // Blue IND strip with hologram.
    g.fillStyle = '#1f4fb8';
    g.fillRect(20, 20, 92, h - 40);
    const grad = g.createRadialGradient(66, 70, 4, 66, 70, 30);
    grad.addColorStop(0, '#e9eef5');
    grad.addColorStop(0.6, '#9fb0c8');
    grad.addColorStop(1, '#5c74a0');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(66, 72, 28, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 40px Arial, Helvetica, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('IND', 66, 160);

    // Registration number, condensed and bold like the HSRP typeface.
    g.fillStyle = electric ? '#f7f7f2' : '#121212';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 150px "Arial Narrow", Arial, Helvetica, sans-serif';
    const x = 112 + (w - 112) / 2;
    const measured = g.measureText(text).width;
    const maxW = w - 112 - 70;
    const sx = Math.min(1, maxW / measured) * 0.92;
    g.save();
    g.translate(x, h / 2 + 6);
    g.scale(sx, 1);
    g.fillText(text, 0, 0);
    g.restore();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** A plate on a thin black backing. `facing` = +1 for the rear (+Z), −1 for the front. */
export function plateMesh(texture: THREE.Texture, facing: 1 | -1): { mesh: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const face = new THREE.PlaneGeometry(0.52, 0.11);
  const back = new THREE.BoxGeometry(0.535, 0.125, 0.012);
  const faceMat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.35, metalness: 0.1 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.6 });
  const f = new THREE.Mesh(face, faceMat);
  f.position.z = 0.0065;
  group.add(new THREE.Mesh(back, backMat), f);
  if (facing === -1) group.rotation.y = Math.PI;
  return {
    mesh: group,
    dispose: () => {
      face.dispose();
      back.dispose();
      faceMat.dispose();
      backMat.dispose();
    },
  };
}
