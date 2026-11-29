import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/gameStore';

export function HUD() {
  const hud = useGameStore((s) => s.hud);
  const pause = useGameStore((s) => s.pause);
  const inputMode = useGameStore((s) => s.device.inputMode);
  const runId = useGameStore((s) => s.runId);
  const muted = useGameStore((s) => s.sound.muted);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const [showTip, setShowTip] = useState(true);

  useEffect(() => {
    setShowTip(true);
    const t = setTimeout(() => setShowTip(false), 6000);
    return () => clearTimeout(t);
  }, [runId]);

  const km = hud.distanceM / 1000;

  return (
    <div className={`hud ${inputMode === 'touch' ? 'touch' : ''}`}>
      <div className="hud-distance">
        <span className="label">Distance</span>
        <span className="value">{km < 10 ? km.toFixed(2) : km.toFixed(1)}<small> km</small></span>
      </div>

      <button className="hud-mute" onClick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Mute sound'} aria-pressed={muted}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
          {muted ? (
            <path d="m16 9 5 6m0-6-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          ) : (
            <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          )}
        </svg>
      </button>

      <button className="hud-pause" onClick={pause} aria-label="Pause">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
          <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
        </svg>
      </button>

      <div className="hud-speed" aria-live="off">
        <div className="gear" aria-label={`Gear ${hud.gear}`}>
          <span className="label">Gear</span>
          <span className="g">{hud.gear}</span>
        </div>
        <div className="readout">
          <span className="value">{hud.speedKmh}</span>
          <span className="unit">km/h</span>
        </div>
        <div className={`revs ${hud.rpm > 0.9 ? 'red' : ''}`} aria-hidden="true">
          <div style={{ width: `${Math.round(hud.rpm * 100)}%` }} />
        </div>
      </div>

      {hud.offRoad && <div className="hud-chip">Off the road: you'll lose speed</div>}
      {showTip && !hud.offRoad && (
        <div className="hud-tip">
          {inputMode === 'touch' ? 'Hold the left or right side of the screen to steer. AUTO is driving.' : 'Hold W or ↑ to speed up. Steer with A/D or ←/→. H for horn, M to mute.'}
        </div>
      )}
    </div>
  );
}
