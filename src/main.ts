import { Game } from './game';
import { Voice } from './voice';

// The page: a full-window canvas with the game, and the intro card on top of it.
const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');
const canvas = document.createElement('canvas');
app.append(canvas);
const ctx = canvas.getContext('2d');
if (ctx === null) throw new Error('Canvas is not supported in this browser');

const intro = document.querySelector<HTMLElement>('#intro');
const startButton = document.querySelector<HTMLButtonElement>('#start');
const statusLine = document.querySelector<HTMLElement>('#status');
if (intro === null || startButton === null || statusLine === null) throw new Error('Missing intro elements');

// `?debug` lets the game be tried without a microphone: Space counts as a clap.
// Normal play is voice only.
const debug = new URLSearchParams(location.search).has('debug');

const game = new Game();
const voice = new Voice();
let playing = false;
let debugHeld = false;

function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  game.resize(window.innerWidth, window.innerHeight);
}

// Every clap or short shout turns the car the other way, or starts a new run after a crash.
function onSound(): void {
  if (!playing) return;
  if (!game.alive) {
    game.restartIfReady(performance.now());
    return;
  }
  game.turn();
}

function setStatus(text: string): void {
  statusLine!.textContent = text;
}

startButton.addEventListener('click', async () => {
  startButton.disabled = true;
  if (!debug) {
    setStatus('Asking for the microphone…');
    try {
      await voice.start();
    } catch {
      setStatus('No microphone, no ride. Allow the microphone for this page, then reload.');
      startButton.disabled = false;
      return;
    }
  }
  setStatus('Stay quiet for a second while we learn the room…');
  await voice.calibrate(1200);
  intro.hidden = true;
  game.reset();
  playing = true;
});

voice.onSound = onSound;

if (debug) {
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || event.repeat) return;
    debugHeld = true;
    onSound();
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') debugHeld = false;
  });
}

window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  voice.poll(now);
  if (playing) game.step(dt, now);

  game.draw(ctx!);
  if (playing) game.drawMeter(ctx!, voice.meter(), voice.thresholdOnMeter(), voice.isLoud() || debugHeld);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
