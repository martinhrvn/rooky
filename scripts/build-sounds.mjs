/**
 * Builds every sound in the app into `assets/sounds/`.
 *
 *   node scripts/build-sounds.mjs
 *
 * Synthesised from scratch rather than sampled, so there is no licence to
 * track and nothing to attribute: the sounds are this file. The output is
 * committed so nobody needs to run it to build the app, which makes the WAVs
 * look editable and they are not — the next run reverts anything done to them.
 *
 * Two instruments, and that is the whole palette:
 *
 * - **wood**, for a piece meeting the board. It is the board that makes the
 *   sound, so it is the walnut one and not a click from a phone.
 * - **a marimba**, for anything she has earned. Also wood, so the two belong
 *   to the same table.
 *
 * Every pitched note comes from one C major pentatonic scale, because on the
 * win card the stars, the achievement and the sticker can all sound over each
 * other — in one scale with no semitones, no two of them can ever clash.
 *
 * No dependencies and no randomness between runs: the noise is seeded, so a
 * re-run with nothing changed writes byte-identical files.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');

/** Half of CD rate: nothing here has anything to say above 11 kHz, and it halves the bundle. */
const RATE = 22050;

const C5 = 523.25;
const E5 = 659.26;
const G5 = 783.99;
const A5 = 880.0;
const C6 = 1046.5;
const D6 = 1174.66;
const E6 = 1318.51;
const G6 = 1567.98;

/** A buffer of silence, in seconds. */
const silence = (seconds) => new Float64Array(Math.round(seconds * RATE));

/** Adds a decaying sine into `out`, starting at `at` seconds. */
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

/** A burst of low-passed noise: the contact itself, before anything rings. */
function contact(out, { at = 0, gain, decay, cutoff, seed }) {
  let a = seed >>> 0;
  const start = Math.round(at * RATE);
  const k = 1 - Math.exp((-2 * Math.PI * cutoff) / RATE);
  let low = 0;
  for (let i = start; i < out.length; i++) {
    // mulberry32, the same generator `src/game/random.ts` uses.
    a = (a + 0x6d2b79f5) >>> 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    const noise = (((r ^ (r >>> 14)) >>> 0) / 4294967296) * 2 - 1;
    low += k * (noise - low);
    out[i] += low * gain * Math.exp(-(i - start) / RATE / decay);
  }
}

/**
 * A wooden piece put down on a wooden board. `pitch` is roughly how big the
 * piece is — and higher than a real one, because a phone's speaker has almost
 * nothing below 500 Hz and a truthful knock would come out as a faint click.
 */
function wood(out, { at = 0, pitch, gain = 1, seed }) {
  contact(out, { at, gain: gain * 1.1, decay: 0.006, cutoff: 3800, seed });
  // Not a harmonic series: wood rings on ratios nothing sings at, which is
  // what makes this a knock and not a note.
  partial(out, { at, freq: pitch * 1.25, to: pitch, gain: gain * 0.75, decay: 0.034 });
  partial(out, { at, freq: pitch * 2.42, gain: gain * 0.3, decay: 0.017 });
  partial(out, { at, freq: pitch * 4.1, gain: gain * 0.12, decay: 0.008 });
}

/** One marimba bar. The fourth-harmonic partial is what a real bar is tuned to. */
function bar(out, { at = 0, freq, gain = 1, decay = 0.2, seed = 7 }) {
  contact(out, { at, gain: gain * 0.18, decay: 0.005, cutoff: 2500, seed });
  partial(out, { at, freq, gain: gain * 0.8, decay, attack: 0.002 });
  partial(out, { at, freq: freq * 2, gain: gain * 0.1, decay: decay * 0.6, attack: 0.002 });
  partial(out, { at, freq: freq * 3.98, gain: gain * 0.16, decay: decay * 0.22 });
}

/** One finished sound: the drawing of it, how loud its peak is, and how long it runs. */
const sound = (seconds, peak, draw) => {
  const out = silence(seconds);
  draw(out);
  return { out, peak };
};

const star = (freq) => sound(0.75, 0.6, (o) => bar(o, { freq }));

/**
 * The one place loudness is decided. What happens most is quietest: a move
 * happens a hundred times a sitting and a sticker once.
 */
const SOUNDS = {
  // A piece put down.
  move: sound(0.2, 0.5, (o) => wood(o, { pitch: 480, seed: 1 })),

  // A piece taken: two knocks, one piece hitting another and then the board.
  // The same whoever does the taking, so it can never mean "wrong".
  take: sound(0.3, 0.68, (o) => {
    wood(o, { pitch: 610, gain: 0.7, seed: 2 });
    wood(o, { at: 0.062, pitch: 360, seed: 3 });
  }),

  // Stars, climbing: the first she takes is the first note, and so on up.
  // The win card's three slams are the first three.
  star1: star(C5),
  star2: star(E5),
  star3: star(G5),
  star4: star(C6),
  star5: star(E6),

  // A run up the bars, for a whole board lighting up.
  wave: sound(1.1, 0.55, (o) => {
    [C5, E5, G5, A5, C6, D6, E6, G6].forEach((freq, i) =>
      bar(o, { at: i * 0.055, freq, gain: 0.5 + i * 0.05, decay: 0.14 + i * 0.012, seed: 20 + i }),
    );
  }),

  // An achievement: two notes, the second held.
  award: sound(1.1, 0.55, (o) => {
    bar(o, { freq: G5, gain: 0.75, decay: 0.14 });
    bar(o, { at: 0.13, freq: C6, decay: 0.3 });
    bar(o, { at: 0.13, freq: E6, gain: 0.45, decay: 0.26 });
  }),

  // A sticker chosen: a quick sparkle upwards, the brightest thing here.
  sticker: sound(1.0, 0.6, (o) => {
    [C6, E6, G6].forEach((freq, i) => bar(o, { at: 0.05 + i * 0.07, freq, gain: 0.7, decay: 0.18 }));
    bar(o, { at: 0.26, freq: C6 * 2, gain: 0.5, decay: 0.24 });
  }),

  // A sticker pressed onto the picture, and peeled off again: one small round
  // pop, and the same pop falling. Not wood, because a sticker is not.
  stick: sound(0.16, 0.5, (o) =>
    partial(o, { freq: 300, to: 620, gain: 1, decay: 0.03, attack: 0.003 }),
  ),
  peel: sound(0.18, 0.42, (o) =>
    partial(o, { freq: 640, to: 300, gain: 1, decay: 0.035, attack: 0.003 }),
  ),
};

/** 16-bit mono PCM. See the note in `src/ui/sounds.ts` for why it is not compressed. */
function wav({ out, peak }) {
  const loudest = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const fade = Math.round(0.02 * RATE);
  const data = Buffer.alloc(out.length * 2);
  out.forEach((v, i) => {
    // The last few milliseconds go to exactly zero, or the file ends on a tick.
    const tail = Math.min(1, (out.length - 1 - i) / fade);
    data.writeInt16LE(Math.round((v / loudest) * peak * tail * 32767), i * 2);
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
