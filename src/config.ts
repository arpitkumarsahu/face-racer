/** Tunable constants. Change values here, not inside engine code. */

export const SIM = {
  /** Fixed simulation rate (Hz). Rendering runs at the display rate. */
  hz: 60,
  /** Max simulation steps per frame, so a long hitch can't spiral. */
  maxSubSteps: 5,
  /** How often the engine publishes HUD values to the store (ms). */
  hudIntervalMs: 100,
} as const;

export const ROAD = {
  /** Distance between centerline samples (m). */
  step: 2,
  /** Length of one world chunk (m). Must be a multiple of `step`. */
  chunkLength: 100,
  /** Chunks kept behind / ahead of the car. */
  chunksBehind: 1,
  chunksAhead: 6,
  /** Asphalt half width (m). Two lanes of 4 m each. */
  halfWidth: 4,
  /** Edge of the flat, drivable verge (m from center). */
  vergeEdge: 10,
  /** Hard limit for the car's lateral offset (m). */
  wallOffset: 9,
  /** Terrain extends this far either side of the road (m). */
  terrainExtent: 170,
  /** Straight, flat run-up at the start of every world (m). */
  runUp: 160,
} as const;

export interface CarSpec {
  name: string;
  /** Top speed on asphalt (m/s). */
  maxSpeed: number;
  /** Peak acceleration from standstill (m/s²). */
  accel: number;
  /** Braking deceleration (m/s²). */
  brake: number;
  /** Steering lock at walking pace (rad). */
  steerLock: number;
  /** Wheelbase used for the yaw-rate model (m). */
  wheelbase: number;
  /** 0..1, how strongly the car straightens itself along the road. */
  assist: number;
  bodyColor: number;
}

export const CARS: Record<string, CarSpec> = {
  coupe: {
    name: 'Coupe',
    maxSpeed: 52, // ≈ 187 km/h
    accel: 9.5,
    brake: 20,
    steerLock: 0.55,
    wheelbase: 2.5,
    assist: 2.0,
    bodyColor: 0x1d4f9e,
  },
};

export const CAMERA = {
  distance: 5.6,
  height: 1.55,
  lookAhead: 6,
  lookHeight: 0.85,
  followSharpness: 6,
  baseFov: 58,
  speedFov: 14,
  portraitFovBoost: 18,
  near: 0.1,
  far: 2000,
} as const;

/** Exponential haze: denser = shorter view distance. */
export const FOG = { density: 0.0034 } as const;

/** Sun direction measured from the sky photo, so shadows match it. */
export const SUN = { direction: [0.573, 0.724, 0.383] as const, intensity: 3.2, color: 0xfff1dc } as const;

export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: number;
  /** MSAA samples on the post-processing target (0 = off). */
  msaa: number;
  bloom: boolean;
  /** Fraction of trees/houses/rocks spawned. */
  propDensity: number;
  /** Fraction of roadside grass clumps spawned (0 = none). */
  grassDensity: number;
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  low: { pixelRatioCap: 1, shadows: true, shadowMapSize: 1024, msaa: 0, bloom: false, propDensity: 0.55, grassDensity: 0 },
  medium: { pixelRatioCap: 1.5, shadows: true, shadowMapSize: 2048, msaa: 2, bloom: true, propDensity: 0.8, grassDensity: 0.45 },
  high: { pixelRatioCap: 2, shadows: true, shadowMapSize: 4096, msaa: 4, bloom: true, propDensity: 1, grassDensity: 1 },
};

/** FPS watchdog: step quality down when FPS stays below target. */
export const WATCHDOG = {
  sampleSeconds: 3,
  /** Average FPS below which we drop one level. */
  minFps: { high: 50, medium: 40, low: 0 } as Record<QualityLevel, number>,
  /** Ignore the first seconds after a (re)start while shaders compile. */
  warmupSeconds: 4,
} as const;
