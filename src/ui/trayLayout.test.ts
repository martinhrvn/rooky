import { describe, expect, it } from 'vitest';

import {
  PILE_GAP,
  PILE_PAD,
  SLOT,
  pileAt,
  pileBoxes,
  scrollToPile,
  scrollToSticker,
  stripWidth,
} from './trayLayout';

const pile = <Id extends string>(id: Id, n: number) => ({
  id,
  stickerIds: Array.from({ length: n }, (_, i) => `${id}${i}`),
});

const piles = [pile('a', 1), pile('b', 9), pile('c', 4), pile('d', 2)];
const boxes = pileBoxes(piles);
const total = stripWidth(boxes);
const VIEW = 300;

describe('pileBoxes', () => {
  it('fills two rows before starting another column', () => {
    const columns = boxes.map((b) => (b.width - 2 * PILE_PAD) / SLOT);
    expect(columns).toEqual([1, 5, 2, 1]);
  });

  it('lays compartments end to end with the same gap between each', () => {
    expect(boxes[0].x).toBe(PILE_GAP);
    for (let i = 1; i < boxes.length; i += 1) {
      expect(boxes[i].x - (boxes[i - 1].x + boxes[i - 1].width)).toBe(PILE_GAP);
    }
  });

  it('is no width at all with nothing in it', () => {
    expect(stripWidth(pileBoxes([]))).toBe(0);
  });
});

describe('pileAt', () => {
  it('lights no tab when everything is already in view', () => {
    expect(pileAt(boxes, 0, total)).toBeNull();
    expect(pileAt([], 0, VIEW)).toBeNull();
  });

  it('lights nothing before the strip has been measured', () => {
    expect(pileAt(boxes, 0, 0)).toBeNull();
  });

  it('follows the leading edge', () => {
    expect(pileAt(boxes, 0, VIEW)).toBe('a');
    expect(pileAt(boxes, scrollToPile(boxes, 'b'), VIEW)).toBe('b');
  });

  it('lights the last one at the end, which can never reach the leading edge', () => {
    expect(scrollToPile(boxes, 'd')).toBeGreaterThan(total - VIEW);
    expect(pileAt(boxes, total - VIEW, VIEW)).toBe('d');
  });
});

describe('scrollToSticker', () => {
  it('leaves the neighbouring column in view', () => {
    const x = scrollToSticker(boxes, piles, 'b6');
    expect(x).toBe(scrollToPile(boxes, 'b') + 2 * SLOT);
  });

  it('never scrolls off the front', () => {
    expect(scrollToSticker(boxes, piles, 'a0')).toBe(0);
    expect(scrollToSticker(boxes, piles, 'nobody')).toBe(0);
  });
});
