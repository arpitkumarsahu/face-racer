import { useGameStore } from '../store/gameStore';
import { StartScreen } from './screens/StartScreen';
import { PauseMenu } from './screens/PauseMenu';
import { HUD } from './hud/HUD';
import { TouchControls } from './hud/TouchControls';
import { DebugOverlay } from './components/DebugOverlay';

export function App() {
  const screen = useGameStore((s) => s.screen);
  const inputMode = useGameStore((s) => s.device.inputMode);
  const showDebug = useGameStore((s) => s.showDebug);

  return (
    <>
      {screen === 'menu' && <StartScreen />}
      {screen === 'playing' && inputMode === 'touch' && <TouchControls />}
      {screen !== 'menu' && <HUD />}
      {screen === 'paused' && <PauseMenu />}
      {showDebug && <DebugOverlay />}
    </>
  );
}
