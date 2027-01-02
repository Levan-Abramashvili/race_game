import './style.css';
import { RacerGame } from './game/RacerGame';

import { prepareAudio } from './game/sound';

prepareAudio(import.meta.glob<string>('./audio/*.mp3', {
  eager: true, query: '?inline', import: 'default',
}));

const canvas = document.getElementById('game');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Canvas #game не найден!');
}

const game = new RacerGame(canvas);
const phone = matchMedia('(orientation: portrait) and (max-width: 600px)');
function fitScreen(): void {
  game.fitScreen(phone.matches);
}
fitScreen();
window.addEventListener('resize', fitScreen);
game.start();
