// Sound effects are made on the spot with Web Audio, so there is nothing to download.

let audio: AudioContext | null = null;

/** Browsers keep audio suspended until a tap or key press; call this from one. */
export function unlockSound() {
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume();
}

/** A drum-like thump for a bump. `force` runs from 0 (a nudge) to 1 (a full dash). */
export function playBump(force: number) {
  if (audio?.state !== "running") return;
  const now = audio.currentTime;
  const level = 0.18 + 0.55 * force;

  const body = audio.createOscillator();
  const bodyLevel = audio.createGain();
  body.frequency.setValueAtTime(150 + 70 * force, now);
  body.frequency.exponentialRampToValueAtTime(52, now + 0.17);
  bodyLevel.gain.setValueAtTime(level, now);
  bodyLevel.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
  body.connect(bodyLevel).connect(audio.destination);
  body.start(now);
  body.stop(now + 0.27);

  // A short, bright tick on top gives the thump its edge.
  const tick = audio.createOscillator();
  const tickLevel = audio.createGain();
  tick.type = "triangle";
  tick.frequency.setValueAtTime(760 + 500 * force, now);
  tickLevel.gain.setValueAtTime(level * 0.45, now);
  tickLevel.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
  tick.connect(tickLevel).connect(audio.destination);
  tick.start(now);
  tick.stop(now + 0.06);
}

let noise: AudioBuffer | null = null;

/**
 * A falling whistle, then a splash, for a doll that left the ring.
 * `mine` makes it louder and adds a low, sinking note: that one was you.
 */
export function playFall(mine: boolean) {
  if (audio?.state !== "running") return;
  const now = audio.currentTime;
  const level = mine ? 0.5 : 0.28;

  const whistle = audio.createOscillator();
  const whistleLevel = audio.createGain();
  whistle.frequency.setValueAtTime(820, now);
  whistle.frequency.exponentialRampToValueAtTime(140, now + 0.45);
  whistleLevel.gain.setValueAtTime(level * 0.6, now);
  whistleLevel.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
  whistle.connect(whistleLevel).connect(audio.destination);
  whistle.start(now);
  whistle.stop(now + 0.5);

  // The splash is a burst of filtered noise, timed for when the doll reaches the water.
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate * 0.5, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const splash = audio.createBufferSource();
  const muffle = audio.createBiquadFilter();
  const splashLevel = audio.createGain();
  splash.buffer = noise;
  muffle.type = "lowpass";
  muffle.frequency.setValueAtTime(2600, now + 0.42);
  muffle.frequency.exponentialRampToValueAtTime(380, now + 0.85);
  splashLevel.gain.setValueAtTime(level, now + 0.42);
  splashLevel.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
  splash.connect(muffle).connect(splashLevel).connect(audio.destination);
  splash.start(now + 0.42);
  splash.stop(now + 0.92);

  if (!mine) return;
  const sink = audio.createOscillator();
  const sinkLevel = audio.createGain();
  sink.type = "triangle";
  sink.frequency.setValueAtTime(220, now + 0.5);
  sink.frequency.exponentialRampToValueAtTime(82, now + 1.1);
  sinkLevel.gain.setValueAtTime(0.32, now + 0.5);
  sinkLevel.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
  sink.connect(sinkLevel).connect(audio.destination);
  sink.start(now + 0.5);
  sink.stop(now + 1.2);
}

/** One plain note. `at` is seconds from now. */
function note(pitch: number, at: number, length: number, level: number, shape: OscillatorType = "sine") {
  if (!audio) return;
  const start = audio.currentTime + at;
  const tone = audio.createOscillator();
  const loud = audio.createGain();
  tone.type = shape;
  tone.frequency.setValueAtTime(pitch, start);
  loud.gain.setValueAtTime(level, start);
  loud.gain.exponentialRampToValueAtTime(0.001, start + length);
  tone.connect(loud).connect(audio.destination);
  tone.start(start);
  tone.stop(start + length + 0.02);
}

/** A bright two-note chime for picking something up. */
export function playChime() {
  if (audio?.state !== "running") return;
  note(1320, 0, 0.12, 0.16);
  note(1760, 0.06, 0.2, 0.16);
}

/** "Was-shoi!": two rising notes over a thump, for a heave made together. */
export function playHeave() {
  if (audio?.state !== "running") return;
  playBump(0.9);
  note(330, 0, 0.16, 0.22, "triangle");
  note(494, 0.14, 0.3, 0.26, "triangle");
}

/** A short rising run for reaching the gate. */
export function playFanfare() {
  if (audio?.state !== "running") return;
  [523, 659, 784, 1047].forEach((pitch, i) => note(pitch, i * 0.11, 0.32, 0.2, "triangle"));
}

/** A rising whoosh for a power being thrown. */
export function playWhoosh() {
  if (audio?.state !== "running") return;
  const now = audio.currentTime;
  const tone = audio.createOscillator();
  const loud = audio.createGain();
  tone.type = "sawtooth";
  tone.frequency.setValueAtTime(180, now);
  tone.frequency.exponentialRampToValueAtTime(1400, now + 0.35);
  loud.gain.setValueAtTime(0.12, now);
  loud.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
  tone.connect(loud).connect(audio.destination);
  tone.start(now);
  tone.stop(now + 0.42);
}

/** A firework going off: a hard thump with a crackle after it. */
export function playBoom() {
  if (audio?.state !== "running") return;
  playBump(1);
  for (let i = 0; i < 5; i++) note(900 + i * 260, 0.08 + i * 0.05, 0.09, 0.1, "square");
}

/** A clear ring for a charm going up or turning a hit away. */
export function playRing() {
  if (audio?.state !== "running") return;
  note(1568, 0, 0.5, 0.18);
  note(2093, 0.03, 0.45, 0.1);
}

/** A low, uneasy rumble for the ground starting to shake, or the oni arriving. */
export function playRumble() {
  if (audio?.state !== "running") return;
  for (let i = 0; i < 6; i++) note(58 + (i % 2) * 9, i * 0.16, 0.22, 0.3, "sawtooth");
}

