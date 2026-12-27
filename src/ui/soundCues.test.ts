import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { parseFen } from '../chess/board';
import { parseSquare } from '../chess/types';
import { RECORDINGS, moveSound, recordingFor, starNote } from './soundCues';

const FILES: string[] = Object.values(RECORDINGS).flat();

describe('the sound files', () => {
  it('has exactly one for every recording', () => {
    // A name with no file breaks the bundle; a file with no name ships unheard.
    const files = readdirSync('assets/sounds').sort();
    expect(files).toEqual(FILES.map((name) => `${name}.wav`).sort());
  });

  it('names no two that Android would file as the same resource', () => {
    // Release builds lowercase the name and drop everything but [a-z0-9_].
    const resources = FILES.map((n) => n.toLowerCase().replace(/[^a-z0-9_]/g, ''));
    expect(new Set(resources).size).toBe(FILES.length);
  });
});

describe('recordings', () => {
  it('takes turns, so no two moves running sound the same', () => {
    expect([0, 1, 2, 3].map((n) => recordingFor('move', n))).toEqual(['move1', 'move2', 'move3', 'move1']);
  });

  it('repeats the only one a sound has', () => {
    expect([0, 1].map((n) => recordingFor('award', n))).toEqual(['award', 'award']);
  });
});

describe('star notes', () => {
  it('climbs, one note a star', () => {
    expect([0, 1, 2].map(starNote)).toEqual(['star1', 'star2', 'star3']);
  });

  it('stays on the top note rather than running out', () => {
    expect(starNote(4)).toBe('star5');
    expect(starNote(12)).toBe('star5');
  });
});

describe('what a move sounds like', () => {
  // White rook a1, black knight a5.
  const { board } = parseFen('8/8/8/n7/8/8/8/R7 w');
  const a1 = parseSquare('a1');

  it('is a knock on an empty square', () => {
    expect(moveSound(board, { from: a1, to: parseSquare('a3') })).toBe('move');
  });

  it('is a capture when something was standing there', () => {
    expect(moveSound(board, { from: a1, to: parseSquare('a5') })).toBe('take');
  });

  it('is the same capture when it is hers that is taken', () => {
    expect(moveSound(board, { from: parseSquare('a5'), to: a1 })).toBe('take');
  });

  it('is the star when there was one', () => {
    const to = parseSquare('a3');
    expect(moveSound(board, { from: a1, to }, { taken: true, collected: 1 })).toBe('star1');
    expect(moveSound(board, { from: a1, to }, { taken: true, collected: 3 })).toBe('star3');
    expect(moveSound(board, { from: a1, to }, { taken: false, collected: 3 })).toBe('move');
  });
});
