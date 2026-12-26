import * as Haptics from 'expo-haptics';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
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
  pileAt,
  pileBoxes,
  scrollToPile,
  scrollToSticker,
  stripWidth,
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
/** A tab is as wide as an eighth of the screen allows, and no wider than this. */
const TAB_H = 46;
const TAB_MAX_W = 76;
const TAB_ART = 32;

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
 * Her stickers: a drawer along the bottom, sorted into kinds, with a tab for
 * each kind standing up along its top edge.
 *
 * It is also the bin: a placed sticker dragged back onto the drawer comes off
 * the picture. That is the only way to remove one, and it is deliberate —
 * there is no button that could clear anything by accident, and dragging it
 * back out puts it straight back.
 *
 * **The tabs jump, they do not filter.** Everything she owns is one strip, and
 * a tab only slides it along. A drawer that showed one kind at a time would
 * hide seven eighths of what she won behind a control she has to know about,
 * and would look nearly empty for the whole of her first month.
 */
export function StickerTray({ album, drag, rects, heldId, armed, ...handlers }: TrayProps) {
  const reduced = useReducedMotion();
  const { onLift, onPlace, onTap, onCancel } = handlers;

  const piles = useMemo(() => sortAlbum(album), [album]);
  const boxes = useMemo(() => pileBoxes(piles), [piles]);

  const strip = useRef<ScrollView>(null);
  const [viewport, setViewport] = useState(0);
  const [scrolledTo, setScrolledTo] = useState<StickerGroupId | null>(null);

  /**
   * The tab she pressed, until she next moves the strip herself.
   *
   * The last few compartments can never slide all the way to the leading edge,
   * so going by scroll position alone would light a different tab from the one
   * under her finger. `hop` counts presses, so pressing the same one twice
   * answers twice.
   */
  const [pressed, setPressed] = useState<{ id: StickerGroupId; hop: number } | null>(null);
  const [holding, setHolding] = useState(false);
  const fits = stripWidth(boxes) <= viewport;
  // A strip that opened at its very start has never scrolled, so nothing has
  // said where it is yet.
  const inView = scrolledTo ?? pileAt(boxes, 0, viewport);
  const active = fits ? null : holding && pressed ? pressed.id : inView;

  const jumpTo = (id: StickerGroupId) => {
    tick();
    setPressed((was) => ({ id, hop: (was?.hop ?? 0) + 1 }));
    setHolding(true);
    strip.current?.scrollTo({ x: scrollToPile(boxes, id), animated: !reduced });
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setScrolledTo(pileAt(boxes, e.nativeEvent.contentOffset.x, viewport));
  };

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
    setHolding(false);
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
        {STICKER_KINDS.map(({ id, emblem }) => {
          const count = piles.find((p) => p.id === id)?.stickerIds.length ?? 0;
          return (
            <KindTab
              key={id}
              emblem={emblem}
              label={strings.stickers.canvas.kind(strings.stickers.kinds[id], count)}
              empty={count === 0}
              active={active === id}
              onPress={() => jumpTo(id)}
            />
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
            onLayout={(e) => setViewport(e.nativeEvent.layout.width)}
            onContentSizeChange={onContentSizeChange}
            onScroll={onScroll}
            onScrollBeginDrag={() => setHolding(false)}
            scrollEventThrottle={32}
          >
            {piles.map(({ id, stickerIds }, i) => (
              <Pile
                key={id}
                width={boxes[i].width}
                hop={pressed?.id === id ? pressed.hop : 0}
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
 * All eight are always there and always in the same place, because position is
 * how she finds one again. A kind she has none of is dimmed, like everything
 * else in the app that is not hers yet. The one she is looking at stands up
 * and joins the drawer, which is shape rather than colour: `theme.actions`
 * spends its colours on what a button does, and this is only a place.
 */
function KindTab({
  emblem,
  label,
  empty,
  active,
  onPress,
}: {
  readonly emblem: string;
  readonly label: string;
  readonly empty: boolean;
  readonly active: boolean;
  readonly onPress: () => void;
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
      <View style={{ opacity: empty ? 0.35 : 1 }}>
        <StickerArt id={emblem} size={TAB_ART} />
      </View>
    </Pressable>
  );
}

/**
 * One compartment of the drawer.
 *
 * Hops when its tab is pressed. With a small album everything is already in
 * view and there is nowhere to scroll to, so without this a tab would do
 * nothing at all — and the hop says *these ones* in either case.
 */
function Pile({
  width,
  hop,
  alone,
  children,
}: {
  readonly width: number;
  readonly hop: number;
  /** One sticker sits in the middle, rather than above a hole. */
  readonly alone: boolean;
  readonly children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const lift = useSharedValue(0);

  useEffect(() => {
    if (hop === 0 || reduced) return;
    lift.value = withSequence(withTiming(-PILE_GAP, { duration: 110 }), withSpring(0, pieceSpring));
  }, [hop, reduced, lift]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));

  return (
    <Animated.View style={[styles.pile, alone && styles.pileAlone, { width }, style]}>
      {children}
    </Animated.View>
  );
}

/** Memoised: scrolling lights tabs, and that must not redraw every sticker. */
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
  slot: {
    width: SLOT,
    height: SLOT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { paddingHorizontal: 16 },
});
