import { useEffect } from 'react';
import { useGameStore } from '../../store/gameStore';
import { VEHICLES, type VehicleId } from '../../config';
import { ControlsHint } from '../components/Controls';

export function StartScreen() {
  const start = useGameStore((s) => s.start);
  const inputMode = useGameStore((s) => s.device.inputMode);
  const ready = useGameStore((s) => s.ready);
  const progress = useGameStore((s) => s.loadProgress);
  const vehicle = useGameStore((s) => s.vehicle);
  const setVehicle = useGameStore((s) => s.setVehicle);

  // Enter or Space starts driving.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        start();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [start]);

  return (
    <div className={`screen menu ${ready ? 'ready' : ''}`}>
      <div className="menu-card">
        <span className="eyebrow">Phase 1 preview · Village roads</span>
        <h1 className="title">
          Face<br />Racer
        </h1>
        <p className="tagline">Endless village roads in a sports coupe, right in your browser. Soon your own face will be at the wheel.</p>
        <div className="garage" role="radiogroup" aria-label="Choose your car">
          {(Object.keys(VEHICLES) as VehicleId[]).map((id) => {
            const v = VEHICLES[id];
            return (
              <button
                key={id}
                role="radio"
                aria-checked={vehicle === id}
                className={`car-card ${vehicle === id ? 'on' : ''}`}
                onClick={() => setVehicle(id)}
              >
                <span className="swatch" style={{ background: `#${v.bodyColor.toString(16).padStart(6, '0')}` }} aria-hidden="true" />
                <span className="car-name">{v.name}</span>
                <span className="car-blurb">{v.blurb}</span>
                {v.plate && <span className="car-plate">{v.plate}</span>}
              </button>
            );
          })}
        </div>
        {ready ? (
          <button className="btn primary" onClick={start} autoFocus>
            Drive
          </button>
        ) : (
          <div className="loading" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <span>Loading the road… {Math.round(progress * 100)}%</span>
            <div className="bar"><div style={{ width: `${Math.max(4, progress * 100)}%` }} /></div>
          </div>
        )}
        <ControlsHint mode={inputMode} />
        <p className="fineprint">No sign-up. Nothing is stored or sent anywhere.</p>
      </div>
    </div>
  );
}
