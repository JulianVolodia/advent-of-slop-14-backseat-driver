# Backseat driver

Day 14 of [Advent of AI Slop](https://advent-of-slop.quesma.com): a racing game you can only play with your voice.

You get in. The driver is a chill guy, smoking. You ask him to stop. He doesn't. He swings the car from one side of the
road to the other. Clap or shout briefly, and he turns the other way. The car always heads 45 degrees to the left or
right; a clap only changes which way. Four lanes: two oncoming on the left, two going your way on the right. Traffic
gets denser the longer you last. Crash, and the run ends; clap or shout to drive again.

Controls: none but your voice. Clicking "Get in the car" only starts the microphone. Sound is analysed in the browser
and never sent anywhere.

The volume meter at the bottom shows the trigger level as a yellow line. A clap or shout has to cross it.

For testing without a microphone, `?debug` at the end of the address makes Space count as a clap. Normal play does not
use it.

## Sources

- Nothing external. All graphics are drawn in code on a canvas; no pictures, sounds or fonts are loaded (the font is
  the system's own `system-ui`).
- The Advent of AI Slop template: [QuesmaOrg/advent-of-slop-template](https://github.com/QuesmaOrg/advent-of-slop-template).

## How it was made

- Made with Claude Code, on the model Claude Haiku 5.5 (`claude-haiku-5-5`), from the day's brief and the owner's
  description of the game.
- Token usage was not measured per task, so no figure is given.
- Code: Vite and TypeScript, with the Web Audio API (microphone analyser) and the canvas 2D API. Files:
  - `src/voice.ts`: microphone input, noise-floor calibration, scream detection (rising edge, hysteresis, cooldown).
  - `src/game.ts`: road, steering, traffic, crash detection, drawing.
  - `src/main.ts`: intro card, the frame loop, and the debug path.
- Checked: `pnpm build` (typecheck and bundle) passes; the game was run in headless Chrome with simulated screams, and
  the crash, restart and steering were seen working in screenshots.

## Running it

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build
```

## Publishing

Push to `main`. A minute later the page is at `https://<login>.github.io/<repository>/`. GitHub Pages has to take its
site from GitHub Actions (Settings > Pages > Source).
