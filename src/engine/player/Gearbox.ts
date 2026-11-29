import { approach, clamp } from '../utils/math';

/**
 * Six-speed automatic. Turns road speed into engine RPM, shifts up near
 * the redline and down when the revs drop, and cuts drive for a moment
 * during each shift (which you feel and hear).
 */

export const ENGINE = { idle: 850, redline: 7200, shiftUp: 6800, shiftDown: 2900 } as const;

/** Road speed (m/s) at the redline in each gear. */
const GEAR_TOP = [15, 23.5, 31.5, 39, 46, 54];
const SHIFT_TIME = 0.17;

export class Gearbox {
  gear = 1;
  rpm: number = ENGINE.idle;
  /** 0..1 multiplier on engine drive (0 while shifting). */
  drive = 1;
  /** Engine load for the sound: how hard it is working. */
  load = 0;
  /** Seconds left in the current shift. */
  private shifting = 0;
  private pendingGear = 1;
  /** Fires once per completed up- or downshift. */
  onShift?: (up: boolean) => void;

  reset(speed = 0) {
    this.gear = 1;
    while (this.gear < GEAR_TOP.length && speed > GEAR_TOP[this.gear - 1] * 0.8) this.gear++;
    this.pendingGear = this.gear;
    this.shifting = 0;
    this.rpm = this.rpmFor(speed, this.gear, 0);
  }

  update(dt: number, speed: number, throttle: number, brake: number) {
    if (this.shifting > 0) {
      this.shifting -= dt;
      if (this.shifting <= 0) {
        const up = this.pendingGear > this.gear;
        this.gear = this.pendingGear;
        this.onShift?.(up);
      }
    } else {
      const rpm = this.rpmFor(speed, this.gear, throttle);
      const upAt = throttle > 0.6 ? ENGINE.shiftUp : 5200;
      if (rpm > upAt && this.gear < GEAR_TOP.length) this.startShift(this.gear + 1);
      else if (this.gear > 1 && (rpm < ENGINE.shiftDown || (brake > 0 && rpm < 4200))) this.startShift(this.gear - 1);
    }

    this.drive = this.shifting > 0 ? 0.15 : 1;
    const target = this.shifting > 0
      // Revs fall (upshift) or blip (downshift) during the shift.
      ? this.rpmFor(speed, this.pendingGear, throttle) * (this.pendingGear > this.gear ? 1 : 1.04)
      : this.rpmFor(speed, this.gear, throttle);
    this.rpm = approach(this.rpm, target, (this.shifting > 0 ? 26000 : 14000) * dt);
    const wantLoad = this.shifting > 0 ? 0.05 : throttle;
    this.load = approach(this.load, wantLoad, 6 * dt);
  }

  private startShift(to: number) {
    this.pendingGear = to;
    this.shifting = SHIFT_TIME;
  }

  private rpmFor(speed: number, gear: number, throttle: number): number {
    const wheel = ENGINE.idle + (speed / GEAR_TOP[gear - 1]) * (ENGINE.redline - ENGINE.idle);
    // Clutch slip pulling away: revs rise with throttle before the car moves.
    const slip = gear === 1 && speed < 7 ? ENGINE.idle + throttle * 2600 * (1 - speed / 7) : 0;
    return clamp(Math.max(wheel, slip), ENGINE.idle, ENGINE.redline);
  }
}
