/**
 * The pure half of the sticker drawer: where each compartment lies along the
 * strip, and so where to scroll to for one sticker.
 *
 * Worked out rather than measured. Every slot is the same size, so a position
 * is arithmetic — and arithmetic is right on the first frame, where a dozen
 * `onLayout` callbacks would arrive one at a time after it.
 */

/** Two rows deep: twice as much in view as one, for a thumb's worth of height. */
export const ROWS = 2;
export const SLOT = 60;
/** Between a compartment's edge and its stickers. */
export const PILE_PAD = 4;
/** Between one compartment and the next, and at each end of the strip. */
export const PILE_GAP = 6;

export const PILE_HEIGHT = ROWS * SLOT + 2 * PILE_PAD;

export interface PileBox<Id extends string = string> {
  readonly id: Id;
  readonly x: number;
  readonly width: number;
}

/** Where each compartment lies, left to right. */
export function pileBoxes<Id extends string>(
  piles: readonly { readonly id: Id; readonly stickerIds: readonly string[] }[],
): readonly PileBox<Id>[] {
  let x = PILE_GAP;
  return piles.map(({ id, stickerIds }) => {
    const width = Math.ceil(stickerIds.length / ROWS) * SLOT + 2 * PILE_PAD;
    const box = { id, x, width };
    x += width + PILE_GAP;
    return box;
  });
}

/**
 * Where to scroll so one sticker is in view, with a column before it so she
 * can see what it is lying next to.
 */
export function scrollToSticker(
  boxes: readonly PileBox[],
  piles: readonly { readonly id: string; readonly stickerIds: readonly string[] }[],
  stickerId: string,
): number {
  const pile = piles.find((p) => p.stickerIds.includes(stickerId));
  const box = boxes.find((b) => b.id === pile?.id);
  if (!pile || !box) return 0;
  const column = Math.floor(pile.stickerIds.indexOf(stickerId) / ROWS);
  return Math.max(0, box.x - PILE_GAP + (column - 1) * SLOT);
}
