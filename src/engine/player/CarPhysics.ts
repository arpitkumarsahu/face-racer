import { ROAD, type CarSpec } from '../../config';
import type { Controls } from '../core/Input';
import type { RoadPath, RoadSample } from '../world/RoadGenerator';
import { newSample } from '../world/RoadGenerator';
import { clamp } from '../utils/math';

/**
 * Arcade car physics in "road space":
 *   s   = distance along the road (m)
 *   x   = sideways offset from the centre line (m, + = right)
 *   yaw = car heading relative to the road (rad, + = pointing right)
 * Working in road space makes an endless, curvy, hilly road cheap and
 * stable: the road can never "slide out" from under the car.
 */
export interface CarState {
  s: number;
  x: number;
  yaw: number;
  /** Forward speed (m/s). */
  v: number;
  /** Front wheel angle (rad), for visuals. */
  steerAngle: number;
  /** Longitudinal acceleration this step (m/s²), for body pitch. */
  accel: number;
  /** Total wheel rotation (rad), for visuals. */
  wheelSpin: number;
}

export interface StepEvents {
  offRoad: boolean;
  /** 0..1 impact strength this step (wall scrape, rough ground). */
  bump: number;
}

const MAX_YAW = 0.5;

export class CarPhysics {
  readonly state: CarState = blank();
  readonly prev: CarState = blank();
  readonly events: StepEvents = { offRoad: false, bump: 0 };
  private readonly road$: RoadSample = newSample();

  constructor(public spec: CarSpec) {}

  reset(s = 0, x = -2, v = 0) {
    Object.assign(this.state, blank(), { s, x, v });
    Object.assign(this.prev, this.state);
  }

  step(dt: number, c: Controls, road: RoadPath) {
    Object.assign(this.prev, this.state);
    const st = this.state;
    const spec = this.spec;
    const rs = road.sample(st.s, this.road$);
    const k = rs.curvature;

    // Surface
    const offRoad = Math.abs(st.x) > ROAD.halfWidth + 0.5;
    const vmax = offRoad ? spec.maxSpeed * 0.55 : spec.maxSpeed;

    // Longitudinal
    const ratio = st.v / vmax;
    // Electric motors pull hard right up to top speed; engines fade.
    const curve = spec.electric ? 1 - Math.pow(ratio, 4) : 1 - ratio * ratio;
    let a = c.throttle * spec.accel * Math.max(0, curve);
    a -= 0.25 + 0.0004 * st.v * st.v; // rolling + air drag
    a -= Math.sign(st.v) * 9.81 * rs.slope * 0.6; // hills, softened
    if (offRoad) a -= 3.2 * Math.min(1, st.v / 5);
    if (st.v > vmax) a -= 6; // just left the asphalt: scrub speed
    a -= c.brake * spec.brake;
    const v0 = st.v;
    st.v = Math.max(0, st.v + a * dt);
    st.accel = (st.v - v0) / dt;

    // Steering: lock shrinks with speed so high speed stays calm.
    const lock = spec.steerLock / (1 + st.v * 0.26);
    st.steerAngle = c.steer * lock;
    const yawRate = (st.v * Math.tan(st.steerAngle)) / spec.wheelbase;

    // Advance along the road (curvature-aware).
    const denom = Math.max(0.3, 1 - k * st.x);
    const ds = (st.v * Math.cos(st.yaw) * dt) / denom;
    st.s += ds;
    st.x += st.v * Math.sin(st.yaw) * dt;
    st.yaw += yawRate * dt - k * ds;

    // Gentle straightening when the player isn't steering.
    if (Math.abs(c.steer) < 0.15) st.yaw -= st.yaw * spec.assist * Math.min(1, st.v / 8) * dt;
    st.yaw = clamp(st.yaw, -MAX_YAW, MAX_YAW);

    // Verge wall
    let bump = 0;
    if (Math.abs(st.x) > ROAD.wallOffset) {
      const side = Math.sign(st.x);
      st.x = side * ROAD.wallOffset;
      if (Math.sign(st.yaw) === side) {
        bump = clamp(Math.abs(st.yaw) * st.v / 12, 0.15, 1);
        st.yaw *= -0.3;
        st.v *= 0.8;
      }
    }
    if (offRoad) bump = Math.max(bump, Math.min(0.12, st.v / 300));

    st.wheelSpin += (st.v * dt) / spec.wheelRadius;
    this.events.offRoad = offRoad;
    this.events.bump = bump;
  }
}

function blank(): CarState {
  return { s: 0, x: 0, yaw: 0, v: 0, steerAngle: 0, accel: 0, wheelSpin: 0 };
}

/** Simple driver for the menu backdrop: holds the left lane at a cruise. */
export function autopilot(state: CarState, road: RoadPath, out: Controls, sample: RoadSample) {
  road.sample(state.s + 12, sample);
  const targetX = -2; // India drives on the left
  const lookYaw = Math.atan2(targetX - state.x, 16);
  // Feed-forward: the steering angle this bend needs, as a fraction of lock.
  const lock = 0.55 / (1 + state.v * 0.26);
  const ff = Math.atan(sample.curvature * 2.5) / lock;
  out.steer = clamp((lookYaw - state.yaw) * 3 + ff, -1, 1);
  out.throttle = state.v < 19 ? 1 : 0.12;
  out.brake = 0;
  out.horn = false;
}
