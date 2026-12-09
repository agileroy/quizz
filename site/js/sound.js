// Sons de l'animateur, synthétisés avec Web Audio (aucun fichier audio) : tic-tac des dernières secondes,
// fin du temps, révélation, arrivée d'un joueur, fanfare finale, et musique d'attente facultative.
// Réglages mémorisés dans le navigateur : sons activés par défaut, musique désactivée par défaut.

const KEYS = { sound: 'quizz.sound', music: 'quizz.music' };

function stored(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === 'on';
  } catch {
    return fallback;
  }
}

function remember(key, on) {
  try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* stockage indisponible */ }
}

let ctx = null;
let master = null;
let soundOn = stored(KEYS.sound, true);
let musicOn = stored(KEYS.music, false);
let musicWanted = false; // la partie est dans une phase avec musique
let musicTimer = null;
let musicStep = 0;
let musicBus = null;

function audio() {
  if (ctx) return ctx;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

/** À appeler lors d'un clic : les navigateurs n'autorisent le son qu'après une action de l'utilisateur. */
export function unlock() {
  const context = audio();
  if (context?.state === 'suspended') context.resume().catch(() => {});
  syncMusic();
}

function note(freq, start, duration, { type = 'sine', gain = 0.25, bus = master, attack = 0.005 } = {}) {
  const context = audio();
  if (!context || !bus) return;
  const osc = context.createOscillator();
  const amp = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp).connect(bus);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

function play(fn) {
  if (!soundOn) return;
  const context = audio();
  if (!context || context.state !== 'running') return;
  fn(context.currentTime);
}

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export const sounds = {
  tick: (last = false) => play((t) => note(last ? 1320 : 990, t, 0.08, { type: 'square', gain: 0.12 })),
  timeUp: () => play((t) => { note(330, t, 0.5, { type: 'sawtooth', gain: 0.15 }); note(220, t + 0.12, 0.6, { type: 'sawtooth', gain: 0.15 }); }),
  reveal: () => play((t) => [72, 76, 79, 84].forEach((n, i) => note(midi(n), t + i * 0.08, 0.35, { type: 'triangle', gain: 0.22 }))),
  join: () => play((t) => { note(midi(81), t, 0.12, { gain: 0.18 }); note(midi(88), t + 0.07, 0.18, { gain: 0.18 }); }),
  start: () => play((t) => [60, 64, 67, 72].forEach((n, i) => note(midi(n), t + i * 0.12, 0.25, { type: 'square', gain: 0.1 }))),
  fanfare: () => play((t) => {
    [[67, 0], [72, 0.15], [76, 0.3], [79, 0.45], [76, 0.75], [79, 0.9]].forEach(([n, d]) => note(midi(n), t + d, 0.4, { type: 'square', gain: 0.1 }));
    [48, 55, 60].forEach((n) => note(midi(n), t + 0.9, 1.4, { type: 'triangle', gain: 0.15 }));
  }),
};

/* ------------------------------------------------------------ Musique d'attente */

// Boucle de 16 pas (croches à 128 bpm) : basse, accords arpégés, petite percussion. Composition originale.
const BPM = 128;
const STEP = 60 / BPM / 2;
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // la m, fa, do, sol
const ARP = [0, 1, 2, 1, 0, 2, 1, 2];

function scheduleMusic() {
  const context = audio();
  if (!context || !musicBus) return;
  const horizon = context.currentTime + 0.4;
  while (musicStep * STEP + musicBus.start < horizon) {
    const t = musicBus.start + musicStep * STEP;
    const bar = Math.floor(musicStep / 8) % CHORDS.length;
    const chord = CHORDS[bar];
    const pos = musicStep % 8;
    if (pos % 4 === 0) note(midi(chord[0] - 12), t, STEP * 3.5, { type: 'triangle', gain: 0.22, bus: musicBus.gain });
    note(midi(chord[ARP[pos]] + 12), t, STEP * 0.9, { type: 'square', gain: 0.05, bus: musicBus.gain });
    if (pos % 2 === 1) note(6000, t, 0.03, { type: 'square', gain: 0.015, bus: musicBus.gain });
    musicStep += 1;
  }
}

function startMusic() {
  const context = audio();
  if (!context || musicBus || context.state !== 'running') return;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.5, context.currentTime + 1);
  gain.connect(master);
  musicBus = { gain, start: context.currentTime + 0.1 };
  musicStep = 0;
  scheduleMusic();
  musicTimer = setInterval(scheduleMusic, 150);
}

function stopMusic() {
  if (!musicBus) return;
  const { gain } = musicBus;
  clearInterval(musicTimer);
  musicTimer = null;
  musicBus = null;
  try {
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    setTimeout(() => gain.disconnect(), 800);
  } catch { gain.disconnect(); }
}

function syncMusic() {
  if (musicOn && musicWanted) startMusic();
  else stopMusic();
}

/** La phase en cours appelle-t-elle la musique (salle d'attente, questions) ? */
export function setMusicWanted(wanted) {
  musicWanted = wanted;
  syncMusic();
}

export const settings = {
  get sound() { return soundOn; },
  get music() { return musicOn; },
  setSound(on) { soundOn = on; remember(KEYS.sound, on); },
  setMusic(on) { musicOn = on; remember(KEYS.music, on); unlock(); syncMusic(); },
};
