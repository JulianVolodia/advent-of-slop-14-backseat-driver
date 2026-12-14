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

// `?debug` lets the game be tried without a microphone: Space counts as a scream.
// Normal play is voice only.
const debug = new URLSearchParams(location.search).has('debug');

const game = new Game();
const voice = new Voice();
let playing = false;
let debugLoudness = 0;

function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  game.resize(window.innerWidth, window.innerHeight);
}

// Every scream turns the wheel the other way, or starts a new run after a crash.
function onScream(): void {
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

voice.onScream = onScream;

if (debug) {
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || event.repeat) return;
    debugLoudness = 0.8;
    onScream();
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') debugLoudness = 0;
  });
}

window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  voice.poll(now);
  const loudness = debug ? debugLoudness : voice.screamLoudness();
  if (playing) game.step(dt, loudness, now);

  game.draw(ctx!);
  if (playing) game.drawMeter(ctx!, voice.meter(), voice.thresholdOnMeter(), loudness > 0);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
