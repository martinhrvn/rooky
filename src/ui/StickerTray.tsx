import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { stickerById } from '../content/stickers';
import { STICKER_KINDS, type StickerGroupId, sortAlbum } from '../content/stickers/groups';
import { StickerArt } from './StickerArt';
import { Text } from './Text';
import { TAP_SLOP, resolveTrayDrop, stickerSizeFor } from './canvasGeometry';
import type { CanvasRects, DragState } from './dragState';
import { strings } from './strings';
import { colors, layout, pieceSpring } from './theme';
import {
  PILE_GAP,
  PILE_HEIGHT,
  PILE_PAD,
  SLOT,
  pileBoxes,
  scrollToSticker,
} from './trayLayout';

/**
 * How long she has to hold a sticker before it lifts.
 *
 * The whole reason the tray can both scroll and be dragged from: a pan that
 * can only activate after a hold means a flick is unambiguously a scroll, and
 * the `ScrollView`'s own gesture wins that race with no relation declared
 * between them. **This is the one number to change from watching her use it** —
 * shorter and scrolling turns sticky, longer and she lets go first.
 */
const LIFT_MS = 200;

const TRAY_ART = 44;
/** A tab is as wide as a ninth of the screen allows, and no wider than this. */
const TAB_H = 46;
const TAB_MAX_W = 76;
const TAB_ART = 32;

/**
 * Which compartments the drawer is showing, and how many times she has asked.
 *
 * `hop` counts presses, so pressing the same tab twice answers twice. It is
 * zero whenever the drawer went back to everything by itself, because then
 * nobody pressed anything and nothing should jump.
 */
interface Shown {
  readonly id: StickerGroupId | 'all';
  readonly hop: number;
}
const EVERYTHING: Shown = { id: 'all', hop: 0 };

/**
 * What is drawn on the "all" tab: four of the other tabs, small.
 *
 * The same idea as a ground's swatch — what she presses is a miniature of what
 * she gets — and it is the only tab with more than one thing on it, which is
 * what "all of them" looks like to someone who cannot read the word.
 */
const ALL_EMBLEMS = (['animals', 'food', 'vehicles', 'play'] as const).map(
  (id) => STICKER_KINDS.find((k) => k.id === id)!.emblem,
);

interface TrayProps {
  readonly album: readonly string[];
  readonly drag: DragState;
  readonly rects: CanvasRects;
  /** The sticker in the air, or `''` — so the lifted one can dim. */
  readonly heldId: string;
  /** True only while a sticker from the *picture* is in the air. */
  readonly armed: boolean;
  readonly onLift: (stickerId: string, size: number) => void;
  readonly onPlace: (stickerId: string, x: number, y: number) => void;
  readonly onTap: (stickerId: string) => void;
  readonly onCancel: () => void;
}

/**
 * Her stickers: a drawer along the bottom, sorted into kinds, with a tab along
 * its top edge for everything and then one for each kind.
 *
 * It is also the bin: a placed sticker dragged back onto the drawer comes off
 * the picture. That is the only way to remove one, and it is deliberate —
 * there is no button that could clear anything by accident, and dragging it
 * back out puts it straight back.
 *
 * **A kind's tab shows only that kind; the first tab shows everything.** The
 * drawer goes back to everything by itself, on a new sticker and whenever she
 * leaves the screen, so a drawer that looks nearly empty is only ever one she
 * has just asked for and never one she finds.
 */
export function StickerTray({ album, drag, rects, heldId, armed, ...handlers }: TrayProps) {
  const reduced = useReducedMotion();
  const { onLift, onPlace, onTap, onCancel } = handlers;

  const piles = useMemo(() => sortAlbum(album), [album]);
  const boxes = useMemo(() => pileBoxes(piles), [piles]);

  const strip = useRef<ScrollView>(null);
  const [wanted, setWanted] = useState<Shown>(EVERYTHING);
  // Falls back rather than showing an empty drawer with every tab lying down:
  // switching player can take away the last sticker of the kind on show.
  const shown = piles.some((p) => p.id === wanted.id) ? wanted.id : 'all';

  // The newest sticker is the one she came here for, and sorting by kind means
  // it no longer lies at the end. So the drawer opens on it, and slides to the
  // next one when it is won.
  const newest = album[album.length - 1];
  const owed = useRef(false);
  const opened = useRef(false);
  const reveal = useCallback(() => {
    if (newest === undefined) return;
    strip.current?.scrollTo({
      x: scrollToSticker(boxes, piles, newest),
      animated: opened.current && !reduced,
    });
  }, [newest, boxes, piles, reduced]);
  useEffect(() => {
    owed.current = true;
    setWanted(EVERYTHING);
    reveal();
    // Only for a new sticker: `reveal` also changes with the motion setting,
    // and that is no reason to move the drawer under her.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest]);
  const onContentSizeChange = () => {
    // A sticker that starts a new column makes the strip longer, and a scroll
    // sent before the native side knows that is clamped to the old length.
    if (owed.current) reveal();
    owed.current = false;
    opened.current = true;
  };

  const show = (id: Shown['id']) => {
    // Not with a sticker in the air: this would put away the compartment it
    // was lifted from, from under the finger holding it.
    if (heldId !== '') return;
    tick();
    // She has said what she wants to look at, which outranks a slide to the
    // newest sticker that is still waiting for the strip to change length.
    owed.current = false;
    setWanted((was) => ({ id, hop: was.hop + 1 }));
    // Always from the front, and at once: what is on the strip has changed, so
    // there is nothing to slide past on the way.
    strip.current?.scrollTo({ x: 0, animated: false });
  };

  // Every visit starts from everything. On the way out rather than on the way
  // in, so she never sees it change.
  useFocusEffect(
    useCallback(
      () => () => {
        owed.current = true;
        setWanted(EVERYTHING);
      },
      [],
    ),
  );

  // Reacts only while a sticker from the *picture* is in the air. A tray that
  // lit up as she pulled a sticker out of it would be saying "drop it here to
  // delete it" about the thing she had just picked up.
  const binStyle = useAnimatedStyle(() => {
    const over = armed && drag.overTray.value === 1;
    return {
      backgroundColor: withTiming(over ? colors.surfaceRaised : colors.surface, { duration: 120 }),
      borderColor: withTiming(over ? colors.actionEdge : colors.surfaceEdge, { duration: 120 }),
    };
  });
  // Scaled as one object with its tabs, or the drawer would grow out from
  // under them.
  const bumpStyle = useAnimatedStyle(() => {
    const over = armed && drag.overTray.value === 1;
    return { transform: [{ scale: reduced ? 1 : withSpring(over ? 1.03 : 1, pieceSpring) }] };
  });

  return (
    <Animated.View style={bumpStyle}>
      <View style={styles.tabs} accessibilityRole="tablist">
        <KindTab
          label={strings.stickers.canvas.kind(strings.stickers.allKinds, album.length)}
          empty={album.length === 0}
          active={shown === 'all'}
          onPress={() => show('all')}
        >
          <View style={styles.allArt}>
            {ALL_EMBLEMS.map((emblem) => (
              <StickerArt key={emblem} id={emblem} size={TAB_ART / 2} />
            ))}
          </View>
        </KindTab>
        {STICKER_KINDS.map(({ id, emblem }) => {
          const count = piles.find((p) => p.id === id)?.stickerIds.length ?? 0;
          return (
            <KindTab
              key={id}
              label={strings.stickers.canvas.kind(strings.stickers.kinds[id], count)}
              empty={count === 0}
              active={shown === id}
              onPress={() => show(id)}
            >
              <StickerArt id={emblem} size={TAB_ART} />
            </KindTab>
          );
        })}
      </View>

      <Animated.View
        // Measured for hit-testing, so it is a plain view rather than the
        // `ScrollView` — a scroll host's measured frame is the flakier of the
        // two. The drawer only, never the tabs: they are the strip of nothing
        // between the picture and the bin, which is what keeps a sticker
        // dropped just past the picture's bottom edge from being thrown away.
        ref={rects.trayRef}
        accessibilityLabel={strings.stickers.canvas.tray}
        style={[styles.tray, binStyle]}
      >
        {piles.length > 0 ? (
          <ScrollView
            ref={strip}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
            onContentSizeChange={onContentSizeChange}
          >
            {piles.map(({ id, stickerIds }, i) => (
              <Pile
                key={id}
                width={boxes[i].width}
                hidden={shown !== 'all' && shown !== id}
                hop={wanted.hop}
                alone={stickerIds.length === 1}
              >
                {stickerIds.map((stickerId, j) => (
                  <TrayItem
                    key={`${stickerId}-${j}`}
                    stickerId={stickerId}
                    drag={drag}
                    rects={rects}
                    // Dimmed only when it is *this* sticker that came out of
                    // the tray: the same one may also be on the picture.
                    lifted={!armed && heldId === stickerId}
                    onLift={onLift}
                    onPlace={onPlace}
                    onTap={onTap}
                    onCancel={onCancel}
                  />
                ))}
              </Pile>
            ))}
          </ScrollView>
        ) : (
          <Text variant="label" color={colors.textSoft} align="center" style={styles.empty}>
            {strings.stickers.empty}
          </Text>
        )}
      </Animated.View>
    </Animated.View>
  );
}

/**
 * One tab along the drawer's top edge, with the kind drawn on it.
 *
 * All nine are always there and always in the same place, because position is
 * how she finds one again. A kind she has none of is dimmed, like everything
 * else in the app that is not hers yet. The one she is looking at stands up
 * and joins the drawer, which is shape rather than colour: `theme.actions`
 * spends its colours on what a button does, and this is only a place.
 */
function KindTab({
  label,
  empty,
  active,
  onPress,
  children,
}: {
  readonly label: string;
  readonly empty: boolean;
  readonly active: boolean;
  readonly onPress: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={empty}
      accessibilityRole="tab"
      accessibilityState={{ selected: active, disabled: empty }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tab, active && styles.tabActive, pressed && styles.tabPressed]}
    >
      <View style={{ opacity: empty ? 0.35 : 1 }}>{children}</View>
    </Pressable>
  );
}

/**
 * One compartment of the drawer.
 *
 * Hops when a tab that shows it is pressed. Pressing the tab that is already
 * open changes nothing in the drawer, so without this it would be a press that
 * did nothing at all.
 *
 * Put away with `display` rather than unmounted: with a full album, building
 * a hundred stickers again on every press of "all" is a wait she would feel.
 */
function Pile({
  width,
  hidden,
  hop,
  alone,
  children,
}: {
  readonly width: number;
  readonly hidden: boolean;
  readonly hop: number;
  /** One sticker sits in the middle, rather than above a hole. */
  readonly alone: boolean;
  readonly children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const lift = useSharedValue(0);

  useEffect(() => {
    if (hop === 0 || hidden || reduced) return;
    lift.value = withSequence(withTiming(-PILE_GAP, { duration: 110 }), withSpring(0, pieceSpring));
  }, [hop, hidden, reduced, lift]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));

  return (
    <Animated.View
      style={[styles.pile, alone && styles.pileAlone, { width }, hidden && styles.pileHidden, style]}
    >
      {children}
    </Animated.View>
  );
}

/** Memoised: pressing a tab must not redraw every sticker in the drawer. */
const TrayItem = memo(function TrayItem({
  stickerId,
  drag,
  rects,
  lifted,
  onLift,
  onPlace,
  onTap,
  onCancel,
}: Omit<TrayProps, 'album' | 'heldId' | 'armed'> & {
  readonly stickerId: string;
  readonly lifted: boolean;
}) {
  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activateAfterLongPress(LIFT_MS)
      // No `minDistance` here, and that is load-bearing: any minimum distance
      // makes the pan activate on movement, and a pan that can activate on
      // movement is a pan that steals every scroll. The hold is the *only*
      // way in — moving before the timer fires fails the pan outright, which
      // is exactly what hands the flick back to the ScrollView.
      //
      // The finger regularly leaves the tray afterwards, which is the point.
      .shouldCancelWhenOutside(false)
      .onStart((e) => {
        rects.sync();
        drag.x.value = e.absoluteX;
        drag.y.value = e.absoluteY;
        // A new sticker starts at plain size and square on: nothing here has
        // been pinched or turned yet.
        scheduleOnRN(onLift, stickerId, stickerSizeFor(rects.box.value));
        scheduleOnRN(tick);
      })
      .onUpdate((e) => {
        drag.x.value = e.absoluteX;
        drag.y.value = e.absoluteY;
      })
      .onEnd((e) => {
        const drop = resolveTrayDrop({
          x: e.absoluteX,
          y: e.absoluteY,
          travelled: Math.sqrt(e.translationX ** 2 + e.translationY ** 2),
          canvas: rects.canvas.value,
          stickerSize: stickerSizeFor(rects.box.value),
          view: rects.view.value,
        });
        if (drop.kind === 'canvas') scheduleOnRN(onPlace, stickerId, drop.x, drop.y);
        else if (drop.kind === 'tap') scheduleOnRN(onTap, stickerId);
      })
      // `onFinalize`, not `onEnd`: a pan the `ScrollView` cancels never ends,
      // and a cancel that skipped this would strand the ghost on screen.
      .onFinalize(() => {
        drag.overTray.value = 0;
        scheduleOnRN(onCancel);
      });

    // Exclusive, not Race: a tap activates on touch-down and would win every
    // race before the pan's hold timer had a chance to fire. Exclusive gives
    // the pan priority and lets the tap through only when it never activated.
    //
    // `maxDistance` is not optional — a `Tap` has no distance limit by default,
    // so a flick that scrolled the tray would still end as a tap and drop a
    // sticker she never asked for.
    const tap = Gesture.Tap()
      .maxDistance(TAP_SLOP)
      .onEnd((_e, success) => {
        if (success) scheduleOnRN(onTap, stickerId);
      });

    return Gesture.Exclusive(pan, tap);
  }, [stickerId, drag, rects, onLift, onPlace, onTap, onCancel]);

  return (
    <GestureDetector gesture={gesture}>
      {/* `GestureDetector` needs one child that forwards a ref to a native
          view, and `StickerArt` renders an `<Svg>` or a bare glyph. */}
      <Animated.View
        accessibilityRole="button"
        accessibilityLabel={stickerById(stickerId).name}
        // A plain prop rather than an animated style, so it comes back in the
        // same render that puts the sticker on the picture.
        style={[styles.slot, { opacity: lifted ? 0.3 : 1 }]}
      >
        <StickerArt id={stickerId} size={TRAY_ART} />
      </Animated.View>
    </GestureDetector>
  );
});

/** Fire and forget — a missing haptics motor must never break a drag. */
const tick = () => {
  Haptics.selectionAsync().catch(() => {});
};

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: layout.radius / 2,
    // Over the drawer's top hairline, so the tab that is standing up opens
    // into the drawer instead of sitting on a line.
    marginBottom: -1,
    zIndex: 1,
  },
  tab: {
    flex: 1,
    maxWidth: TAB_MAX_W,
    height: TAB_H,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'transparent',
  },
  tabActive: { backgroundColor: colors.surface, borderColor: colors.surfaceEdge },
  allArt: { width: TAB_ART, flexDirection: 'row', flexWrap: 'wrap' },
  tabPressed: { transform: [{ translateY: 2 }] },
  tray: {
    height: PILE_HEIGHT + 2 * PILE_GAP + 2,
    borderRadius: layout.radius,
    borderWidth: 1,
    justifyContent: 'center',
    // The strip runs under the drawer's rounded ends rather than over them.
    overflow: 'hidden',
  },
  strip: {
    // At least as wide as the drawer, so a small album sits in the middle.
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: PILE_GAP,
    paddingHorizontal: PILE_GAP,
  },
  pile: {
    height: PILE_HEIGHT,
    padding: PILE_PAD,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    // Down and then along, so the strip only ever grows sideways.
    flexDirection: 'column',
    flexWrap: 'wrap',
    alignContent: 'flex-start',
  },
  pileAlone: { justifyContent: 'center' },
  pileHidden: { display: 'none' },
  slot: {
    width: SLOT,
    height: SLOT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { paddingHorizontal: 16 },
});
