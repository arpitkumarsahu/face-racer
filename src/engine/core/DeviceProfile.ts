import type { QualityLevel } from '../../config';
import { useGameStore, type InputMode } from '../../store/gameStore';

/**
 * Works out what kind of device the game is running on and keeps
 * the active input mode in sync with whatever the player last used.
 *
 * Capability checks only (pointer type, touch points, GPU string).
 * The user-agent string is unreliable: iPads report as desktops and
 * many laptops have touchscreens.
 */
export class DeviceProfile {
  readonly isTouch: boolean;
  readonly isPhone: boolean;
  readonly gpu: string;
  readonly initialQuality: QualityLevel;

  constructor() {
    const coarse = matchMedia('(pointer: coarse)').matches;
    const fine = matchMedia('(any-pointer: fine)').matches;
    this.isTouch = coarse || (navigator.maxTouchPoints > 0 && !fine);
    const shortSide = Math.min(screen.width, screen.height);
    this.isPhone = this.isTouch && shortSide < 600;
    this.gpu = readGpuString();
    this.initialQuality = pickQuality(this.gpu, this.isTouch, this.isPhone);

    useGameStore.setState({
      device: { isTouch: this.isTouch, isPhone: this.isPhone, inputMode: this.isTouch ? 'touch' : 'keyboard' },
      activeQuality: this.initialQuality,
    });

    // Switch control hints live to whatever was used last.
    window.addEventListener('keydown', () => this.setInputMode('keyboard'), { passive: true });
    window.addEventListener('touchstart', () => this.setInputMode('touch'), { passive: true });
    window.addEventListener('gamepadconnected', () => this.setInputMode('gamepad'));
  }

  private setInputMode(mode: InputMode) {
    const { device } = useGameStore.getState();
    if (device.inputMode !== mode) useGameStore.setState({ device: { ...device, inputMode: mode } });
  }
}

function readGpuString(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return 'no-webgl';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return String(name ?? 'unknown');
  } catch {
    return 'unknown';
  }
}

function pickQuality(gpu: string, isTouch: boolean, isPhone: boolean): QualityLevel {
  const g = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|no-webgl/.test(g)) return 'low';
  if (isPhone) {
    // Recent iPhones and Adreno 6xx/7xx/8xx handle Medium well.
    if (/apple/.test(g) || /adreno.*\b[6-9]\d\d\b/.test(g) || /immortalis|mali-g7\d{2}/.test(g)) return 'medium';
    return 'low';
  }
  if (isTouch) return 'medium'; // tablets
  if (/intel/.test(g) && !/arc/.test(g)) return 'medium'; // integrated laptop GPUs
  return 'high';
}
