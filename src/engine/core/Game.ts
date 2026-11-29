import * as THREE from 'three';
import { VEHICLES, QUALITY, ROAD, SIM, WATCHDOG, type QualityLevel } from '../../config';
import { useGameStore, type Screen } from '../../store/gameStore';
import { ChunkManager, roadCrown } from '../world/ChunkManager';
import { createMaterials, wind } from '../world/Materials';
import { loadAssets } from './Assets';
import { AudioManager } from '../audio/AudioManager';
import { ENGINE, Gearbox } from '../player/Gearbox';
import { newSample } from '../world/RoadGenerator';
import { Car } from '../player/Car';
import { CarPhysics, autopilot, type CarState } from '../player/CarPhysics';
import { CameraRig } from './CameraRig';
import { DeviceProfile } from './DeviceProfile';
import { Input, type Controls } from './Input';
import { Renderer } from './Renderer';
import { randomSeed } from '../utils/SeededRandom';
import { smoothstep } from '../utils/math';

const LEVELS: QualityLevel[] = ['low', 'medium', 'high'];

/**
 * Owns the engine: fixed-timestep loop, game states, world, car,
 * camera and renderer. Talks to React only through the store.
 */
export class Game {
  private readonly device = new DeviceProfile();
  private readonly gfx: Renderer;
  private readonly rig: CameraRig;
  private world!: ChunkManager;
  private readonly physics = new CarPhysics(VEHICLES.coupe);
  private car = new Car(VEHICLES.coupe);
  private readonly gearbox = new Gearbox();
  private readonly audio = new AudioManager();
  private ready = false;

  private screen: Screen = 'menu';
  private accumulator = 0;
  private lastTime = 0;
  private time = 0;
  private runStartS = 0;
  private rumble = 0;
  private pausedFrameDrawn = false;

  private readonly autoControls: Controls = { steer: 0, throttle: 0, brake: 0, horn: false };
  /** What actually reaches the wheels after the gearbox. */
  private readonly driven: Controls = { steer: 0, throttle: 0, brake: 0, horn: false };
  private throttleIn = 0;
  private readonly lerped: CarState = { s: 0, x: 0, yaw: 0, v: 0, steerAngle: 0, accel: 0, wheelSpin: 0 };
  private readonly sample = newSample();
  private readonly carPos = new THREE.Vector3();

  // Stats
  private lastHud = 0;
  private lastDebug = 0;
  private frames = 0;
  private fpsWindowStart = 0;
  private fps = 60;
  private watchdogFrames = 0;
  private watchdogStart = 0;
  private warmupUntil = 0;

  constructor(canvas: HTMLCanvasElement) {
    const store = useGameStore.getState();
    const level = store.quality === 'auto' ? this.device.initialQuality : store.quality;
    this.gfx = new Renderer(canvas, level);
    this.rig = new CameraRig(window.innerWidth / window.innerHeight);
    useGameStore.setState({ activeQuality: level, debug: { ...store.debug, gpu: this.device.gpu } });
    this.resize();
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibility);

    Input.attach();
    Input.onPause(() => {
      const s = useGameStore.getState();
      if (s.screen === 'playing') s.pause();
      else if (s.screen === 'paused') s.resume();
    });
    Input.onDebugToggle(() => useGameStore.getState().toggleDebug());
    Input.onMuteToggle(() => useGameStore.getState().toggleMute());
    // Sound can only start after the player touches or presses something.
    Input.onGesture(() => {
      this.audio.unlock();
      this.audio.setVolumes(useGameStore.getState().sound);
    });
    this.gearbox.onShift = () => {
      if (!this.physics.spec.electric) this.audio.shift();
    };

    // Dev-only handle for automated play-testing; stripped from production builds.
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__faceRacer = {
        car: this.physics.state,
        curvature: () => this.world.road.sample(this.physics.state.s, newSample()).curvature,
        gearbox: this.gearbox,
        scene: this.gfx.scene,
        audioLevel: () => this.audio.level(),
      };
    }

    useGameStore.subscribe((state, prev) => {
      if (!this.ready) return;
      if (state.runId !== prev.runId) this.newWorld(state.screen === 'playing');
      if (state.screen !== prev.screen) this.onScreen(state.screen, prev.screen);
      if (state.quality !== prev.quality) this.onQualitySetting(state.quality);
      if (state.sound !== prev.sound) this.audio.setVolumes(state.sound);
      if (state.vehicle !== prev.vehicle) this.setVehicle(state.vehicle);
      if (state.autoDrive !== prev.autoDrive || state.device.inputMode !== prev.device.inputMode) this.syncAutoDrive();
    });
  }

  /** Download textures and the sky, build the world, then start the loop. */
  async start() {
    const assets = await loadAssets((p) => useGameStore.setState({ loadProgress: p }), this.gfx.anisotropy);
    this.gfx.setSky(assets);
    const mats = createMaterials(assets);
    this.world = new ChunkManager(mats, () => {
      const q = QUALITY[this.gfx.level];
      return { props: q.propDensity, grass: q.grassDensity };
    });
    this.gfx.scene.add(this.world.group);
    this.setVehicle(useGameStore.getState().vehicle, true);
    this.newWorld(false);
    // Compile every shader up front so the first frames don't stutter.
    this.present(0, 1);
    await this.gfx.renderer.compileAsync(this.gfx.scene, this.rig.camera);
    this.ready = true;
    this.syncAutoDrive();
    useGameStore.setState({ ready: true, loadProgress: 1 });
    this.lastTime = performance.now();
    this.fpsWindowStart = this.watchdogStart = this.lastTime;
    this.warmupUntil = this.lastTime + WATCHDOG.warmupSeconds * 1000;
    requestAnimationFrame(this.frame);
  }

  /** Auto-drive only applies while playing with touch controls. */
  private syncAutoDrive() {
    const s = useGameStore.getState();
    Input.setAuto(s.autoDrive && s.device.inputMode === 'touch');
  }

  /** Swap the car: model, handling, camera and sound. */
  private setVehicle(id: keyof typeof VEHICLES, first = false) {
    const spec = VEHICLES[id];
    if (!first) {
      this.gfx.scene.remove(this.car.root);
      this.car.dispose();
    }
    this.car = new Car(spec);
    this.gfx.scene.add(this.car.root);
    this.physics.spec = spec;
    this.gearbox.reset(this.physics.state.v);
    this.rig.setProfile(spec.camera);
  }

  private newWorld(playing: boolean) {
    this.world.reset(randomSeed());
    // Menu: cruise along in the left lane. Play: start at a standstill.
    this.physics.reset(0, -2, playing ? 0 : 15);
    this.gearbox.reset(this.physics.state.v);
    this.runStartS = 0;
    this.rig.snap();
    this.rig.setMode(playing ? 'chase' : 'orbit', true);
    Input.clear();
  }

  private onScreen(screen: Screen, prev: Screen) {
    this.screen = screen;
    if (screen === 'playing' && prev === 'menu') {
      // Take over the moving car straight from the menu: zero wait.
      this.runStartS = this.physics.state.s;
      this.rig.setMode('chase');
    }
    if (screen === 'menu') this.rig.setMode('orbit');
    if (screen !== 'playing') {
      Input.clear();
      this.audio.setHorn(false);
    }
    this.audio.setPaused(screen === 'paused');
    this.lastTime = performance.now();
  }

  private onQualitySetting(q: 'auto' | QualityLevel) {
    const level = q === 'auto' ? this.device.initialQuality : q;
    this.setLevel(level);
  }

  private setLevel(level: QualityLevel) {
    if (level === this.gfx.level) return;
    this.gfx.applyQuality(level);
    this.resize();
    this.warmupUntil = performance.now() + WATCHDOG.warmupSeconds * 1000;
    useGameStore.setState({ activeQuality: level });
  }

  private onVisibility = () => {
    if (document.hidden) useGameStore.getState().pause();
    // Silence the menu too when the tab is in the background.
    this.audio.setPaused(document.hidden || this.screen === 'paused');
  };

  private resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.gfx.setSize(w, h);
    this.rig.setAspect(w / h);
  };

  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const step = 1 / SIM.hz;

    if (this.screen !== 'paused') {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= step && steps < SIM.maxSubSteps) {
        this.simulate(step);
        this.accumulator -= step;
        steps++;
      }
      if (steps === SIM.maxSubSteps) this.accumulator = 0;
      this.time += dt;
    }

    // While paused the scene is frozen: draw it once, then stop rendering.
    if (this.screen !== 'paused' || !this.pausedFrameDrawn) {
      this.present(this.screen === 'paused' ? 0 : dt, this.screen === 'paused' ? 1 : this.accumulator / step);
      this.pausedFrameDrawn = this.screen === 'paused';
    }
    this.stats(now);
  };

  private simulate(dt: number) {
    let controls: Controls;
    if (this.screen === 'playing') {
      Input.update(dt);
      controls = Input.controls;
    } else {
      autopilot(this.physics.state, this.world.road, this.autoControls, this.sample);
      controls = this.autoControls;
    }
    // The gearbox turns the pedal into drive (cut briefly during shifts).
    this.throttleIn = controls.throttle;
    const electric = this.physics.spec.electric;
    this.gearbox.update(dt, this.physics.state.v, controls.throttle, controls.brake);
    Object.assign(this.driven, controls, { throttle: controls.throttle * (electric ? 1 : this.gearbox.drive) });
    this.physics.step(dt, this.driven, this.world.road);
    const ev = this.physics.events;
    if (ev.bump > 0.14) {
      this.rig.addTrauma(ev.bump * 0.6);
      if (ev.bump > 0.2) this.audio.impact(ev.bump);
    }
    this.rumble += ((ev.offRoad ? Math.min(1, this.physics.state.v / 15) : 0) - this.rumble) * 0.1;
  }

  /** Interpolate between the last two physics states and draw. */
  private present(dt: number, alpha: number) {
    const a = this.physics.prev;
    const b = this.physics.state;
    const l = this.lerped;
    l.s = a.s + (b.s - a.s) * alpha;
    l.x = a.x + (b.x - a.x) * alpha;
    l.yaw = a.yaw + (b.yaw - a.yaw) * alpha;
    l.v = a.v + (b.v - a.v) * alpha;
    l.steerAngle = a.steerAngle + (b.steerAngle - a.steerAngle) * alpha;
    l.accel = b.accel;
    l.wheelSpin = a.wheelSpin + (b.wheelSpin - a.wheelSpin) * alpha;

    this.world.update(l.s);
    const rs = this.world.road.sample(l.s, this.sample);
    // On the asphalt follow the road's crown; on the verge, the packed earth.
    const ax = Math.abs(l.x);
    const surface = ax <= ROAD.halfWidth + 0.25 ? roadCrown(l.x) + 0.015 : -0.04 - 0.06 * smoothstep(4.4, 6, ax);
    this.carPos.set(rs.x + Math.cos(rs.heading) * l.x, rs.y + surface, rs.z + Math.sin(rs.heading) * l.x);
    const worldYaw = rs.heading + l.yaw;
    const spec = this.physics.spec;

    this.car.update(dt, l, this.carPos, worldYaw, rs.slope, this.rumble, this.time);
    this.rig.update(dt, this.carPos, worldYaw, l.v, spec.maxSpeed, this.time);
    wind.value = this.time;
    if (dt > 0) this.updateAudio(l);
    this.gfx.follow(this.carPos);
    this.gfx.render(this.rig.camera, dt);
  }

  private updateAudio(l: CarState) {
    if (!this.audio.started) return;
    const spec = this.physics.spec;
    // Tyres squeal when cornering force or braking pushes past grip.
    const lateral = (l.v * l.v * Math.abs(Math.tan(l.steerAngle))) / spec.wheelbase;
    const cornering = Math.max(0, (lateral - 13) / 10);
    const braking = l.accel < -15 && l.v > 18 ? 0.35 : 0;
    this.audio.setHorn(this.screen === 'playing' && Input.controls.horn);
    this.audio.update({
      electric: spec.electric,
      rpm: this.gearbox.rpm,
      load: spec.electric ? this.throttleIn : Math.max(this.gearbox.load, this.throttleIn * 0.15),
      speed: l.v,
      offRoad: this.physics.events.offRoad,
      slip: Math.min(1, cornering + braking),
      village: this.world.isVillage(l.s),
      menu: this.screen === 'menu',
    });
  }

  private stats(now: number) {
    this.frames++;
    this.watchdogFrames++;
    if (now - this.fpsWindowStart >= 500) {
      this.fps = (this.frames * 1000) / (now - this.fpsWindowStart);
      this.frames = 0;
      this.fpsWindowStart = now;
    }

    const store = useGameStore.getState();
    if (this.screen === 'playing' && now - this.lastHud >= SIM.hudIntervalMs) {
      this.lastHud = now;
      const st = this.physics.state;
      const electric = this.physics.spec.electric;
      const hud = {
        gear: electric ? 'D' : String(this.gearbox.gear),
        rpm: electric
          ? Math.round(this.throttleIn * 50) / 50
          : Math.round(((this.gearbox.rpm - ENGINE.idle) / (ENGINE.redline - ENGINE.idle)) * 50) / 50,
        speedKmh: Math.round(st.v * 3.6),
        distanceM: Math.floor(st.s - this.runStartS),
        offRoad: this.physics.events.offRoad,
      };
      const h = store.hud;
      if (h.speedKmh !== hud.speedKmh || h.distanceM !== hud.distanceM || h.offRoad !== hud.offRoad || h.gear !== hud.gear || h.rpm !== hud.rpm) {
        useGameStore.setState({ hud });
      }
    }

    if (store.showDebug && now - this.lastDebug >= 500) {
      this.lastDebug = now;
      const info = this.gfx.renderer.info.render;
      useGameStore.setState({
        debug: {
          fps: Math.round(this.fps),
          drawCalls: info.calls,
          triangles: info.triangles,
          chunks: this.world.chunkCount,
          gpu: this.device.gpu,
        },
      });
    }

    // Auto quality: step down one level if FPS stays low.
    const windowMs = WATCHDOG.sampleSeconds * 1000;
    if (now - this.watchdogStart >= windowMs) {
      const avg = (this.watchdogFrames * 1000) / (now - this.watchdogStart);
      this.watchdogFrames = 0;
      this.watchdogStart = now;
      const level = this.gfx.level;
      const active = store.quality === 'auto' && this.screen !== 'paused' && !document.hidden && now > this.warmupUntil;
      if (active && avg < WATCHDOG.minFps[level]) {
        const next = LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)];
        this.setLevel(next);
      }
    }
  }
}
