import type { InputMode } from '../../store/gameStore';

/** Control hints for whichever input the player is using right now. */
export function ControlsHint({ mode }: { mode: InputMode }) {
  if (mode === 'touch') {
    return (
      <dl className="controls">
        <div><dt>Steer</dt><dd>◀ ▶ buttons, bottom left</dd></div>
        <div><dt>Drive</dt><dd>Gas and brake, bottom right</dd></div>
      </dl>
    );
  }
  return (
    <dl className="controls">
      <div><dt>Steer</dt><dd><kbd>A</kbd><kbd>D</kbd> or <kbd>←</kbd><kbd>→</kbd></dd></div>
      <div><dt>Gas</dt><dd><kbd>W</kbd> or <kbd>↑</kbd></dd></div>
      <div><dt>Brake</dt><dd><kbd>S</kbd> or <kbd>↓</kbd></dd></div>
      <div><dt>Horn</dt><dd><kbd>H</kbd></dd></div>
      <div><dt>Sound</dt><dd><kbd>M</kbd> mutes</dd></div>
      <div><dt>Pause</dt><dd><kbd>Esc</kbd> or <kbd>P</kbd></dd></div>
    </dl>
  );
}
