/**
 * Electric drivetrain, synthesised.
 * - Motor whine: a few slightly inharmonic tones whose pitch climbs with
 *   road speed (single-speed reduction gear, so no shifts).
 * - Inverter shimmer: a faint high tone under acceleration.
 * - Regen hum: lifting off gives a softer, lower whine.
 * - Pedestrian warning (AVAS): below 20 km/h Indian EVs must emit a
 *   gentle tone so people hear them coming.
 */
export class EvSound {
  readonly output: GainNode;
  private readonly motor: OscillatorNode[] = [];
  private readonly motorGain: GainNode;
  private readonly motorFilter: BiquadFilterNode;
  private readonly inverter: OscillatorNode;
  private readonly inverterGain: GainNode;
  private readonly hum: OscillatorNode;
  private readonly humGain: GainNode;
  private readonly avas: OscillatorNode[] = [];
  private readonly avasGain: GainNode;

  constructor(private readonly ctx: AudioContext, out: AudioNode) {
    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(out);

    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'bandpass';
    this.motorFilter.Q.value = 0.7;
    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorFilter.connect(this.motorGain).connect(this.output);
    for (const [type, amp] of [['sine', 1], ['sine', 0.45], ['triangle', 0.25]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      const g = ctx.createGain();
      g.gain.value = amp;
      o.connect(g).connect(this.motorFilter);
      o.start();
      this.motor.push(o);
    }

    this.inverter = ctx.createOscillator();
    this.inverter.type = 'sine';
    this.inverterGain = ctx.createGain();
    this.inverterGain.gain.value = 0;
    this.inverter.connect(this.inverterGain).connect(this.output);
    this.inverter.start();

    this.hum = ctx.createOscillator();
    this.hum.type = 'sine';
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    this.hum.connect(this.humGain).connect(this.output);
    this.hum.start();

    this.avasGain = ctx.createGain();
    this.avasGain.gain.value = 0;
    const avasFilter = ctx.createBiquadFilter();
    avasFilter.type = 'lowpass';
    avasFilter.frequency.value = 1400;
    avasFilter.connect(this.avasGain).connect(this.output);
    for (const f of [392, 588]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.connect(avasFilter);
      o.start();
      this.avas.push(o);
    }
  }

  update(speed: number, load: number, volume: number) {
    const t = this.ctx.currentTime;
    const k = 0.04;
    const kmh = speed * 3.6;
    const moving = Math.min(1, speed / 3);
    const f = 55 + speed * 48; // ≈ 2.3 kHz at 170 km/h
    const ratios = [1, 2.03, 0.5];
    this.motor.forEach((o, i) => o.frequency.setTargetAtTime(f * ratios[i], t, k));
    this.motorFilter.frequency.setTargetAtTime(f * 1.3, t, k);
    // Drive whine under power, a quieter regen whine when coasting.
    const drive = 0.05 + load * 0.16;
    const regen = (1 - load) * 0.045;
    this.motorGain.gain.setTargetAtTime(volume * moving * (drive + regen) * (0.6 + 0.4 * Math.min(1, speed / 25)), t, k);
    this.inverter.frequency.setTargetAtTime(7800 + speed * 20, t, k);
    this.inverterGain.gain.setTargetAtTime(volume * load * moving * 0.008, t, k);
    this.hum.frequency.setTargetAtTime(48 + speed * 2.2, t, k);
    this.humGain.gain.setTargetAtTime(volume * (0.03 + load * 0.05) * moving, t, k);
    // Pedestrian warning tone, fading out by 20 km/h, gently pulsing.
    const avas = kmh < 20 ? (1 - kmh / 20) * Math.min(1, kmh / 1.5 + 0.25) : 0;
    const pulse = 0.75 + 0.25 * Math.sin(t * 5.5);
    this.avasGain.gain.setTargetAtTime(volume * avas * pulse * 0.05, t, 0.08);
    this.avas[0].frequency.setTargetAtTime(392 + kmh * 6, t, k);
    this.avas[1].frequency.setTargetAtTime(588 + kmh * 9, t, k);
    this.output.gain.setTargetAtTime(1, t, 0.1);
  }

  silence() {
    this.output.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }
}
