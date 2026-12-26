import type { Board } from '../chess/board';
import { pieceAt } from '../chess/board';
import type { Move } from '../game/types';

/**
 * Which sound a moment makes. Pure, so it is tested without a speaker; the
 * playing is in `sounds.ts`.
 *
 * Every name here is a file in `assets/sounds/`, drawn by
 * `scripts/build-sounds.mjs`.
 */
export const SOUND_NAMES = [
  'move',
  'take',
  'star1',
  'star2',
  'star3',
  'star4',
  'star5',
  'wave',
  'award',
  'sticker',
  'stick',
  'peel',
] as const;

export type SoundName = (typeof SOUND_NAMES)[number];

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
