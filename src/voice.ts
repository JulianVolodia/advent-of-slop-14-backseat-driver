// Microphone input: measures how loud the room is and when someone claps or shouts.

// A sound has to be this many dB above the room's noise floor to count.
const TRIGGER_DB = 16;
// After a sound, the level has to fall back within this margin before the next one counts.
const RELEASE_DB = 9;
// Never count anything quieter than this, however quiet the room is.
const ABSOLUTE_MIN_DB = -48;
// Minimum time between two sounds, so one long shout is not counted twice.
const COOLDOWN_MS = 300;
// The meter shows this many dB, starting just below the noise floor.
const METER_RANGE_DB = 42;

export class Voice {
  private analyser: AnalyserNode | null = null;
  private samples: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(0));
  private floorDb = -60;
  private currentDb = -100;
  private loud = false;
  private armed = true;
  private lastSoundAt = Number.NEGATIVE_INFINITY;
  private calibrating = false;
  private calibration: number[] = [];

  // Called once for each clap or shout, when it starts.
  onSound: (() => void) | null = null;

  async start(): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    // A short window (about 10 ms at 48 kHz) so that a clap, which lasts a few milliseconds, is still seen.
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0;
    source.connect(analyser);
    if (context.state === 'suspended') await context.resume();
    this.samples = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    this.analyser = analyser;
  }

  // Learns the room's noise floor from the next `ms` milliseconds of sound.
  calibrate(ms: number): Promise<void> {
    this.calibration = [];
    this.calibrating = true;
    return new Promise((resolve) => {
      setTimeout(() => {
        this.calibrating = false;
        const sorted = [...this.calibration].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        if (median !== undefined) this.floorDb = median;
        resolve();
      }, ms);
    });
  }

  // Call once per frame. `now` is in milliseconds.
  poll(now: number): void {
    const analyser = this.analyser;
    if (analyser === null) return;
    analyser.getFloatTimeDomainData(this.samples);

    let sum = 0;
    for (const sample of this.samples) sum += sample * sample;
    const rms = Math.sqrt(sum / this.samples.length);
    const db = 20 * Math.log10(rms + 1e-9);
    this.currentDb = db;

    if (this.calibrating) {
      this.calibration.push(db);
      return;
    }

    // Let the noise floor drift slowly while nobody is making noise.
    if (db < this.floorDb + RELEASE_DB) this.floorDb += (db - this.floorDb) * 0.02;

    const trigger = this.floorDb + TRIGGER_DB;
    this.loud = db > trigger && db > ABSOLUTE_MIN_DB;

    if (!this.loud && db < this.floorDb + RELEASE_DB) this.armed = true;
    if (this.armed && this.loud && now - this.lastSoundAt > COOLDOWN_MS) {
      this.armed = false;
      this.lastSoundAt = now;
      this.onSound?.();
    }
  }

  // Whether a sound is loud enough to count right now.
  isLoud(): boolean {
    return this.loud;
  }

  // 0 to 1, for drawing the volume meter.
  meter(): number {
    return Math.min(1, Math.max(0, (this.currentDb - (this.floorDb - 6)) / METER_RANGE_DB));
  }

  // Where the trigger threshold sits on the meter, 0 to 1.
  thresholdOnMeter(): number {
    return Math.min(1, Math.max(0, (this.floorDb + TRIGGER_DB - (this.floorDb - 6)) / METER_RANGE_DB));
  }
}
