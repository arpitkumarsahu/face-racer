import type { PointerEvent, ReactNode } from 'react';
import { Input, type TouchButton } from '../../engine/core/Input';

function Pad({ button, label, className, children }: { button: TouchButton; label: string; className: string; children: ReactNode }) {
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.classList.add('held');
    Input.setTouch(button, true);
    navigator.vibrate?.(8);
  };
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.classList.remove('held');
    Input.setTouch(button, false);
  };
  return (
    <button
      className={`pad ${className}`}
      aria-label={label}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/** On-screen controls, shown only while touch is the active input. */
export function TouchControls() {
  return (
    <div className="touch-controls">
      <div className="pad-group left">
        <Pad button="left" label="Steer left" className="steer">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </Pad>
        <Pad button="right" label="Steer right" className="steer">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </Pad>
      </div>
      <div className="pad-group right">
        <Pad button="horn" label="Horn" className="horn">Horn</Pad>
        <Pad button="brake" label="Brake" className="brake">Brake</Pad>
        <Pad button="gas" label="Gas" className="gas">Gas</Pad>
      </div>
    </div>
  );
}
