import './style.css';
import { RacerGame } from './game/RacerGame';

const canvas = document.getElementById('game');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Canvas #game не найден!');
}

const game = new RacerGame(canvas);
game.start();
