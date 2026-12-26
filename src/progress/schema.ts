import type { Tier } from '../game/types';

/** Every difficulty is on unless a parent says otherwise. */
export const DEFAULT_MAX_TIER: Tier = 3;

/**
 * Bump whenever the persisted shape changes, and add a matching branch to
 * `migrate` in store.ts. This ships from day one on purpose: retrofitting
 * migrations later is how you end up wiping a kid's saved progress.
 */
export const PROGRESS_VERSION = 8;

/**
 * Avatars, so a profile is recognisable without reading.
 *
 * Emoji rather than chess pieces: twelve pieces all read as "a small dark
 * shape" at avatar size, and the app is already made entirely of them, so a
 * piece would be more furniture rather than *her*. A fox is memorable, and
 * choosing one is something a four-year-old can do alone.
 *
 * The system draws these, so there are no assets and no licence to track.
 */
export const AVATARS = [
  { id: 'fox', emoji: '🦊', name: 'Fox' },
  { id: 'frog', emoji: '🐸', name: 'Frog' },
  { id: 'cat', emoji: '🐱', name: 'Cat' },
  { id: 'unicorn', emoji: '🦄', name: 'Unicorn' },
  { id: 'octopus', emoji: '🐙', name: 'Octopus' },
  { id: 'penguin', emoji: '🐧', name: 'Penguin' },
  { id: 'bear', emoji: '🐻', name: 'Bear' },
  { id: 'panda', emoji: '🐼', name: 'Panda' },
  { id: 'lion', emoji: '🦁', name: 'Lion' },
  { id: 'owl', emoji: '🦉', name: 'Owl' },
  { id: 'dragon', emoji: '🐲', name: 'Dragon' },
  { id: 'rocket', emoji: '🚀', name: 'Rocket' },
] as const satisfies readonly { id: string; emoji: string; name: string }[];

export type Avatar = (typeof AVATARS)[number];

/**
 * Stored on the profile. The **id**, never the character — so the set can
 * change later without orphaning saved profiles.
 */
export type AvatarId = Avatar['id'];

/**
 * Falls back to the first avatar for an id it does not recognise, which is
 * what stops an unknown stored value rendering as an empty chip.
 */
export const avatarById = (id: string): Avatar =>
  AVATARS.find((avatar) => avatar.id === id) ?? AVATARS[0];

export interface Profile {
  readonly id: string;
  /**
   * For the adult's benefit only — it labels the profile in the parent-facing
   * screens so siblings can be told apart. A parent types it; the child never
   * has to. Stored on-device and never transmitted.
   */
  readonly name: string;
  readonly avatarId: AvatarId;
  readonly createdAt: number;
  /**
   * How far the difficulties go for this player: 1 is stars only, 2 adds the
   * danger overlay, 3 adds playing without it.
   *
   * Per profile rather than global, because siblings will differ. Lowering it
   * hides tiers rather than deleting anything — results already earned above
   * the ceiling stay stored and reappear if it is raised again.
   */
  readonly maxTier: Tier;
}

export interface LevelResult {
  readonly levelId: string;
  readonly stars: 1 | 2 | 3;
  /** Best (lowest) move count achieved — the local "highscore". */
  readonly bestMoves: number;
  readonly completedAt: number;
}

/**
 * One sticker stuck on the picture.
 *
 * `x` and `y` are the sticker's **centre**, as fractions of the canvas box —
 * never pixels. A picture made on a phone has to be the same picture on a
 * tablet, and a canvas that rearranges itself has destroyed something she made.
 */
export interface Placement {
  /** Unique within one canvas, and stable, so it is the React key too. */
  readonly key: string;
  readonly stickerId: string;
  /** 0..1 across the canvas. */
  readonly x: number;
  /** 0..1 down the canvas. */
  readonly y: number;
  /**
   * Multiple of the base size, and `1` everywhere today. It is stored anyway
   * so that pinch-to-resize — the stretch goal — needs no second migration.
   */
  readonly scale: number;
  /** Degrees, and `0` everywhere today. Same reason as `scale`. */
  readonly rotation: number;
}

/**
 * Her picture: what is stuck where, and on what.
 *
 * Back to front, so **the last placement is on top**. Moving one sends it to
 * the end, which makes "the one you touched last is on top" the whole of the
 * z-order rule — no control has to express it and nothing has to be explained.
 */
export interface CanvasState {
  readonly backgroundId: string;
  readonly placements: readonly Placement[];
}

/**
 * A plain string rather than an import from `src/ui/canvasBackgrounds`: this
 * file is the persisted shape and must stay free of anything that draws.
 * `backgroundById` falls back for an id it does not know, the same rule
 * `avatarById` and `stickerById` follow.
 */
export const DEFAULT_BACKGROUND_ID = 'hills';

export const emptyCanvas: CanvasState = {
  backgroundId: DEFAULT_BACKGROUND_ID,
  placements: [],
};

/** profileId -> some per-profile record. Every reward store has this shape. */
type ByProfile<T> = Readonly<Record<string, T>>;

export interface PersistedProgress {
  readonly activeProfileId: string | null;
  readonly profiles: readonly Profile[];
  /** profileId -> levelId -> result */
  readonly results: ByProfile<Readonly<Record<string, LevelResult>>>;

  /**
   * Lifetime XP. **One integer, and everything else is derived from it** —
   * how many stickers it has paid for, how full the bar is, which fill is
   * next. Storing "current level" alongside it would be two numbers that can
   * disagree, and the day they disagree is the day a child loses a sticker.
   */
  readonly xp: ByProfile<number>;

  /** counterId -> tally. Monotonic; nothing here ever goes down. */
  readonly counters: ByProfile<Readonly<Record<string, number>>>;

  /**
   * counterId -> current run. The one exception to the rule above.
   *
   * Resets on the **good** event — clearing the level — never on a bad one, so
   * a reset is never felt as a punishment. `earned` is what keeps a streak
   * achievement permanent once the run that won it is over.
   */
  readonly streaks: ByProfile<Readonly<Record<string, number>>>;

  /** achievementId -> when. Presence here is the whole of "pays once". */
  readonly earned: ByProfile<Readonly<Record<string, number>>>;

  /** Sticker ids owned, in the order she chose them. */
  readonly album: ByProfile<readonly string[]>;

  /**
   * The three offered but not yet chosen from.
   *
   * Persisted **before it is shown**, and that is not an optimisation. She is
   * four; she will be offered three stickers and wander off. Storing the offer
   * means it is still waiting next time she opens the album, rather than a
   * reward evaporating because something more interesting happened.
   */
  readonly pending: ByProfile<readonly string[]>;

  /**
   * The picture she made: her placements and the ground under them.
   *
   * One record rather than two sibling ones, because the stickers and the
   * background are one artefact and always change together — and because every
   * per-profile code path (`partialize`, `resetProgress`, `deleteProfile`)
   * stays one line instead of two.
   */
  readonly canvas: ByProfile<CanvasState>;

  /**
   * How many board-setup stages she has finished, in order. **One integer**,
   * for the same reason `xp` is one: which stage opens and which are reachable
   * are both derived from it (`openingStage`, `isStageOpen`), so there is no
   * second number to disagree with it. It only ever goes up.
   */
  readonly setup: ByProfile<number>;

  /**
   * The chase: how many rounds of each side she has won, in order. One integer
   * a side for the same reason `setup` is one — which round opens and which
   * are reachable both fall out of it (`openingRound`, `isRoundOpen`), and it
   * only ever goes up.
   */
  readonly chase: ByProfile<ChaseWon>;

  /**
   * Whether the app makes any sound. The one setting that is **not** per
   * profile: a grown-up turns it off because of the room they are in, and
   * handing the tablet to a sibling must not turn it back on.
   */
  readonly soundOn: boolean;
}

/** Rounds won on each side of the chase. */
export interface ChaseWon {
  readonly race: number;
  readonly hunt: number;
}

export const NO_CHASE: ChaseWon = { race: 0, hunt: 0 };

export const emptyProgress: PersistedProgress = {
  activeProfileId: null,
  profiles: [],
  results: {},
  xp: {},
  counters: {},
  streaks: {},
  earned: {},
  album: {},
  pending: {},
  canvas: {},
  setup: {},
  chase: {},
  soundOn: true,
};
