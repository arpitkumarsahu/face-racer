import { useGameStore, type QualitySetting } from '../../store/gameStore';
import { ControlsHint } from '../components/Controls';

const OPTIONS: { value: QualitySetting; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export function PauseMenu() {
  const { resume, restart, quitToMenu, setQuality } = useGameStore.getState();
  const quality = useGameStore((s) => s.quality);
  const active = useGameStore((s) => s.activeQuality);
  const inputMode = useGameStore((s) => s.device.inputMode);
  const sound = useGameStore((s) => s.sound);
  const { setVolume, toggleMute } = useGameStore.getState();

  return (
    <div className="screen pause" role="dialog" aria-labelledby="pause-title">
      <div className="panel">
        <h2 id="pause-title">Paused</h2>
        <div className="stack">
          <button className="btn primary" onClick={resume} autoFocus>
            Resume
          </button>
          <button className="btn" onClick={restart}>
            Restart on a new road
          </button>
          <button className="btn ghost" onClick={quitToMenu}>
            Main menu
          </button>
        </div>

        <fieldset className="setting">
          <legend>Graphics</legend>
          <div className="segmented" role="radiogroup">
            {OPTIONS.map((o) => (
              <button
                key={o.value}
                role="radio"
                aria-checked={quality === o.value}
                className={quality === o.value ? 'on' : ''}
                onClick={() => setQuality(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="hint">
            {quality === 'auto' ? `Auto picked ${cap(active)} for this device. It steps down if the game slows.` : `Fixed at ${cap(active)}.`}
          </p>
        </fieldset>

        <fieldset className="setting">
          <legend>Sound</legend>
          {(['master', 'engine', 'effects', 'ambience'] as const).map((key) => (
            <label key={key} className="slider" htmlFor={`vol-${key}`}>
              <span>{LABELS[key]}</span>
              <input
                id={`vol-${key}`}
                type="range"
                min={0}
                max={100}
                value={Math.round(sound[key] * 100)}
                onChange={(e) => setVolume(key, Number(e.target.value) / 100)}
              />
              <output htmlFor={`vol-${key}`}>{Math.round(sound[key] * 100)}</output>
            </label>
          ))}
          <button className="btn ghost small" onClick={toggleMute} aria-pressed={sound.muted}>
            {sound.muted ? 'Turn sound on' : 'Mute all sound'}
          </button>
        </fieldset>

        <ControlsHint mode={inputMode} />
        {inputMode === 'keyboard' && <p className="hint">Press <kbd>`</kbd> to show performance stats.</p>}
      </div>
    </div>
  );
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const LABELS = { master: 'Master', engine: 'Engine', effects: 'Road and effects', ambience: 'Countryside' } as const;
