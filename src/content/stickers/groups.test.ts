import { describe, expect, it } from 'vitest';

import { CANDIDATES } from './catalogue';
import { STICKER_KINDS, groupOf, sortAlbum } from './groups';
import { STICKERS } from './index';

const FOX = '1F98A';
const CAT = '1F431';
const DUCK = '1F986';
const BUS = '1F68C';
const PIZZA = '1F355';

describe('the kinds of sticker', () => {
  it('files every subgroup in the catalogue, excluded ones included', () => {
    // The whole candidate list, not the curated one: a sticker she won before
    // curation dropped it still needs a compartment to be in.
    const filed = new Set(STICKER_KINDS.flatMap((k) => k.subgroups));
    const missing = new Set(
      CANDIDATES.map((s) => `${s.group}/${s.subgroup}`).filter((key) => !filed.has(key)),
    );
    expect([...missing]).toEqual([]);
  });

  it('files no subgroup twice', () => {
    const all = STICKER_KINDS.flatMap((k) => k.subgroups);
    expect(new Set(all).size).toBe(all.length);
  });

  it('files a lighthouse as a building, whatever OpenMoji calls it', () => {
    const lighthouse = CANDIDATES.find((s) => s.name === 'lighthouse')!;
    expect(groupOf(lighthouse.id)).toBe('places');
  });

  it('puts an emblem on each tab that is on offer and belongs to that kind', () => {
    // Artwork is only bundled for stickers on offer, so an excluded emblem
    // would quietly become a system emoji.
    const offered = new Set<string>(STICKERS.map((s) => s.id));
    for (const { id, emblem } of STICKER_KINDS) {
      expect(offered.has(emblem), `${id} emblem ${emblem}`).toBe(true);
      expect(groupOf(emblem)).toBe(id);
    }
  });

  it('has something to win in every kind, so no tab is dead for good', () => {
    const winnable = new Set(STICKERS.map((s) => groupOf(s.id)));
    expect(winnable.size).toBe(STICKER_KINDS.length);
  });
});

describe('sortAlbum', () => {
  it('has nothing to show for an empty album', () => {
    expect(sortAlbum([])).toEqual([]);
  });

  it('piles like with like, in drawer order, and leaves out empty kinds', () => {
    const piles = sortAlbum([BUS, DUCK, PIZZA, FOX]);
    expect(piles.map((p) => p.id)).toEqual(['animals', 'food', 'vehicles']);
  });

  it('keeps the mammals together whatever order they were won in', () => {
    const [animals] = sortAlbum([FOX, DUCK, CAT]);
    expect(animals.stickerIds).toEqual([FOX, CAT, DUCK]);
    expect(sortAlbum([DUCK, CAT, FOX])).toEqual([animals]);
  });

  it('never loses one, even an id it does not know', () => {
    const album = [...CANDIDATES.map((s) => s.id as string), 'from-the-future'];
    const sorted = sortAlbum(album).flatMap((p) => p.stickerIds);
    expect([...sorted].sort()).toEqual([...album].sort());
  });
});
