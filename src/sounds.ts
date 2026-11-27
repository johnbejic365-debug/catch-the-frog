// Procedural sound effects for "Catch the Frog" (Web Audio API, no audio files needed).
// Everything is synthesized, so there's nothing to download and no licensing to worry about.

const MUTE_KEY = "catchthefrog_muted";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
})();

// ---------- core helpers ----------

function getCtx(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);

    // 1 second of white noise, reused for splashes / water / crickets
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

/** Call from a user gesture (click / submit) to unlock audio on browsers that require it. */
export function unlockAudio() {
  getCtx();
}

export function isMuted() {
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? "1" : "0");
  } catch {
    /* ignore */
  }
  const c = getCtx();
  if (c && master) {
    master.gain.cancelScheduledValues(c.currentTime);
    master.gain.setTargetAtTime(value ? 0 : 0.8, c.currentTime, 0.03);
  }
  if (value) stopAmbient();
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(opts: {
  type?: OscillatorType;
  from: number;
  to?: number;
  start?: number;
  attack?: number;
  decay: number;
  gain: number;
}) {
  const c = getCtx();
  if (!c || !master) return;
  const t = c.currentTime + (opts.start ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.from, t);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + (opts.attack ?? 0.005) + opts.decay);
  env(g, t, opts.gain, opts.attack ?? 0.005, opts.decay);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + (opts.attack ?? 0.005) + opts.decay + 0.05);
}

function noise(opts: {
  start?: number;
  decay: number;
  gain: number;
  filter: BiquadFilterType;
  freqFrom: number;
  freqTo?: number;
  q?: number;
}) {
  const c = getCtx();
  if (!c || !master || !noiseBuffer) return;
  const t = c.currentTime + (opts.start ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  const f = c.createBiquadFilter();
  f.type = opts.filter;
  f.Q.value = opts.q ?? 1;
  f.frequency.setValueAtTime(opts.freqFrom, t);
  if (opts.freqTo) f.frequency.exponentialRampToValueAtTime(opts.freqTo, t + opts.decay);
  const g = c.createGain();
  env(g, t, opts.gain, 0.008, opts.decay);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5);
  src.stop(t + opts.decay + 0.05);
}

/** A rubbery frog croak: buzzy saw through a formant filter, amplitude-wobbled at ~28Hz. */
function ribbit(opts: { start?: number; pitch?: number; length?: number; gain?: number }) {
  const c = getCtx();
  if (!c || !master) return;
  const t = c.currentTime + (opts.start ?? 0);
  const len = opts.length ?? 0.22;
  const pitch = opts.pitch ?? 1;

  const osc = c.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(130 * pitch, t);
  osc.frequency.exponentialRampToValueAtTime(210 * pitch, t + len * 0.45);
  osc.frequency.exponentialRampToValueAtTime(110 * pitch, t + len);

  const formant = c.createBiquadFilter();
  formant.type = "bandpass";
  formant.Q.value = 5;
  formant.frequency.setValueAtTime(500 * pitch, t);
  formant.frequency.exponentialRampToValueAtTime(900 * pitch, t + len * 0.5);
  formant.frequency.exponentialRampToValueAtTime(450 * pitch, t + len);

  // fast tremolo = the "rrrribbit" throat flutter
  const amp = c.createGain();
  amp.gain.value = 0.5;
  const lfo = c.createOscillator();
  lfo.frequency.value = 28;
  const lfoDepth = c.createGain();
  lfoDepth.gain.value = 0.5;
  lfo.connect(lfoDepth).connect(amp.gain);

  const out = c.createGain();
  env(out, t, (opts.gain ?? 0.5) * 1.6, 0.02, len);

  osc.connect(formant).connect(amp).connect(out).connect(master);
  osc.start(t);
  lfo.start(t);
  osc.stop(t + len + 0.1);
  lfo.stop(t + len + 0.1);
}

// ---------- game sound effects ----------

/** Frog caught! A watery "bloop" + a ribbit + a sparkle that climbs as you catch more. */
export function playCatch(caught: number) {
  const step = Math.min(caught, 14);
  const pitch = 1 + step * 0.045;

  // water bloop
  tone({ from: 280, to: 900, decay: 0.12, gain: 0.35 });
  noise({ decay: 0.1, gain: 0.12, filter: "bandpass", freqFrom: 1800, freqTo: 600, q: 2 });

  // ribbit
  ribbit({ pitch, length: 0.18, gain: 0.45, start: 0.02 });

  // rising pentatonic sparkle so progress feels good
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0];
  const note = scale[step % scale.length] * (1 + Math.floor(step / scale.length) * 0.5);
  tone({ type: "triangle", from: note, decay: 0.18, gain: 0.22, start: 0.07 });
  tone({ type: "sine", from: note * 2, decay: 0.14, gain: 0.1, start: 0.09 });
}

/** Clicked the water instead of the frog: a soft splash. */
export function playMiss() {
  noise({ decay: 0.28, gain: 0.22, filter: "lowpass", freqFrom: 2400, freqTo: 300, q: 0.7 });
  tone({ from: 180, to: 90, decay: 0.15, gain: 0.12 });
}

/** Round start: three hopping bloops and a ribbit. */
export function playStart() {
  [0, 0.12, 0.24].forEach((s, i) => {
    tone({ from: 300 + i * 120, to: 700 + i * 160, decay: 0.1, gain: 0.3, start: s });
  });
  ribbit({ start: 0.38, pitch: 1.15, length: 0.24, gain: 0.5 });
  tone({ type: "triangle", from: 784, decay: 0.3, gain: 0.2, start: 0.4 });
}

/** Countdown tick for the last 10 seconds (higher & louder in the last 3). */
export function playTick(secondsLeft: number) {
  const urgent = secondsLeft <= 3;
  tone({
    type: "square",
    from: urgent ? 1320 : 880,
    decay: 0.05,
    gain: urgent ? 0.14 : 0.08,
  });
  if (urgent) tone({ type: "square", from: 1320, decay: 0.05, gain: 0.1, start: 0.09 });
}

/** Time's up! Comedic "wah-wah-wah-waaah" slide-down plus a sad croak (matches the taunt screen). */
export function playGameOver() {
  const notes = [392, 370, 349, 294];
  notes.forEach((f, i) => {
    const last = i === notes.length - 1;
    tone({
      type: "sawtooth",
      from: f,
      to: last ? f * 0.72 : f * 0.98,
      attack: 0.02,
      decay: last ? 0.7 : 0.22,
      gain: 0.16,
      start: i * 0.28,
    });
  });
  ribbit({ start: 1.15, pitch: 0.75, length: 0.5, gain: 0.45 });
}

/** New #1 on the leaderboard: happy fanfare with ribbits. */
export function playVictory() {
  const melody = [523.25, 659.25, 783.99, 1046.5];
  melody.forEach((f, i) => {
    tone({ type: "triangle", from: f, decay: 0.22, gain: 0.25, start: i * 0.12 });
    tone({ type: "sine", from: f * 2, decay: 0.2, gain: 0.08, start: i * 0.12 });
  });
  tone({ type: "triangle", from: 1046.5, decay: 0.7, gain: 0.25, start: 0.5 });
  tone({ type: "triangle", from: 783.99, decay: 0.7, gain: 0.18, start: 0.5 });
  ribbit({ start: 0.6, pitch: 1.3, length: 0.18, gain: 0.4 });
  ribbit({ start: 0.85, pitch: 1.45, length: 0.18, gain: 0.4 });
}

/** The red "TARUNGAG DAKOP" banner slams in. */
export function playTaunt() {
  tone({ type: "sawtooth", from: 220, to: 55, decay: 0.45, gain: 0.25 });
  noise({ decay: 0.3, gain: 0.2, filter: "lowpass", freqFrom: 1200, freqTo: 120 });
}

/** Generic UI button pop (lily-pad "plip"). */
export function playClick() {
  tone({ from: 520, to: 760, decay: 0.06, gain: 0.22 });
  noise({ decay: 0.04, gain: 0.05, filter: "highpass", freqFrom: 3000 });
}

/** Opening / closing the rankings panel. */
export function playPanel(open: boolean) {
  tone({ type: "triangle", from: open ? 600 : 800, to: open ? 900 : 500, decay: 0.12, gain: 0.2 });
  tone({ type: "triangle", from: open ? 900 : 500, decay: 0.14, gain: 0.15, start: 0.07 });
}

/** Login screen: friendly welcome ribbit. */
export function playWelcome() {
  ribbit({ pitch: 1.1, length: 0.2, gain: 0.45 });
  ribbit({ start: 0.28, pitch: 1.3, length: 0.2, gain: 0.45 });
  tone({ type: "triangle", from: 659.25, decay: 0.25, gain: 0.18, start: 0.5 });
  tone({ type: "triangle", from: 880, decay: 0.35, gain: 0.18, start: 0.6 });
}

// ---------- pond ambience (soft water + crickets + distant frogs) ----------

let ambientNodes: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
let ambientTimer: ReturnType<typeof setTimeout> | null = null;

export function startAmbient() {
  const c = getCtx();
  if (!c || !master || !noiseBuffer || ambientNodes) return;

  // gentle water wash
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 500;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.linearRampToValueAtTime(0.05, c.currentTime + 1.5);
  // slow swell like lapping water
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.18;
  const lfoDepth = c.createGain();
  lfoDepth.gain.value = 0.02;
  lfo.connect(lfoDepth).connect(g.gain);
  lfo.start();
  src.connect(lp).connect(g).connect(master);
  src.start();
  ambientNodes = { src, gain: g };

  const schedule = () => {
    ambientTimer = setTimeout(() => {
      if (!ambientNodes) return;
      const r = Math.random();
      if (r < 0.6) {
        // cricket chirp burst
        const base = 4200 + Math.random() * 600;
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          tone({ type: "sine", from: base, decay: 0.035, gain: 0.025, start: i * 0.07 });
        }
      } else {
        // far-off frog
        ribbit({ pitch: 0.8 + Math.random() * 0.3, length: 0.2, gain: 0.07 });
      }
      schedule();
    }, 700 + Math.random() * 1800);
  };
  schedule();
}

export function stopAmbient() {
  if (ambientTimer) {
    clearTimeout(ambientTimer);
    ambientTimer = null;
  }
  const c = ctx;
  if (ambientNodes && c) {
    const { src, gain } = ambientNodes;
    gain.gain.cancelScheduledValues(c.currentTime);
    gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.2);
    setTimeout(() => {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    }, 800);
  }
  ambientNodes = null;
}
