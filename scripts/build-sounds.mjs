/**
 * Builds every sound in the app into `assets/sounds/`.
 *
 *   node scripts/build-sounds.mjs
 *
 * Mixed from recordings of real instruments, in `scripts/sound-samples/`. They
 * are CC0 (see `ASSETS.md`), so there is still nothing to attribute. It used to
 * be drawn from bare sine waves, and it sounded like it: a real bar being hit
 * has a hundred things going on that three sines do not.
 *
 * The output is committed so nobody needs to run this to build the app, which
 * makes the WAVs look editable and they are not: the next run reverts anything
 * done to them.
 *
 * Two families, and that is the whole palette:
 *
 * - **wood**, for a piece meeting the board: a wooden click for the contact and
 *   a slit drum for the hollow of the board under it.
 * - **the toy orchestra**, for anything she has earned: marimba for the body,
 *   harp for the pluck, glockenspiel for the shine, and a bell tree for dust
 *   falling off the big ones.
 *
 * Every pitched note comes from one C major pentatonic scale, because on the
 * win card the stars, the achievement and the sticker can all sound over each
 * other: in one scale with no semitones, no two of them can ever clash.
 *
 * No dependencies and no randomness between runs, so a re-run with nothing
 * changed writes byte-identical files.
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'assets', 'sounds');
const SAMPLES = join(HERE, 'sound-samples');

/** Full rate: the shine of a glockenspiel is exactly the part above 11 kHz that halving it cuts off. */
const RATE = 44100;

const G4 = 392.0;
const A4 = 440.0;
const C5 = 523.25;
const D5 = 587.33;
const E5 = 659.26;
const G5 = 783.99;
const A5 = 880.0;
const C6 = 1046.5;
const D6 = 1174.66;
const E6 = 1318.51;
const G6 = 1567.98;
const A6 = 1760.0;
const C7 = 2093.0;
const D7 = 2349.32;
const E7 = 2637.02;
const G7 = 3135.96;
const A7 = 3520.0;
const SCALE = [G4, A4, C5, D5, E5, G5, A5, C6, D6, E6, G6, A6, C7, D7, E7, G7, A7];

/** A recording: 16-bit mono at `RATE`, already trimmed to start on the hit. */
const sample = (name) => {
  const file = readFileSync(join(SAMPLES, `${name}.wav`));
  const start = file.indexOf('data') + 8;
  const data = new Float64Array((file.length - start) >> 1);
  for (let i = 0; i < data.length; i++) data[i] = file.readInt16LE(start + i * 2) / 32768;
  return data;
};

/**
 * The instruments, as [recorded pitch in Hz, recording]. The pitches are
 * measured rather than read off the notes' names: these are real instruments
 * and none of them is exactly in tune with the next.
 */
const HARP = [[519.9, sample('harp_c5')], [781.7, sample('harp_g5')], [1169.9, sample('harp_d6')], [1740.7, sample('harp_a6')]];
const GLOCK = [[787.7, sample('glock_g5')], [1053.6, sample('glock_c6')], [1578.7, sample('glock_g6')], [2111.7, sample('glock_c7')]];
const MARIMBA = [[349.2, sample('marimba_f4')], [524.5, sample('marimba_c5')], [782.9, sample('marimba_g5')], [1395.2, sample('marimba_f6')]];
const SLIT = [[170.0, sample('slit_low')], [233.8, sample('slit_high')]];
const CLICKS = [sample('wood_a'), sample('wood_b'), sample('wood_c')];
const BELL_TREE = sample('belltree');
/** Its loudest bell is a B flat, which is not in the scale. This brings it down to the A. */
const BELL_TREE_SPEED = A7 / 3677.6;

/** A buffer of silence, in seconds. */
const silence = (seconds) => new Float64Array(Math.round(seconds * RATE));

/** Mixes a recording into `out` at `at` seconds, `speed` times as fast. `decay` damps it early. */
function play(out, data, { at = 0, speed = 1, gain = 1, decay = Infinity }) {
  const start = Math.round(at * RATE);
  for (let i = start; i < out.length; i++) {
    const pos = (i - start) * speed;
    const n = Math.floor(pos);
    if (n + 2 >= data.length) return;
    // Cubic between samples: a straight line dulls exactly the shine wanted here.
    const x = pos - n;
    const [a, b, c, d] = [n > 0 ? data[n - 1] : 0, data[n], data[n + 1], data[n + 2]];
    const v = b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)));
    out[i] += v * gain * Math.exp(-(i - start) / RATE / decay);
  }
}

/** One note, from whichever recording is nearest so none is stretched far. */
function note(out, instrument, { freq, ...rest }) {
  const far = ([pitch]) => Math.abs(Math.log(freq / pitch));
  const [pitch, data] = instrument.reduce((best, s) => (far(s) < far(best) ? s : best));
  play(out, data, { ...rest, speed: freq / pitch });
}

/** Adds a decaying sine into `out`, sliding from `freq` to `to`: the one thing here that is drawn, for the pops. */
function partial(out, { at = 0, freq, to = freq, gain, decay, attack = 0.001 }) {
  const start = Math.round(at * RATE);
  let phase = 0;
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / RATE;
    // Any glide is over within the first few hundredths, where the ear reads
    // it as the shape of the hit rather than as a note bending.
    const f = to + (freq - to) * Math.exp(-t / 0.03);
    phase += (2 * Math.PI * f) / RATE;
    out[i] += Math.sin(phase) * gain * Math.min(1, t / attack) * Math.exp(-t / decay);
  }
}

/** A piece put down on a wooden board. `freq` is the hollow under it. */
function knock(out, { at = 0, click, freq, gain = 1 }) {
  play(out, CLICKS[click], { at, gain: gain * 0.7 });
  note(out, SLIT, { at, freq, gain: gain * 0.75 });
  note(out, MARIMBA, { at, freq, gain: gain * 0.3, decay: 0.05 });
}

/** A note she has earned: struck, plucked and shining all at once. */
function chime(out, { at = 0, freq, gain = 1 }) {
  note(out, MARIMBA, { at, freq, gain: gain * 0.7 });
  note(out, HARP, { at, freq, gain: gain * 0.5 });
  note(out, GLOCK, { at, freq: freq * 2, gain: gain * 0.4, decay: 0.5 });
}

/** Dust falling: a bell tree, brushed. */
const dust = (out, { at, gain }) => play(out, BELL_TREE, { at, gain, speed: BELL_TREE_SPEED });

/** Sparks thrown off a note: the scale climbing away from it, each fainter than the last. */
function sparks(out, { at, freq, count, gain, step = 0.055 }) {
  const from = SCALE.indexOf(freq);
  for (let i = 0; i < count; i++) {
    const up = SCALE[Math.min(from + i, SCALE.length - 1)];
    note(out, GLOCK, { at: at + i * step, freq: up, gain: gain * 0.78 ** i, decay: 0.3 });
  }
}

/**
 * A small room round the sound: Schroeder's, four echoes looping at lengths
 * that share no factor, then smeared. A dry sound seems to come from inside
 * the phone and this puts it on the table.
 */
function room(out, wet) {
  const loops = [1309, 1637, 1811, 1931].map((n) => ({ line: new Float64Array(n), low: 0 }));
  const smears = [221, 556].map((n) => new Float64Array(n));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (const loop of loops) {
      const at = i % loop.line.length;
      const echo = loop.line[at];
      // Each trip round loses its top, as it does off a real wall.
      loop.low += 0.6 * (echo - loop.low);
      loop.line[at] = out[i] + loop.low * 0.74;
      sum += echo;
    }
    sum /= loops.length;
    for (const line of smears) {
      const at = i % line.length;
      const held = line[at];
      line[at] = sum + held * 0.5;
      sum = held - line[at] * 0.5;
    }
    out[i] += sum * wet;
  }
}

/** One finished sound: the drawing of it, how loud its peak is, how long it runs, and how much room is on it. */
const sound = (seconds, peak, wet, draw) => {
  const out = silence(seconds);
  draw(out);
  room(out, wet);
  return { out, peak };
};

const move = (click, freq) => sound(0.32, 0.5, 0.25, (o) => knock(o, { click, freq }));

// Two knocks, one piece hitting another and then the board. The same whoever
// does the taking, so it can never mean "wrong", and on one note rather than
// falling, for the same reason.
const take = (click, freq) =>
  sound(0.5, 0.68, 0.3, (o) => {
    play(o, CLICKS[2], { gain: 0.8, speed: 1.15 });
    note(o, SLIT, { freq: A4, gain: 0.35 });
    knock(o, { at: 0.07, click, freq, gain: 1 });
    note(o, MARIMBA, { at: 0.07, freq, gain: 0.55, decay: 0.12 });
  });

// The knock under it is the piece landing on the star, and on the win card it
// is the star landing on the card. Each throws one more spark than the last.
const star = (freq, nth) =>
  sound(1.3, 0.62, 0.4, (o) => {
    knock(o, { click: 0, freq: C5, gain: 0.45 });
    chime(o, { freq });
    sparks(o, { at: 0.075, freq: SCALE[SCALE.indexOf(freq) + 5], count: 2 + nth, gain: 0.34 });
    dust(o, { at: 0.03, gain: 0.04 * nth });
  });

/**
 * The one place loudness is decided. What happens most is quietest: a move
 * happens a hundred times a sitting and a sticker once.
 */
const SOUNDS = {
  // A piece put down. Three of them, taken in turn: the same knock a hundred
  // times running is a machine, and a real board never makes one twice.
  move1: move(0, A4),
  move2: move(1, G4),
  move3: move(0, C5),

  take1: take(1, G4),
  take2: take(0, A4),

  // Stars, climbing: the first she takes is the first note, and so on up.
  // The win card's three slams are the first three.
  star1: star(C5, 1),
  star2: star(E5, 2),
  star3: star(G5, 3),
  star4: star(C6, 4),
  star5: star(E6, 5),

  // A harp swept upwards, for a whole board lighting up, landing on a chord.
  wave: sound(1.9, 0.6, 0.45, (o) => {
    const run = SCALE.slice(SCALE.indexOf(C5), SCALE.indexOf(C7));
    run.forEach((freq, i) => {
      note(o, HARP, { at: i * 0.05, freq, gain: 0.4 + i * 0.03 });
      note(o, MARIMBA, { at: i * 0.05, freq, gain: 0.3, decay: 0.15 });
    });
    const top = run.length * 0.05;
    [C6, E6, G6].forEach((freq, i) => note(o, HARP, { at: top + i * 0.012, freq, gain: 0.45 }));
    [C7, E7].forEach((freq) => note(o, GLOCK, { at: top, freq, gain: 0.4 }));
    dust(o, { at: top * 0.5, gain: 0.16 });
  }),

  // An achievement: a fanfare, da-da-DAAA, the last a whole chord.
  award: sound(2.0, 0.62, 0.45, (o) => {
    chime(o, { freq: G5, gain: 0.55 });
    chime(o, { at: 0.12, freq: G5, gain: 0.6 });
    [C5, E5, G5, C6].forEach((freq, i) => chime(o, { at: 0.26 + i * 0.014, freq, gain: 0.7 }));
    sparks(o, { at: 0.42, freq: C6, count: 6, gain: 0.35, step: 0.065 });
    dust(o, { at: 0.26, gain: 0.2 });
  }),

  // A sticker chosen: it pops off its sheet and glitters. The brightest thing here.
  sticker: sound(1.9, 0.62, 0.45, (o) => {
    partial(o, { freq: 320, to: 760, gain: 0.7, decay: 0.035, attack: 0.003 });
    [C6, E6, G6].forEach((freq, i) => {
      note(o, GLOCK, { at: 0.07 + i * 0.065, freq, gain: 0.55 });
      note(o, HARP, { at: 0.07 + i * 0.065, freq, gain: 0.5 });
    });
    [C7, E7, G7].forEach((freq, i) => note(o, GLOCK, { at: 0.27 + i * 0.02, freq, gain: 0.45 }));
    note(o, MARIMBA, { at: 0.27, freq: C6, gain: 0.5 });
    dust(o, { at: 0.2, gain: 0.35 });
  }),

  // A sticker pressed onto the picture, and peeled off again: one round pop
  // with a tap of the paper under it, and the same pop falling. Hardly any
  // wood, because a sticker is not.
  stick: sound(0.3, 0.52, 0.25, (o) => {
    partial(o, { freq: 300, to: 660, gain: 1, decay: 0.032, attack: 0.003 });
    partial(o, { at: 0.004, freq: 620, to: 1320, gain: 0.3, decay: 0.02, attack: 0.003 });
    play(o, CLICKS[1], { at: 0.028, gain: 0.3 });
    note(o, MARIMBA, { at: 0.028, freq: E5, gain: 0.3, decay: 0.05 });
  }),
  peel: sound(0.3, 0.44, 0.25, (o) => {
    partial(o, { freq: 700, to: 300, gain: 1, decay: 0.04, attack: 0.003 });
    partial(o, { freq: 1400, to: 620, gain: 0.25, decay: 0.022, attack: 0.003 });
    note(o, MARIMBA, { freq: C5, gain: 0.2, decay: 0.04 });
  }),
};

/** How hard the peaks are leaned on. Much above 2 and chords start to growl. */
const PRESS = 1.6;

/** 16-bit mono PCM. See the note in `src/ui/sounds.ts` for why it is not compressed. */
function wav({ out, peak }) {
  const loudest = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  // Longer sounds get a longer way out, so a ringing tail is never cut off.
  const fade = out.length * 0.35;
  const data = Buffer.alloc(out.length * 2);
  out.forEach((v, i) => {
    // The end goes to exactly zero, or the file ends on a tick.
    const tail = Math.min(1, (out.length - 1 - i) / fade) ** 2;
    // Leaning on the peaks a little, the way tape does: the hit stays a hit and
    // everything ringing behind it comes up, which is what makes it sound big.
    const pressed = Math.tanh((v / loudest) * PRESS) / Math.tanh(PRESS);
    data.writeInt16LE(Math.round(pressed * peak * tail * 32767), i * 2);
  });

  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) rmSync(join(OUT, file));

let total = 0;
for (const [name, spec] of Object.entries(SOUNDS)) {
  const file = wav(spec);
  total += file.length;
  writeFileSync(join(OUT, `${name}.wav`), file);
}
console.log(`${Object.keys(SOUNDS).length} sounds, ${Math.round(total / 1024)} kB`);
