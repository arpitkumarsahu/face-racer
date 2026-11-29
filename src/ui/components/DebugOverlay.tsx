import { useGameStore } from '../../store/gameStore';

export function DebugOverlay() {
  const d = useGameStore((s) => s.debug);
  const quality = useGameStore((s) => s.activeQuality);
  const input = useGameStore((s) => s.device.inputMode);
  return (
    <pre className="debug" aria-label="Performance stats">
      {`FPS        ${d.fps}
Draw calls ${d.drawCalls}
Triangles  ${d.triangles.toLocaleString()}
Chunks     ${d.chunks}
Quality    ${quality}
Input      ${input}
GPU        ${d.gpu.slice(0, 48)}`}
    </pre>
  );
}
