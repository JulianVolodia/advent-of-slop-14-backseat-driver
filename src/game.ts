// The game: a driver swerves the car across a four-lane road, and every scream turns the wheel the other way.

// Road positions are in lanes: 0 is the centre line, -2 and 2 are the edges.
// Left of the centre (negative) is oncoming traffic, right of it is our direction.
const EDGE = 1.62; // how far the car can reach to either side, in lanes
const ANGLE = Math.PI / 4; // the car always heads 45 degrees to the left or to the right
const CAR_HALF_WIDTH = 0.31; // in lanes, for collisions
const PX_PER_METRE = 30;
const DEAD_WAIT = 1.2; // seconds before a crashed game accepts a scream to restart
const ONCOMING_LANES = [-1.5, -0.5];
const SAME_WAY_LANES = [0.5, 1.5];
const BEST_KEY = 'backseat-driver-best';

interface Car {
  x: number; // lane position, moves towards targetX when changing lanes
  targetX: number; // the lane the car is driving into
  y: number; // screen y, in pixels
  vy: number; // screen speed, in pixels per second; positive is down the screen
  oncoming: boolean;
  colour: string;
  changeIn: number; // seconds until the driver next considers changing lanes
}

const LANE_CHANGE_SPEED = 1.1; // lanes per second when a car changes lane

interface Puff {
  age: number;
  drift: number;
}

const CAR_COLOURS = ['#f2f2f2', '#2f6fd6', '#e8c01a', '#3a8f5c', '#7a4fb0', '#2b2b2b', '#d2d6dc'];

function randomOf<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function saveBest(metres: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(metres));
  } catch {
    // Private browsing can refuse storage; the best score is then only kept for this visit.
  }
}

export class Game {
  alive = true;
  elapsed = 0;
  metres = 0;
  best = loadBest();
  flips = 0;

  // Screen layout, set by resize().
  width = 800;
  height = 600;
  laneWidth = 120;

  private x = 1.0;
  private dir: -1 | 1 = -1;
  private scroll = 0;
  private cars: Car[] = [];
  private spawnTimer = 0;
  private smokeTimer = 0;
  private puffs: Puff[] = [];
  private diedAt = 0;

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.laneWidth = Math.min(130, (width * 0.92) / 4);
  }

  reset(): void {
    this.alive = true;
    this.elapsed = 0;
    this.metres = 0;
    this.flips = 0;
    this.x = 1.0;
    this.dir = -1;
    this.scroll = 0;
    this.cars = [];
    this.spawnTimer = 0.8;
    this.smokeTimer = 0;
    this.puffs = [];
  }

  // Our car's screen y, near the bottom of the road.
  private carY(): number {
    return this.height * 0.78;
  }

  // Road speed in pixels per second: it gets faster as the run goes on.
  private speed(): number {
    return 330 + Math.min(this.elapsed * 5, 260);
  }

  // A clap or a shout turns the car to the other side.
  turn(): void {
    if (!this.alive) return;
    this.dir = this.dir === -1 ? 1 : -1;
    this.flips += 1;
  }

  // A scream while crashed starts a new run, once the crash has had a moment to sink in.
  restartIfReady(now: number): boolean {
    if (this.alive || now - this.diedAt < DEAD_WAIT * 1000) return false;
    this.reset();
    return true;
  }

  // Advances the game by dt seconds.
  step(dt: number, now: number): void {
    this.updateSmoke(dt);
    if (!this.alive) return;

    this.elapsed += dt;
    const speed = this.speed();
    this.metres += (speed * dt) / PX_PER_METRE;
    this.scroll = (this.scroll + speed * dt) % (this.laneWidth * 2);

    // The steering: the car heads 45 degrees to one side, so it moves sideways as fast as it moves
    // along the road. It keeps going until a clap or shout turns it, and bounces off the edges.
    this.x += (this.dir * speed * dt) / this.laneWidth;
    if (this.x <= -EDGE) {
      this.x = -EDGE;
      this.dir = 1;
    }
    if (this.x >= EDGE) {
      this.x = EDGE;
      this.dir = -1;
    }

    this.updateTraffic(dt, speed);
    if (this.hitSomething()) {
      this.alive = false;
      this.diedAt = now;
      if (Math.floor(this.metres) > this.best) {
        this.best = Math.floor(this.metres);
        saveBest(this.best);
      }
    }
  }

  private updateTraffic(dt: number, speed: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnCar(speed);
      // More cars the longer you last: the gap shrinks and extra cars start to appear.
      const gap = Math.max(0.45, 1.5 - this.elapsed * 0.018);
      this.spawnTimer = gap * (0.7 + Math.random() * 0.6);
      if (Math.random() < Math.min(0.6, (this.elapsed / 60) * 0.6)) this.spawnCar(speed);
    }

    for (const car of this.cars) {
      car.y += car.vy * dt;
      car.changeIn -= dt;
      if (car.changeIn <= 0) {
        car.changeIn = 1.5 + Math.random() * 2.5;
        this.considerLaneChange(car);
      }
      const gap = car.targetX - car.x;
      if (Math.abs(gap) > 0.001) {
        car.x += Math.sign(gap) * Math.min(Math.abs(gap), LANE_CHANGE_SPEED * dt);
      }
    }
    this.cars = this.cars.filter((car) => car.y < this.height + this.laneWidth * 3);
  }

  // A car moves to the neighbouring lane in its own direction, but only if no car is alongside it there.
  private considerLaneChange(car: Car): void {
    const lanes = car.oncoming ? ONCOMING_LANES : SAME_WAY_LANES;
    const other = lanes.find((lane) => Math.abs(lane - car.targetX) > 0.1);
    if (other === undefined || Math.random() < 0.4) return;
    const occupied = this.cars.some(
      (rival) =>
        rival !== car &&
        Math.abs(rival.x - other) < 0.6 &&
        Math.abs(rival.y - car.y) < this.laneWidth * 2.4,
    );
    if (!occupied) car.targetX = other;
  }

  private spawnCar(speed: number): void {
    const oncoming = Math.random() < 0.6;
    const lane = randomOf(oncoming ? ONCOMING_LANES : SAME_WAY_LANES);
    const spawnY = -this.laneWidth * 1.6;
    // Do not stack cars in one lane: wait until the last one in that lane has moved on.
    const blocked = this.cars.some((car) => Math.abs(car.x - lane) < 0.6 && car.y < spawnY + this.laneWidth * 2.6);
    if (blocked) return;
    this.cars.push({
      x: lane,
      targetX: lane,
      y: spawnY,
      // Each car drives at its own pace. Oncoming cars rush at us; cars going our way are slower than the road.
      vy: oncoming ? (speed + 250) * (0.8 + Math.random() * 0.6) : speed * (0.15 + Math.random() * 0.45),
      oncoming,
      colour: oncoming ? '#e9edf2' : randomOf(CAR_COLOURS),
      changeIn: 1 + Math.random() * 3,
    });
  }

  private hitSomething(): boolean {
    const carY = this.carY();
    const halfLength = this.laneWidth * 0.85;
    for (const car of this.cars) {
      const overlapX = Math.abs(car.x - this.x) < CAR_HALF_WIDTH * 2 * 0.85;
      const overlapY = Math.abs(car.y - carY) < halfLength * 2 * 0.8;
      if (overlapX && overlapY) return true;
    }
    return false;
  }

  private updateSmoke(dt: number): void {
    if (this.alive) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.puffs.push({ age: 0, drift: (Math.random() - 0.5) * 0.4 });
        this.smokeTimer = 0.18;
      }
    }
    for (const puff of this.puffs) puff.age += dt;
    this.puffs = this.puffs.filter((puff) => puff.age < 1.8);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const { width, height, laneWidth } = this;
    const cx = width / 2;
    const roadLeft = cx - 2 * laneWidth;

    // Grass, then the road.
    ctx.fillStyle = '#4c9a4f';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#4a4e55';
    ctx.fillRect(roadLeft, 0, 4 * laneWidth, height);

    // Edges and the double yellow line in the middle.
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(roadLeft, 0, laneWidth * 0.06, height);
    ctx.fillRect(roadLeft + 4 * laneWidth - laneWidth * 0.06, 0, laneWidth * 0.06, height);
    ctx.fillStyle = '#e8c01a';
    ctx.fillRect(cx - laneWidth * 0.05 - laneWidth * 0.04, 0, laneWidth * 0.04, height);
    ctx.fillRect(cx + laneWidth * 0.05, 0, laneWidth * 0.04, height);

    // Dashed lines between lanes, moving down the screen as we drive.
    ctx.fillStyle = '#e9e9e9';
    const dash = laneWidth * 0.6;
    for (const lane of [-1, 1]) {
      const lx = cx + lane * laneWidth - laneWidth * 0.02;
      for (let y = -this.scroll; y < height; y += dash * 2) {
        ctx.fillRect(lx, y, laneWidth * 0.04, dash);
      }
    }

    for (const car of this.cars) this.drawCar(ctx, cx + car.x * laneWidth, car.y, car.colour, car.oncoming);
    this.drawPlayer(ctx, cx + this.x * laneWidth, this.carY());
    this.drawHud(ctx);
  }

  private drawCar(ctx: CanvasRenderingContext2D, x: number, y: number, colour: string, oncoming: boolean): void {
    const w = this.laneWidth * 0.62;
    const h = this.laneWidth * 1.5;
    ctx.save();
    ctx.translate(x, y);
    if (oncoming) ctx.rotate(Math.PI); // oncoming cars face us
    ctx.fillStyle = colour;
    roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.18);
    ctx.fill();
    ctx.fillStyle = '#1d2330';
    roundRect(ctx, -w * 0.38, -h * 0.3, w * 0.76, h * 0.22, w * 0.08);
    ctx.fill();
    ctx.fillStyle = '#1d2330';
    roundRect(ctx, -w * 0.38, h * 0.1, w * 0.76, h * 0.16, w * 0.08);
    ctx.fill();
    if (oncoming) {
      ctx.fillStyle = '#fff6c2';
      ctx.fillRect(-w * 0.4, -h / 2, w * 0.2, h * 0.04);
      ctx.fillRect(w * 0.2, -h / 2, w * 0.2, h * 0.04);
    }
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const { laneWidth } = this;
    const w = laneWidth * 0.62;
    const h = laneWidth * 1.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.dir * ANGLE);

    // Body, with the windscreen towards the top, the way we are going.
    ctx.fillStyle = this.alive ? '#e0533d' : '#7d3a2c';
    roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.2);
    ctx.fill();
    ctx.fillStyle = '#1d2330';
    roundRect(ctx, -w * 0.38, -h * 0.32, w * 0.76, h * 0.24, w * 0.08);
    ctx.fill();

    // The driver, seen from above through the windscreen: chill, smoking.
    const headX = -w * 0.12;
    const headY = -h * 0.2;
    ctx.fillStyle = '#c98f5b';
    ctx.beginPath();
    ctx.arc(headX, headY, w * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a1d14';
    ctx.beginPath();
    ctx.arc(headX, headY - w * 0.04, w * 0.19, Math.PI, 0);
    ctx.fill();

    // Cigarette in the hand.
    const cigX = headX + w * 0.3;
    const cigY = headY + w * 0.12;
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(cigX, cigY, w * 0.22, w * 0.05);
    ctx.fillStyle = '#ff7a1a';
    ctx.fillRect(cigX + w * 0.22, cigY, w * 0.04, w * 0.05);
    ctx.restore();

    // Smoke rising from the cigarette.
    for (const puff of this.puffs) {
      const life = puff.age / 1.8;
      const px = x + (-w * 0.12 + w * 0.42) + puff.drift * w * (puff.age + 0.2) * 0.6;
      const py = y - h * 0.2 - w * 0.1 - puff.age * laneWidth * 0.55;
      ctx.fillStyle = `rgba(230, 230, 230, ${0.5 * (1 - life)})`;
      ctx.beginPath();
      ctx.arc(px, py, w * (0.12 + life * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawHud(ctx: CanvasRenderingContext2D): void {
    const { width, height } = this;
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 6;
    ctx.fillText(`${Math.floor(this.metres)} m`, 16, 16);
    ctx.font = '500 15px system-ui, sans-serif';
    ctx.fillText(`best ${this.best} m`, 16, 46);

    if (this.flips === 0 && this.alive) {
      ctx.textAlign = 'center';
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillText('Clap or shout to turn the other way', width / 2, height * 0.16);
    }

    if (!this.alive) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 56px system-ui, sans-serif';
      ctx.fillStyle = '#ff5d4d';
      ctx.fillText('CRASH!', width / 2, height * 0.4);
      ctx.font = '600 20px system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText(`${Math.floor(this.metres)} m`, width / 2, height * 0.4 + 50);
      if (performance.now() - this.diedAt > DEAD_WAIT * 1000) {
        ctx.fillText('Scream to drive again', width / 2, height * 0.4 + 90);
      }
    }
    ctx.restore();
  }

  // The scream meter, drawn by the caller because it needs voice data.
  drawMeter(ctx: CanvasRenderingContext2D, level: number, threshold: number, loud: boolean): void {
    const { width, height } = this;
    const w = Math.min(260, width * 0.5);
    const h = 14;
    const x = (width - w) / 2;
    const y = height - 40;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, x - 6, y - 26, w + 12, h + 38, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff33';
    roundRect(ctx, x, y, w, h, 6);
    ctx.fill();
    ctx.fillStyle = loud ? '#ff5d4d' : '#7fd3a3';
    roundRect(ctx, x, y, w * level, h, 6);
    ctx.fill();
    ctx.fillStyle = '#e2ab2f';
    ctx.fillRect(x + w * threshold - 1.5, y - 5, 3, h + 10);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(loud ? 'TURN!' : 'volume (yellow line = clap or shout)', width / 2, y - 9);
    ctx.restore();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
