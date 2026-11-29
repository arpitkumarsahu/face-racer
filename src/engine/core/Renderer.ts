import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FOG, QUALITY, SUN, type QualityLevel } from '../../config';
import type { GameAssets } from './Assets';

/** Horizon colour sampled from the sky photo, so distant land fades into it. */
export const HORIZON = new THREE.Color().setRGB(150 / 255, 156 / 255, 171 / 255, THREE.SRGBColorSpace);

/**
 * Renderer, scene, image-based lighting from the sky photo, sun with
 * soft shadows, distance haze and post-processing (MSAA, bloom,
 * vignette, filmic tone mapping). Quality presets change it live.
 */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private renderPass!: RenderPass;
  private camera: THREE.Camera = new THREE.PerspectiveCamera();
  private readonly sunDir = new THREE.Vector3(...SUN.direction).normalize();
  private size = new THREE.Vector2(1, 1);
  level: QualityLevel;

  constructor(canvas: HTMLCanvasElement, level: QualityLevel) {
    this.level = level;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;

    this.scene.fog = new THREE.FogExp2(HORIZON.clone(), FOG.density);
    this.scene.background = HORIZON.clone();

    this.sun = new THREE.DirectionalLight(SUN.color, SUN.intensity);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -38;
    sc.right = sc.top = 38;
    sc.near = 1;
    sc.far = 320;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun, this.sun.target);
    // A little fill so shadowed sides never go fully black.
    this.scene.add(new THREE.HemisphereLight(0xbcd3ff, 0x5b5a3a, 0.35));

    this.buildComposer();
    this.applyQuality(level);
  }

  get anisotropy() {
    return Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
  }

  /** Install the sky photo as background and as the source of reflections. */
  setSky(assets: GameAssets) {
    this.scene.background = assets.skyBackground;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 64, 32), new THREE.MeshBasicMaterial({ map: assets.skyHdr, side: THREE.BackSide }));
    // Replace the photo's mirrored lower half with sunlit ground, so the
    // car's lower body reflects earth instead of more sky.
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(49, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.11, 0.105, 0.07) }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.5;
    env.add(dome, ground);
    this.scene.environment = pmrem.fromScene(env, 0.02).texture;
    this.scene.environmentIntensity = 0.85;
    pmrem.dispose();
    dome.geometry.dispose();
    (dome.material as THREE.Material).dispose();
    ground.geometry.dispose();
    (ground.material as THREE.Material).dispose();
  }

  applyQuality(level: QualityLevel) {
    this.level = level;
    const q = QUALITY[level];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatioCap));
    this.renderer.shadowMap.enabled = q.shadows;
    this.sun.castShadow = q.shadows;
    if (this.sun.shadow.mapSize.x !== q.shadowMapSize) {
      this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.buildComposer();
    this.setSize(this.size.x, this.size.y);
    // Materials must recompile when shadows toggle.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) (Array.isArray(m) ? m : [m]).forEach((mm) => (mm.needsUpdate = true));
    });
  }

  setSize(w: number, h: number) {
    this.size.set(w, h);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  /** Keep the sun's shadow box centred on the car. */
  follow(focus: THREE.Vector3) {
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 150);
  }

  render(camera: THREE.Camera, dt: number) {
    this.renderer.info.reset();
    if (camera !== this.camera) {
      this.camera = camera;
      this.renderPass.camera = camera;
    }
    this.composer.render(dt);
  }

  private buildComposer() {
    const q = QUALITY[this.level];
    this.composer?.dispose();
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new EffectComposer(this.renderer, target);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.18, 0.3, 1.8);
    this.bloom.enabled = q.bloom;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new ShaderPass(VignetteShader));
    this.composer.addPass(new OutputPass());
  }
}

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, strength: { value: 0.28 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float strength;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float v = 1.0 - strength * smoothstep(0.25, 0.75, dot(d, d) * 2.0);
      gl_FragColor = vec4(c.rgb * v, c.a);
    }`,
};
