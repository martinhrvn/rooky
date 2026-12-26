/**
 * The maths behind the sticker canvas: where a picture sits, where a finger
 * dropped something, and what that means.
 *
 * No JSX and no React, so vitest imports it directly — and every function is
 * `'worklet'`-marked, so the *same* code decides a drop on the UI thread inside
 * a gesture and in a node test. A drop rule that only exists inside a gesture
 * callback is a drop rule nothing can check.
 */

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A box in window coordinates, as `measure()` reports it. */
export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The picture is always this shape — fixed, never fitted to the device.
 *
 * Without it, a sun she put in the top-right corner on a phone is somewhere
 * else on a tablet, and the composition she made is not the one she gets back.
 * 3:4 is a portrait photograph: tall enough to use the column the tray leaves,
 * familiar enough to read as a picture rather than a strip.
 */
export const CANVAS_ASPECT = 3 / 4;

/**
 * A sticker's size as a fraction of the canvas **width**, never a constant in
 * points. The other half of "the same picture everywhere": 48pt is a third of
 * a phone canvas and a tenth of a tablet one.
 */
export const STICKER_FRACTION = 0.18;

/**
 * How far a sticker may be pinched.
 *
 * Both ends matter. Below the floor it is a speck she cannot get hold of
 * again; above the ceiling one sticker covers the picture and everything under
 * it becomes unreachable — and there is no "send to back" she could use to dig
 * anything out.
 *
 * The ceiling is a real limit rather than a round number: at `STICKER_FRACTION`
 * a sticker is 18% of the width, so 3.5 puts it at 63% of the width and 47% of
 * the height. Covering the picture outright would take about 5.5, which is what
 * this has to stay clear of.
 */
export const MIN_SCALE = 0.5;
export const MAX_SCALE = 3.5;

export function clampScale(scale: number): number {
  'worklet';
  // Not `Math.min(Math.max())` alone: a pinch that produces NaN (two fingers
  // landing on the same point) would otherwise be stored and never recover.
  if (!Number.isFinite(scale)) return 1;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/**
 * How far a drag may travel and still count as a tap.
 *
 * Generous on purpose. She holds a sticker, means to let go, and her hand
 * moves — that has to place one just as a tap does rather than do nothing.
 */
export const TAP_SLOP = 12;

/** The largest box of `aspect` that fits. Letterboxes rather than distorts. */
export function fitCanvas(available: Size, aspect: number = CANVAS_ASPECT): Size {
  'worklet';
  const width = Math.max(0, Math.min(available.width, available.height * aspect));
  return { width, height: width / aspect };
}

/** How big a sticker is drawn on a canvas of this size. */
export function stickerSizeFor(box: Size, scale = 1): number {
  'worklet';
  return box.width * STICKER_FRACTION * scale;
}

/** Whether the point is inside. A box that has not been measured is never hit. */
export function hitTest(rect: Rect | null, x: number, y: number): boolean {
  'worklet';
  return (
    rect !== null &&
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

/**
 * How much of a sticker may hang off the edge of the picture.
 *
 * This was zero — the whole sticker had to fit — on the reasoning that a
 * sticker mostly gone reads as a sticker she lost. In the hand it read as the
 * picture shoving her stickers around: put one against the edge and it slid
 * back inwards, which is the composition being overruled. Overlapping the edge
 * is most of what a sticker book *is*.
 *
 * A half is the natural ceiling rather than a taste: it is exactly "the centre
 * stays on the picture", so what she aimed at is always somewhere she can aim
 * at again. Past that the anchor itself would be off the canvas, which clips
 * and stops taking touches — a sticker genuinely out of reach.
 */
export const MAX_OVERHANG = 0.5;

/**
 * Pulls a centre far enough from the edge that the sticker still overlaps the
 * picture by `1 - MAX_OVERHANG` of itself.
 */
export function clampPlacement(point: Point, box: Size, stickerSize: number): Point {
  'worklet';
  // A box of zero (before layout) or a sticker wider than the canvas would
  // otherwise invert the range and hand back NaN.
  const inset = stickerSize * (0.5 - MAX_OVERHANG);
  const mx = box.width > 0 ? Math.min(0.5, inset / box.width) : 0.5;
  const my = box.height > 0 ? Math.min(0.5, inset / box.height) : 0.5;
  return {
    x: Math.min(1 - mx, Math.max(mx, point.x)),
    y: Math.min(1 - my, Math.max(my, point.y)),
  };
}

/**
 * How the picture is being looked at: magnified by `zoom`, shifted by `pan`.
 *
 * **Never persisted.** Every visit opens at `FIT`, which is the whole safety
 * net for a zoom she cannot read her way out of — the worst state she can
 * reach is one screen away from being forgotten, and pinching back out fixes
 * it in the meantime.
 */
export interface Viewport {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

/** The whole picture, filling its frame. */
export const FIT: Viewport = { zoom: 1, panX: 0, panY: 0 };

/**
 * Three is as far in as it goes, and one is as far out.
 *
 * Zooming *out* past fit is what would let her lose the picture — a small
 * square adrift in a big dark frame, with nothing on screen saying which way
 * to go. So the picture always fills its frame, and the pan is clamped to
 * match.
 */
export const MAX_ZOOM = 3;

const between = (v: number, lo: number, hi: number) => {
  'worklet';
  // The `+ 0` is not decoration: `Math.max(-0, -90)` is `-0`, which compares
  // equal to zero but is a different value once it has been through JSON — so
  // without it a picture at fit can be saved holding a negative nothing.
  return Math.min(hi, Math.max(lo, v)) + 0;
};

/**
 * The nearest viewport that still covers the frame.
 *
 * The pan range falls straight out of the zoom: at `1` it is zero, so a
 * picture at fit cannot be nudged off-centre at all, and there is no way to
 * end up looking at nothing.
 */
export function clampViewport(view: Viewport, box: Size): Viewport {
  'worklet';
  const zoom = Number.isFinite(view.zoom) ? between(view.zoom, 1, MAX_ZOOM) : 1;
  const spanX = (box.width * (zoom - 1)) / 2;
  const spanY = (box.height * (zoom - 1)) / 2;
  return {
    zoom,
    panX: Number.isFinite(view.panX) ? between(view.panX, -spanX, spanX) : 0,
    panY: Number.isFinite(view.panY) ? between(view.panY, -spanY, spanY) : 0,
  };
}

/**
 * Zooms to `nextZoom` keeping whatever is under her fingers under her fingers.
 *
 * Zooming about the centre instead is a third of the code and feels broken the
 * moment she pinches a corner: the thing she was looking at slides away from
 * her while she is holding it.
 *
 * `focal` is relative to the canvas's own top-left, which is what RNGH's
 * `focalX/focalY` already report.
 */
export function zoomAbout(
  from: Viewport,
  focal: Point,
  nextZoom: number,
  box: Size,
): Viewport {
  'worklet';
  const zoom = Number.isFinite(nextZoom) ? between(nextZoom, 1, MAX_ZOOM) : 1;
  const cx = box.width / 2;
  const cy = box.height / 2;
  // The view scales about its own centre, so holding a point still means
  // moving the pan by however much that point would otherwise have travelled.
  const k = zoom / from.zoom;
  return clampViewport(
    {
      zoom,
      panX: focal.x - cx - k * (focal.x - cx - from.panX),
      panY: focal.y - cy - k * (focal.y - cy - from.panY),
    },
    box,
  );
}

/**
 * A window point as clamped fractions of the picture underneath it.
 *
 * The viewport has to be undone here, and this is the one place it is: a
 * placement is stored against the *picture*, not against however she happened
 * to be looking at it when she let go.
 */
export function normalise(
  x: number,
  y: number,
  canvas: Rect,
  stickerSize: number,
  view: Viewport = FIT,
): Point {
  'worklet';
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const localX = cx + (x - canvas.x - cx - view.panX) / view.zoom;
  const localY = cy + (y - canvas.y - cy - view.panY) / view.zoom;
  return clampPlacement(
    { x: localX / canvas.width, y: localY / canvas.height },
    canvas,
    stickerSize,
  );
}

/**
 * The middle of what she can *see*, which is where a tap starts looking.
 *
 * Not the middle of the picture: zoomed into a corner, a sticker landing in
 * the true centre lands somewhere off screen, which reads as the tap having
 * done nothing.
 */
export function visibleCentre(box: Size, view: Viewport = FIT): Point {
  'worklet';
  if (box.width <= 0 || box.height <= 0) return { x: 0.5, y: 0.5 };
  return {
    x: 0.5 - view.panX / (view.zoom * box.width),
    y: 0.5 - view.panY / (view.zoom * box.height),
  };
}

/** What `openSpot` needs to know about a sticker already on the picture. */
export interface Placed extends Point {
  readonly scale: number;
}

/**
 * How far apart two stickers have to be before neither is in the other's way,
 * as a multiple of touching. A little over one, so the picture a row of taps
 * makes looks scattered on rather than packed into a grid.
 */
const ELBOW_ROOM = 1.1;

/**
 * Where a tapped sticker goes: the open spot nearest the middle of what she
 * can see.
 *
 * It was always the middle itself, and so the second tap put a sticker exactly
 * on top of the first. Nothing on screen changed, so she tapped again, and
 * found a stack of them the first time she moved one. **Every tap has to be
 * seen to do something**, and that is the only thing this is for.
 *
 * Spots are scored by how *crowded* they are rather than sorted into free and
 * taken, because a full picture still has to answer. Each sticker laid on a
 * spot makes that spot worse, so taps keep moving around the picture forever
 * instead of settling into one new pile.
 *
 * `avoid` is whatever floats over the picture, in points from the frame's own
 * corner: a sticker that lands underneath a control has also done nothing.
 */
export function openSpot(
  box: Size,
  placed: readonly Placed[],
  view: Viewport = FIT,
  avoid: Rect | null = null,
): Point {
  'worklet';
  const centre = visibleCentre(box, view);
  if (box.width <= 0 || box.height <= 0) return centre;

  // Worked out in picture points, so a sticker is the same size both ways.
  const size = stickerSizeFor(box);
  // As far from the middle as a sticker can go with all of it still in sight.
  const reachX = Math.max(0, (box.width / view.zoom - size) / 2);
  const reachY = Math.max(0, (box.height / view.zoom - size) / 2);
  // Half-sticker steps: whole ones would leave the gaps between stickers she
  // has placed by hand looking full.
  const stepsX = Math.max(1, Math.round(reachX / (size / 2)));
  const stepsY = Math.max(1, Math.round(reachY / (size / 2)));

  let best = centre;
  let bestCrowding = Infinity;
  let bestDistance = Infinity;
  for (let row = -stepsY; row <= stepsY; row++) {
    for (let col = -stepsX; col <= stepsX; col++) {
      const dx = (col / stepsX) * reachX;
      const dy = (row / stepsY) * reachY;
      const onScreen = {
        x: box.width / 2 + dx * view.zoom,
        y: box.height / 2 + dy * view.zoom,
      };
      if (hitTest(avoid, onScreen.x, onScreen.y)) continue;

      const x = centre.x * box.width + dx;
      const y = centre.y * box.height + dy;
      let crowding = 0;
      for (const other of placed) {
        const room = ((size + size * other.scale) / 2) * ELBOW_ROOM;
        const gap = Math.hypot(x - other.x * box.width, y - other.y * box.height);
        const overlap = Math.max(0, 1 - gap / room);
        // Climbs steeply as the two line up, so brushing several stickers
        // always beats sitting squarely on one. Added up plainly, a corner with
        // one sticker in it scored better than any gap in the middle, and a
        // full picture grew its pile there instead.
        crowding += overlap / (1.01 - overlap);
      }

      const distance = Math.hypot(dx, dy);
      if (crowding < bestCrowding || (crowding === bestCrowding && distance < bestDistance)) {
        best = { x: x / box.width, y: y / box.height };
        bestCrowding = crowding;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** What a drag that started in the tray meant, where it ended. */
export type TrayDrop =
  | { readonly kind: 'canvas'; readonly x: number; readonly y: number }
  | { readonly kind: 'tap' }
  | { readonly kind: 'nothing' };

export function resolveTrayDrop(args: {
  readonly x: number;
  readonly y: number;
  readonly travelled: number;
  readonly canvas: Rect | null;
  /** In picture points, so it is the same number however she is looking. */
  readonly stickerSize: number;
  readonly view: Viewport;
}): TrayDrop {
  'worklet';
  if (hitTest(args.canvas, args.x, args.y)) {
    const p = normalise(args.x, args.y, args.canvas as Rect, args.stickerSize, args.view);
    return { kind: 'canvas', x: p.x, y: p.y };
  }
  // A gesture that barely moved is a tap, wherever the long-press timer
  // happened to fire. Without this, holding a sticker and letting go where you
  // picked it up is a null event, which reads as the app ignoring her.
  if (args.travelled < TAP_SLOP) return { kind: 'tap' };
  return { kind: 'nothing' };
}

/** What a drag of an already-placed sticker meant. */
export type PlacedDrop =
  | { readonly kind: 'move'; readonly x: number; readonly y: number }
  | { readonly kind: 'remove' };

/**
 * A placement only comes off when it is dropped **on the tray**.
 *
 * Dropped on the header, the swatches, or the plum around the picture, it goes
 * back on, clamped to the nearest legal spot. Losing a sticker takes a
 * deliberate aim at a target — which is "nothing by accident" applied to a
 * gesture rather than to a button.
 *
 * It used to say that and do something else: anything landing off the canvas
 * went back to where the drag *started*. Combined with a clamp that kept the
 * whole sticker on, a finger a few pixels past the edge — which is exactly
 * where a finger is when she is placing something against the edge — threw the
 * move away and snapped the sticker home. Now the only question a drop asks is
 * whether it was on the tray; everything else lands as near to where she let go
 * as the edge allows, and `fallback` is left for the one case that has no
 * answer, a canvas that has not been measured.
 */
export function resolvePlacedDrop(args: {
  readonly x: number;
  readonly y: number;
  readonly canvas: Rect | null;
  readonly tray: Rect | null;
  readonly stickerSize: number;
  readonly fallback: Point;
  readonly view: Viewport;
}): PlacedDrop {
  'worklet';
  if (hitTest(args.tray, args.x, args.y)) return { kind: 'remove' };
  if (args.canvas === null) return { kind: 'move', x: args.fallback.x, y: args.fallback.y };
  const p = normalise(args.x, args.y, args.canvas, args.stickerSize, args.view);
  return { kind: 'move', x: p.x, y: p.y };
}
