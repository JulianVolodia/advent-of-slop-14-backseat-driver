// Microphone input: measures how loud the room is and when someone screams.

// A scream has to be this many dB above the room's noise floor to count.
const TRIGGER_DB = 16;
// After a scream, the sound has to fall back within this margin before the next one counts.
const RELEASE_DB = 9;
// Never count anything quieter than this, however quiet the room is.
const ABSOLUTE_MIN_DB = -48;
// Minimum time between two screams, so one long shout is not counted twice.
const COOLDOWN_MS = 350;
// The meter shows this many dB, starting just below the noise floor.
const METER_RANGE_DB = 42;

export class Voice {
  private analyser: AnalyserNode | null = null;
  private samples: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(0));
  private floorDb = -60;
  private currentDb = -100;
  private loudness = 0;
  private armed = true;
  private lastScreamAt = Number.NEGATIVE_INFINITY;
  private calibrating = false;
  private calibration: number[] = [];

  // Called once for each scream, when it starts.
  onScream: (() => void) | null = null;

  async start(): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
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
    const loud = db > trigger && db > ABSOLUTE_MIN_DB;
    // How hard the scream is, 0 to 1: louder means a harder turn.
    this.loudness = loud ? Math.min(1, (db - trigger) / 20) : 0;

    if (!loud && db < this.floorDb + RELEASE_DB) this.armed = true;
    if (this.armed && loud && now - this.lastScreamAt > COOLDOWN_MS) {
      this.armed = false;
      this.lastScreamAt = now;
      this.onScream?.();
    }
  }

  // 0 to 1, for drawing the volume meter.
  meter(): number {
    return Math.min(1, Math.max(0, (this.currentDb - (this.floorDb - 6)) / METER_RANGE_DB));
  }

  // Where the scream threshold sits on the meter, 0 to 1.
  thresholdOnMeter(): number {
    return Math.min(1, Math.max(0, (this.floorDb + TRIGGER_DB - (this.floorDb - 6)) / METER_RANGE_DB));
  }

  // How hard the sound is right now, 0 when it is not a scream.
  screamLoudness(): number {
    return this.loudness;
  }
}
