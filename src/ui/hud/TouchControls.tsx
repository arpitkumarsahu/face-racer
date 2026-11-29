import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Input, type TouchButton } from '../../engine/core/Input';
import { useGameStore } from '../../store/gameStore';

/** A button that stays pressed while a finger is on it. */
function Pad({ button, label, className, children }: { button: TouchButton; label: string; className: string; children: ReactNode }) {
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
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

/**
 * The whole screen is a steering wheel: hold the left half to steer
 * left, the right half to steer right. Every finger is tracked, so
 * sliding across the middle switches direction, and pressing both
 * sides at once goes straight.
 */
function SteerZone({ onSide }: { onSide: (side: 'left' | 'right' | null) => void }) {
  const fingers = useRef(new Map<number, number>());

  const apply = () => {
    const mid = window.innerWidth / 2;
    let l = 0;
    let r = 0;
    for (const x of fingers.current.values()) (x < mid ? l++ : r++);
    const left = l > 0 && r === 0;
    const right = r > 0 && l === 0;
    Input.setTouch('left', left);
    Input.setTouch('right', right);
    onSide(left ? 'left' : right ? 'right' : null);
  };

  useEffect(
    () => () => {
      Input.setTouch('left', false);
      Input.setTouch('right', false);
    },
    [],
  );

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, e.clientX);
    apply();
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, e.clientX);
    apply();
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    apply();
  };

  return (
    <div
      className="steer-zone"
      aria-label="Steering: hold the left or right side of the screen"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}

const Chevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={dir === 'left' ? 'M15 4 7 12l8 8' : 'm9 4 8 8-8 8'} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** On-screen controls, shown only while touch is the active input. */
export function TouchControls() {
  const auto = useGameStore((s) => s.autoDrive);
  const toggleAuto = useGameStore((s) => s.toggleAutoDrive);
  const [side, setSide] = useState<'left' | 'right' | null>(null);

  return (
    <div className="touch-controls">
      <SteerZone onSide={setSide} />
      <div className={`steer-hint left ${side === 'left' ? 'on' : ''}`} aria-hidden="true">
        <Chevron dir="left" />
      </div>
      <div className={`steer-hint right ${side === 'right' ? 'on' : ''}`} aria-hidden="true">
        <Chevron dir="right" />
      </div>

      <div className="pedals">
        <Pad button="brake" label="Brake" className="brake">Brake</Pad>
        {!auto && <Pad button="gas" label="Gas" className="gas">Gas</Pad>}
        <button
          className={`pad auto ${auto ? 'on' : ''}`}
          aria-pressed={auto}
          aria-label={auto ? 'Auto drive on: tap to drive with the Gas pedal' : 'Auto drive off: tap to turn on'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            toggleAuto();
            navigator.vibrate?.(12);
          }}
        >
          Auto
          <small>{auto ? 'On' : 'Off'}</small>
        </button>
        <Pad button="horn" label="Horn" className="horn">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 10v4h3l5 4V6L6 10H3zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z" fill="currentColor" />
            <path d="M14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z" fill="currentColor" />
          </svg>
          <small>Horn</small>
        </Pad>
      </div>
    </div>
  );
}
