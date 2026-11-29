import { create } from 'zustand';
import type { QualityLevel, VehicleId } from '../config';

/**
 * The only bridge between the game engine and the React UI.
 * - React calls actions (start, pause, settings).
 * - The engine publishes throttled HUD and debug values (~10×/s).
 * Never put per-frame values here.
 */

export type Screen = 'menu' | 'playing' | 'paused';
export type InputMode = 'keyboard' | 'touch' | 'gamepad';
export type QualitySetting = 'auto' | QualityLevel;

export interface HudState {
  /** '1'..'6', or 'D' for the electric car. */
  gear: string;
  /** 0..1 of the redline (engine) or of full power (electric). */
  rpm: number;
  speedKmh: number;
  distanceM: number;
  offRoad: boolean;
}

export interface DebugState {
  fps: number;
  drawCalls: number;
  triangles: number;
  chunks: number;
  gpu: string;
}

export interface SoundSettings {
  master: number;
  engine: number;
  effects: number;
  ambience: number;
  muted: boolean;
}

export interface DeviceState {
  isTouch: boolean;
  isPhone: boolean;
  inputMode: InputMode;
}

interface GameStore {
  screen: Screen;
  /** 0..1 while textures and the sky download. */
  loadProgress: number;
  /** True once the world is built and the car can be driven. */
  ready: boolean;
  /** Incremented to ask the engine for a fresh world. */
  runId: number;
  hud: HudState;
  debug: DebugState;
  showDebug: boolean;
  quality: QualitySetting;
  /** The level actually in use (auto may have stepped it down). */
  activeQuality: QualityLevel;
  device: DeviceState;
  sound: SoundSettings;
  vehicle: VehicleId;
  /** Touch screens: the car accelerates by itself. */
  autoDrive: boolean;

  start: () => void;
  pause: () => void;
  resume: () => void;
  restart: () => void;
  quitToMenu: () => void;
  setQuality: (q: QualitySetting) => void;
  toggleDebug: () => void;
  setVolume: (key: 'master' | 'engine' | 'effects' | 'ambience', value: number) => void;
  toggleMute: () => void;
  setVehicle: (v: VehicleId) => void;
  toggleAutoDrive: () => void;
}

export const useGameStore = create<GameStore>((set, get) => ({
  screen: 'menu',
  loadProgress: 0,
  ready: false,
  runId: 0,
  hud: { gear: '1', rpm: 0, speedKmh: 0, distanceM: 0, offRoad: false },
  debug: { fps: 0, drawCalls: 0, triangles: 0, chunks: 0, gpu: '' },
  showDebug: new URLSearchParams(location.search).has('debug'),
  quality: 'auto',
  activeQuality: 'high',
  device: { isTouch: false, isPhone: false, inputMode: 'keyboard' },
  sound: { master: 0.8, engine: 0.8, effects: 0.8, ambience: 0.6, muted: false },
  vehicle: 'coupe',
  autoDrive: true,

  start: () => {
    if (get().ready) set({ screen: 'playing' });
  },
  pause: () => {
    if (get().screen === 'playing') set({ screen: 'paused' });
  },
  resume: () => {
    if (get().screen === 'paused') set({ screen: 'playing' });
  },
  restart: () => set((s) => ({ screen: 'playing', runId: s.runId + 1 })),
  quitToMenu: () => set((s) => ({ screen: 'menu', runId: s.runId + 1 })),
  setQuality: (quality) => set({ quality }),
  toggleDebug: () => set((s) => ({ showDebug: !s.showDebug })),
  setVolume: (key, value) => set((s) => ({ sound: { ...s.sound, [key]: value } })),
  toggleMute: () => set((s) => ({ sound: { ...s.sound, muted: !s.sound.muted } })),
  toggleAutoDrive: () => set((s) => ({ autoDrive: !s.autoDrive })),
  setVehicle: (vehicle) => {
    if (get().screen === 'menu') set({ vehicle });
  },
}));
