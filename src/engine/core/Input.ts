import { approach } from '../utils/math';

/**
 * Turns keyboard, touch (and later gamepad) into one set of controls.
 * The React touch buttons call `setTouch`; the engine reads `controls`.
 */

export type TouchButton = 'left' | 'right' | 'gas' | 'brake' | 'horn';

export interface Controls {
  /** -1 (left) .. 1 (right), smoothed. */
  steer: number;
  /** 0..1 */
  throttle: number;
  /** 0..1 */
  brake: number;
  horn: boolean;
}

const KEYMAP: Record<string, 'left' | 'right' | 'up' | 'down' | 'horn'> = {
  KeyH: 'horn',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
};

class InputManager {
  readonly controls: Controls = { steer: 0, throttle: 0, brake: 0, horn: false };

  private keys = new Set<string>();
  private touch = new Set<TouchButton>();
  private listeners: { pause: Array<() => void>; debug: Array<() => void>; mute: Array<() => void>; gesture: Array<() => void> } = {
    pause: [],
    debug: [],
    mute: [],
    gesture: [],
  };
  private attached = false;
  /** Mobile auto-drive: full throttle unless braking. */
  private autoThrottle = false;

  setAuto(on: boolean) {
    this.autoThrottle = on;
  }

  attach() {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    // Browsers only allow audio after a user gesture.
    const gesture = () => this.listeners.gesture.forEach((fn) => fn());
    window.addEventListener('pointerdown', gesture, true);
    window.addEventListener('keydown', gesture, true);
    window.addEventListener('touchend', gesture, true);
  }

  onGesture(fn: () => void) {
    this.listeners.gesture.push(fn);
  }

  onMuteToggle(fn: () => void) {
    this.listeners.mute.push(fn);
  }

  onPause(fn: () => void) {
    this.listeners.pause.push(fn);
  }

  onDebugToggle(fn: () => void) {
    this.listeners.debug.push(fn);
  }

  setTouch(button: TouchButton, pressed: boolean) {
    if (pressed) this.touch.add(button);
    else this.touch.delete(button);
  }

  clear = () => {
    this.keys.clear();
    this.touch.clear();
  };

  /** Called once per simulation step. */
  update(dt: number) {
    const left = this.keys.has('left') || this.touch.has('left');
    const right = this.keys.has('right') || this.touch.has('right');
    const target = (right ? 1 : 0) - (left ? 1 : 0);

    // Digital input → smooth analog steer. Returning to center is
    // faster than turning in, which feels more responsive.
    const c = this.controls;
    const returning = target === 0 || Math.sign(target) !== Math.sign(c.steer);
    c.steer = approach(c.steer, target, (returning ? 6 : 3) * dt);

    const down = this.keys.has('down') || this.touch.has('brake');
    const up = this.keys.has('up') || this.touch.has('gas') || (this.autoThrottle && !down);
    c.throttle = approach(c.throttle, up ? 1 : 0, 6 * dt);
    c.brake = down ? 1 : 0;
    c.horn = this.keys.has('horn') || this.touch.has('horn');
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const action = KEYMAP[e.code];
    if (action) {
      this.keys.add(action);
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyP') this.listeners.pause.forEach((fn) => fn());
    if (e.code === 'KeyM') this.listeners.mute.forEach((fn) => fn());
    if (e.code === 'Backquote' || e.code === 'F3') {
      e.preventDefault();
      this.listeners.debug.forEach((fn) => fn());
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const action = KEYMAP[e.code];
    if (action) this.keys.delete(action);
  };
}

export const Input = new InputManager();
