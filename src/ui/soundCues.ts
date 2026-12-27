import type { Board } from '../chess/board';
import { pieceAt } from '../chess/board';
import type { Move } from '../game/types';

/**
 * Which sound a moment makes, and the recordings each one has. Pure, so it is
 * tested without a speaker; the playing is in `sounds.ts`.
 *
 * Every recording here is a file in `assets/sounds/`, mixed by
 * `scripts/build-sounds.mjs`. The two that happen all day long have several,
 * played in turn: the same knock a hundred times running sounds like a
 * machine, and a real board never makes one twice.
 */
export const RECORDINGS = {
  move: ['move1', 'move2', 'move3'],
  take: ['take1', 'take2'],
  star1: ['star1'],
  star2: ['star2'],
  star3: ['star3'],
  star4: ['star4'],
  star5: ['star5'],
  wave: ['wave'],
  award: ['award'],
  sticker: ['sticker'],
  stick: ['stick'],
  peel: ['peel'],
} as const satisfies Record<string, readonly string[]>;

export type SoundName = keyof typeof RECORDINGS;
export type Recording = (typeof RECORDINGS)[SoundName][number];

/** Which recording to play the `nth` time a sound is heard, counting from 0. */
export function recordingFor(name: SoundName, nth: number): Recording {
  const all: readonly Recording[] = RECORDINGS[name];
  return all[nth % all.length];
}

const STAR_NOTES = ['star1', 'star2', 'star3', 'star4', 'star5'] as const satisfies readonly SoundName[];

/**
 * The note for the `nth` star, counting from 0. They climb, so a level's stars
 * are a little tune going up and the win card's three are its first three
 * notes. Past the top it stays on the top one.
 */
export const starNote = (nth: number): SoundName =>
  STAR_NOTES[Math.min(Math.max(nth, 0), STAR_NOTES.length - 1)];

/**
 * What a completed move sounds like: one sound, the most interesting thing
 * that happened.
 *
 * Read off the board *before* it, because afterwards whatever was standing on
 * the square is gone. Nothing here asks whose move it was — a capture sounds
 * the same whoever makes it, so it can never come to mean "you were wrong".
 */
export function moveSound(
  before: Board,
  move: Move,
  stars?: { readonly taken: boolean; readonly collected: number },
): SoundName {
  if (stars?.taken) return starNote(stars.collected - 1);
  return pieceAt(before, move.to) ? 'take' : 'move';
}
