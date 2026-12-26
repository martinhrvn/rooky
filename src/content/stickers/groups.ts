/**
 * What kind of thing a sticker is, for finding it again in the drawer.
 *
 * OpenMoji's own five groups are an adult's filing system: `objects` holds a
 * guitar beside a wrench beside a ballgown, and `travel-places` holds the moon
 * beside a bus. These eight are the words a child would sort by, built out of
 * OpenMoji's *subgroups* so that nothing is filed by hand one at a time.
 *
 * Pure presentation. Nothing here is stored, so a subgroup can move between
 * kinds without touching a single saved album.
 */

import { CANDIDATES } from './catalogue';
import { stickerById } from './index';

export type StickerGroupId =
  | 'animals'
  | 'nature'
  | 'food'
  | 'vehicles'
  | 'places'
  | 'clothes'
  | 'play'
  | 'things';

export interface StickerGroup {
  readonly id: StickerGroupId;
  /**
   * The sticker drawn on the drawer's tab, by OpenMoji hexcode.
   *
   * A fixed emblem rather than the first one she won, because a tab is found
   * by its picture and its place, and neither may change under her. It has to
   * be something still on offer, or its artwork is not in the bundle —
   * `groups.test.ts` checks that.
   */
  readonly emblem: string;
  /** OpenMoji `group/subgroup`, in the order they lie in the compartment. */
  readonly subgroups: readonly string[];
}

/**
 * In drawer order, which is also tab order. **Append rather than reorder**:
 * position is most of how a non-reader finds a tab again.
 *
 * Subgroups that curation excludes are listed too. She may own one from before
 * it was dropped, and it still has to have somewhere to be.
 */
export const STICKER_KINDS: readonly StickerGroup[] = [
  {
    id: 'animals',
    emblem: '1F436', // 🐶
    subgroups: [
      'animals-nature/animal-mammal',
      'animals-nature/animal-bird',
      'animals-nature/animal-marine',
      'animals-nature/animal-reptile',
      'animals-nature/animal-amphibian',
      'animals-nature/animal-bug',
    ],
  },
  {
    id: 'nature',
    emblem: '1F33B', // 🌻
    subgroups: [
      'animals-nature/plant-flower',
      'animals-nature/plant-other',
      'travel-places/sky-weather',
      'travel-places/place-geographic',
      'travel-places/place-map',
    ],
  },
  {
    id: 'food',
    emblem: '1F34E', // 🍎
    subgroups: [
      'food-drink/food-fruit',
      'food-drink/food-vegetable',
      'food-drink/food-sweet',
      'food-drink/food-prepared',
      'food-drink/food-asian',
      'food-drink/drink',
      'food-drink/dishware',
    ],
  },
  {
    id: 'vehicles',
    emblem: '1F697', // 🚗
    subgroups: [
      'travel-places/transport-ground',
      'travel-places/transport-air',
      'travel-places/transport-water',
    ],
  },
  {
    id: 'places',
    emblem: '1F3E0', // 🏠️
    subgroups: [
      'travel-places/place-building',
      'travel-places/place-religious',
      'travel-places/place-other',
      'travel-places/hotel',
    ],
  },
  {
    id: 'clothes',
    emblem: '1F455', // 👕
    subgroups: ['objects/clothing'],
  },
  {
    id: 'play',
    emblem: '26BD', // ⚽️
    subgroups: [
      'activities/sport',
      'activities/game',
      'activities/event',
      'activities/award-medal',
      'activities/arts-crafts',
      'objects/musical-instrument',
      'objects/music',
      'objects/sound',
    ],
  },
  {
    id: 'things',
    emblem: '1F528', // 🔨
    subgroups: [
      'objects/tool',
      'objects/household',
      'objects/writing',
      'objects/book-paper',
      'objects/light-video',
      'objects/science',
      'objects/other-object',
      'objects/computer',
      'objects/phone',
      'objects/office',
      'objects/money',
      'objects/mail',
      'objects/lock',
      'objects/medical',
      'travel-places/time',
    ],
  },
];

/** `group/subgroup` -> which kind it is, and where it lies within that kind. */
const bySubgroup = new Map<string, { readonly id: StickerGroupId; readonly order: number }>(
  STICKER_KINDS.flatMap(({ id, subgroups }) =>
    subgroups.map((subgroup, order) => [subgroup, { id, order }] as const),
  ),
);

/**
 * Single stickers OpenMoji files somewhere a child would not look.
 *
 * Keep this short: it is for the odd one out, and a list of dozens would mean
 * the subgroup itself is under the wrong kind.
 */
const EXCEPTIONS: Readonly<Record<string, string>> = {
  '1F6D9': 'travel-places/place-building', // 🛙 lighthouse, filed as water transport
};

const catalogueOrder = new Map<string, number>(CANDIDATES.map((s, i) => [s.id, i]));

const placeOf = (stickerId: string) => {
  const sticker = stickerById(stickerId);
  const found = bySubgroup.get(
    EXCEPTIONS[sticker.id] ?? `${sticker.group}/${sticker.subgroup}`,
  );
  return {
    // `things` is the catch-all, so a subgroup OpenMoji adds later puts a
    // sticker in the wrong compartment rather than losing it. The test is what
    // stops that shipping.
    group: found?.id ?? 'things',
    order: found?.order ?? Number.MAX_SAFE_INTEGER,
    index: catalogueOrder.get(sticker.id) ?? 0,
  };
};

/** Which kind a sticker is. */
export const groupOf = (stickerId: string): StickerGroupId => placeOf(stickerId).group;

export interface StickerPile {
  readonly id: StickerGroupId;
  readonly stickerIds: readonly string[];
}

/**
 * An album sorted into its kinds, in drawer order, leaving out empty ones.
 *
 * Inside a kind, like lies next to like — the cats together, then the birds —
 * rather than in the order she won them. A drawer is searched by what a thing
 * *is*; when she won it is not something she can see.
 */
export function sortAlbum(album: readonly string[]): readonly StickerPile[] {
  const placed = album
    .map((stickerId) => ({ stickerId, ...placeOf(stickerId) }))
    .sort((a, b) => a.order - b.order || a.index - b.index);

  return STICKER_KINDS.map(({ id }) => ({
    id,
    stickerIds: placed.filter((s) => s.group === id).map((s) => s.stickerId),
  })).filter((pile) => pile.stickerIds.length > 0);
}
