import { createRoot } from 'react-dom/client';
import '@fontsource/big-shoulders-display/latin-700';
import '@fontsource/big-shoulders-display/latin-800';
import '@fontsource/public-sans/latin-400.css';
import '@fontsource/public-sans/latin-600.css';
import './ui/styles/global.css';
import { Game } from './engine/core/Game';
import { App } from './ui/App';

// The engine lives outside React so StrictMode / re-renders never touch it.
const canvas = document.getElementById('game') as HTMLCanvasElement;
const game = new Game(canvas);
game.start();

createRoot(document.getElementById('ui')!).render(<App />);
