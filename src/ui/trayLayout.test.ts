import { describe, expect, it } from 'vitest';

import { PILE_GAP, PILE_PAD, SLOT, pileBoxes, scrollToSticker } from './trayLayout';

const pile = <Id extends string>(id: Id, n: number) => ({
  id,
  stickerIds: Array.from({ length: n }, (_, i) => `${id}${i}`),
});

const piles = [pile('a', 1), pile('b', 9), pile('c', 4), pile('d', 2)];
const boxes = pileBoxes(piles);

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
});

describe('scrollToSticker', () => {
  it('leaves the neighbouring column in view', () => {
    const x = scrollToSticker(boxes, piles, 'b6');
    expect(x).toBe(boxes[1].x - PILE_GAP + 2 * SLOT);
  });

  it('never scrolls off the front', () => {
    expect(scrollToSticker(boxes, piles, 'a0')).toBe(0);
    expect(scrollToSticker(boxes, piles, 'nobody')).toBe(0);
  });
});
