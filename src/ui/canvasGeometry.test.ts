import { describe, expect, it } from 'vitest';

import {
  CANVAS_ASPECT,
  FIT,
  MAX_SCALE,
  MAX_ZOOM,
  MIN_SCALE,
  type Rect,
  type Viewport,
  clampPlacement,
  clampScale,
  clampViewport,
  fitCanvas,
  hitTest,
  normalise,
  openSpot,
  resolvePlacedDrop,
  resolveTrayDrop,
  stickerSizeFor,
  visibleCentre,
  zoomAbout,
} from './canvasGeometry';

/** A 300x400 picture whose top-left corner sits 100 across and 200 down. */
const CANVAS: Rect = { x: 100, y: 200, width: 300, height: 400 };
const TRAY: Rect = { x: 0, y: 200, width: 80, height: 400 };
const SIZE = stickerSizeFor(CANVAS); // 54

describe('fitting the picture into the room it has', () => {
  it('always comes out the same shape', () => {
    for (const available of [
      { width: 300, height: 900 },
      { width: 900, height: 300 },
      { width: 411, height: 731 },
    ]) {
      const box = fitCanvas(available);
      expect(box.width / box.height).toBeCloseTo(CANVAS_ASPECT);
    }
  });

  it('is limited by the width in a tall room', () => {
    expect(fitCanvas({ width: 300, height: 900 })).toEqual({ width: 300, height: 400 });
  });

  it('is limited by the height in a wide one', () => {
    expect(fitCanvas({ width: 900, height: 400 })).toEqual({ width: 300, height: 400 });
  });

  it('returns zeros rather than NaN before anything is laid out', () => {
    expect(fitCanvas({ width: 0, height: 0 })).toEqual({ width: 0, height: 0 });
  });
});

describe('keeping a sticker on the picture', () => {
  const box = { width: 300, height: 400 };

  it('leaves an interior point exactly where it is', () => {
    expect(clampPlacement({ x: 0.42, y: 0.61 }, box, SIZE)).toEqual({ x: 0.42, y: 0.61 });
  });

  it('lets a sticker hang over the edge, because that is what a sticker does', () => {
    // It used to slide back in until the whole thing showed, which read as the
    // picture overruling where she put it.
    expect(clampPlacement({ x: 0, y: 0 }, box, SIZE)).toEqual({ x: 0, y: 0 });
    expect(clampPlacement({ x: 1, y: 1 }, box, SIZE)).toEqual({ x: 1, y: 1 });
  });

  it('keeps the middle of it on the picture, so it can always be grabbed again', () => {
    // Past the edge the anchor itself would be off the canvas, which clips and
    // stops taking touches — a sticker genuinely out of reach.
    expect(clampPlacement({ x: -0.4, y: 1.9 }, box, SIZE)).toEqual({ x: 0, y: 1 });
  });

  it('survives a box of zero', () => {
    const p = clampPlacement({ x: 0.3, y: 0.3 }, { width: 0, height: 0 }, SIZE);
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  });
});

describe('how far a sticker may be pinched', () => {
  it('leaves a sensible size alone', () => {
    expect(clampScale(1.4)).toBe(1.4);
  });

  it('will not let one shrink to a speck or swallow the picture', () => {
    // Both ends matter: too small and she cannot get hold of it again, too
    // large and everything underneath becomes unreachable.
    expect(clampScale(0.01)).toBe(MIN_SCALE);
    expect(clampScale(40)).toBe(MAX_SCALE);
  });

  it('falls back to plain size rather than storing nonsense', () => {
    // Two fingers landing on the same point can produce a NaN scale, and a
    // stored NaN is a sticker that never draws again.
    expect(clampScale(Number.NaN)).toBe(1);
    expect(clampScale(Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe('how she is looking at the picture', () => {
  const box = { width: 300, height: 400 };

  it('will not zoom out past the whole picture', () => {
    // Zooming out past fit is the one thing that could genuinely lose it: a
    // small square adrift in a dark frame, with nothing saying which way to go.
    expect(clampViewport({ zoom: 0.3, panX: 0, panY: 0 }, box).zoom).toBe(1);
    expect(clampViewport({ zoom: 99, panX: 0, panY: 0 }, box).zoom).toBe(MAX_ZOOM);
  });

  it('pins the pan to nothing at all when the picture already fits', () => {
    // So a tap-and-drag on a picture at fit cannot nudge it off-centre.
    expect(clampViewport({ zoom: 1, panX: 200, panY: -90 }, box)).toEqual(FIT);
  });

  it('never lets an edge of the picture come inside the frame', () => {
    const view = clampViewport({ zoom: 2, panX: 9999, panY: -9999 }, box);
    // At 2x the picture is twice the frame, so half of it — 150 across, 200
    // down — is the furthest either way.
    expect(view.panX).toBe(150);
    expect(view.panY).toBe(-200);
  });

  it('survives nonsense rather than storing it', () => {
    expect(clampViewport({ zoom: Number.NaN, panX: Number.NaN, panY: 0 }, box)).toEqual(FIT);
  });

  it('keeps what is under her fingers under her fingers', () => {
    // The corner she pinched has to stay put; zooming about the centre instead
    // slides it out from under her while she is holding it.
    const focal = { x: 40, y: 60 };
    const after = zoomAbout(FIT, focal, 2, box);
    const local = (p: number, c: number, pan: number, zoom: number) =>
      c + (p - c - pan) / zoom;
    expect(local(focal.x, 150, after.panX, after.zoom)).toBeCloseTo(focal.x);
    expect(local(focal.y, 200, after.panY, after.zoom)).toBeCloseTo(focal.y);
  });

  it('comes back to the exact middle when it is pinched back out', () => {
    const inAndOut = zoomAbout(zoomAbout(FIT, { x: 20, y: 20 }, 2.4, box), { x: 90, y: 5 }, 1, box);
    expect(inAndOut).toEqual(FIT);
  });
});

describe('a drop while she is zoomed in', () => {
  const view: Viewport = { zoom: 2, panX: 60, panY: -40 };

  it('stores where it landed on the picture, not where it landed on the glass', () => {
    // Round-trip: take a known fraction, work out where it appears on screen
    // under this viewport, and drop there.
    const fraction = { x: 0.55, y: 0.4 };
    const cx = CANVAS.width / 2;
    const cy = CANVAS.height / 2;
    const screenX =
      CANVAS.x + cx + view.panX + view.zoom * (fraction.x * CANVAS.width - cx);
    const screenY =
      CANVAS.y + cy + view.panY + view.zoom * (fraction.y * CANVAS.height - cy);

    const there = normalise(screenX, screenY, CANVAS, SIZE, view);
    expect(there.x).toBeCloseTo(fraction.x);
    expect(there.y).toBeCloseTo(fraction.y);
  });

  it('looks for room from where she is looking, not from the true centre', () => {
    const box = { width: 300, height: 400 };
    const centre = visibleCentre(box, view);
    // Panned right and up, so what she can see is left of and below middle.
    expect(centre.x).toBeLessThan(0.5);
    expect(centre.y).toBeGreaterThan(0.5);
    expect(visibleCentre(box, FIT)).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe('where a tapped sticker goes', () => {
  const box = { width: 300, height: 400 };
  const picker: Rect = { x: 245, y: 334, width: 47, height: 58 };

  const tapTimes = (n: number, view: Viewport = FIT, avoid: Rect | null = null) => {
    const placed: { x: number; y: number; scale: number }[] = [];
    for (let i = 0; i < n; i++) placed.push({ ...openSpot(box, placed, view, avoid), scale: 1 });
    return placed;
  };
  const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot((a.x - b.x) * box.width, (a.y - b.y) * box.height);
  const closest = (placed: readonly { x: number; y: number }[]) =>
    Math.min(...placed.flatMap((a, i) => placed.slice(i + 1).map((b) => gap(a, b))));

  it('is the middle of an empty picture', () => {
    expect(openSpot(box, [])).toEqual({ x: 0.5, y: 0.5 });
  });

  it('never covers one with the next while there is room', () => {
    expect(closest(tapTimes(12))).toBeGreaterThanOrEqual(SIZE);
  });

  it('stays close to the middle rather than flying to an edge', () => {
    const [first, second] = tapTimes(2);
    expect(gap(first!, second!)).toBeLessThan(SIZE * 2);
  });

  it('gives a sticker she has made big the room it takes up', () => {
    const big = { x: 0.5, y: 0.5, scale: 2 };
    expect(gap(openSpot(box, [big]), big)).toBeGreaterThanOrEqual(SIZE * 1.5);
  });

  it('keeps moving around a picture that is already full', () => {
    const placed = tapTimes(80);
    expect(closest(placed)).toBeGreaterThan(SIZE / 4);
  });

  it('keeps all of the sticker in sight, however she is looking', () => {
    for (const view of [
      FIT,
      { zoom: 2, panX: 60, panY: -40 },
      clampViewport({ zoom: MAX_ZOOM, panX: 999, panY: 999 }, box),
    ]) {
      const middle = visibleCentre(box, view);
      const placed = tapTimes(8, view);
      for (const p of placed) {
        const half = SIZE / 2 - 0.001;
        expect(Math.abs(p.x - middle.x) * box.width + half).toBeLessThanOrEqual(150 / view.zoom);
        expect(Math.abs(p.y - middle.y) * box.height + half).toBeLessThanOrEqual(200 / view.zoom);
      }
      // Tight at full zoom, but still never one exactly on another.
      expect(closest(placed)).toBeGreaterThan(5);
    }
  });

  it('never hides one under the control floating over the corner', () => {
    for (const p of tapTimes(80, FIT, picker)) {
      expect(hitTest(picker, p.x * box.width, p.y * box.height)).toBe(false);
    }
  });

  it('answers with the middle before anything is laid out', () => {
    expect(openSpot({ width: 0, height: 0 }, [])).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe('hit-testing', () => {
  it('is true inside and on every edge', () => {
    expect(hitTest(CANVAS, 250, 400)).toBe(true);
    expect(hitTest(CANVAS, 100, 200)).toBe(true);
    expect(hitTest(CANVAS, 400, 600)).toBe(true);
  });

  it('is false a pixel outside any edge', () => {
    expect(hitTest(CANVAS, 99, 400)).toBe(false);
    expect(hitTest(CANVAS, 401, 400)).toBe(false);
    expect(hitTest(CANVAS, 250, 199)).toBe(false);
    expect(hitTest(CANVAS, 250, 601)).toBe(false);
  });

  it('never hits a box that has not been measured', () => {
    // Which is what stops a drag before layout from throwing.
    expect(hitTest(null, 250, 400)).toBe(false);
  });
});

describe('turning a window point into fractions', () => {
  it('round-trips a point well inside the picture', () => {
    const p = normalise(100 + 0.4 * 300, 200 + 0.7 * 400, CANVAS, SIZE);
    expect(p.x).toBeCloseTo(0.4);
    expect(p.y).toBeCloseTo(0.7);
  });
});

describe('what a drag out of the tray meant', () => {
  it('places it where the finger was', () => {
    const drop = resolveTrayDrop({
      x: 100 + 0.5 * 300,
      y: 200 + 0.25 * 400,
      travelled: 200,
      canvas: CANVAS,
      stickerSize: SIZE,
      view: FIT,
    });
    expect(drop.kind).toBe('canvas');
    if (drop.kind === 'canvas') {
      expect(drop.x).toBeCloseTo(0.5);
      expect(drop.y).toBeCloseTo(0.25);
    }
  });

  it('leaves a drop in the very corner in the corner, overhanging', () => {
    // It used to be pulled inwards until the whole sticker showed. Now the
    // corner is a place she can actually put something.
    const drop = resolveTrayDrop({
      x: 100,
      y: 200,
      travelled: 200,
      canvas: CANVAS,
      stickerSize: SIZE,
      view: FIT,
    });
    expect(drop).toEqual({ kind: 'canvas', x: 0, y: 0 });
  });

  it('counts as a tap when the finger barely moved', () => {
    // She held a sticker, meant to let go, and her hand shifted. That has to
    // put a sticker on the picture rather than do nothing at all.
    expect(
      resolveTrayDrop({ x: 40, y: 300, travelled: 3, canvas: CANVAS, stickerSize: SIZE, view: FIT }).kind,
    ).toBe('tap');
  });

  it('does nothing for a long drag that ended off the picture', () => {
    expect(
      resolveTrayDrop({ x: 250, y: 40, travelled: 300, canvas: CANVAS, stickerSize: SIZE, view: FIT }).kind,
    ).toBe('nothing');
  });

  it('does not throw before the picture has been measured', () => {
    expect(
      resolveTrayDrop({ x: 250, y: 400, travelled: 300, canvas: null, stickerSize: SIZE, view: FIT }).kind,
    ).toBe('nothing');
  });
});

describe('what a drag of a placed sticker meant', () => {
  const fallback = { x: 0.2, y: 0.2 };
  const args = { canvas: CANVAS, tray: TRAY, stickerSize: SIZE, fallback, view: FIT };

  it('takes it off the picture when it is dropped on the tray', () => {
    expect(resolvePlacedDrop({ ...args, x: 40, y: 300 })).toEqual({ kind: 'remove' });
  });

  it('moves it when it is dropped on the picture', () => {
    const drop = resolvePlacedDrop({ ...args, x: 100 + 0.6 * 300, y: 200 + 0.6 * 400 });
    expect(drop.kind).toBe('move');
    if (drop.kind === 'move') expect(drop.x).toBeCloseTo(0.6);
  });

  it('lands one dropped just past the edge against that edge, not back where it started', () => {
    // The bug this replaced: placing a sticker against the edge puts her finger
    // a few pixels off the canvas, which threw the whole move away.
    const drop = resolvePlacedDrop({ ...args, x: 100 - 5, y: 200 + 0.5 * 400 });
    expect(drop.kind).toBe('move');
    if (drop.kind === 'move') {
      expect(drop.x).toBe(0);
      expect(drop.y).toBeCloseTo(0.5);
    }
  });

  it('still never removes one dropped on anything that is not the tray', () => {
    // The rule that makes the tray safe to aim at is unchanged: it is the only
    // thing in the app that takes a sticker off, so an overshoot costs nothing.
    expect(resolvePlacedDrop({ ...args, x: 250, y: 40 }).kind).toBe('move');
    expect(resolvePlacedDrop({ ...args, x: 250, y: 900 }).kind).toBe('move');
  });

  it('puts it back where it was when the picture has not been measured', () => {
    // The one drop with no answer: there is no canvas to clamp against.
    expect(resolvePlacedDrop({ ...args, canvas: null, x: 250, y: 400 })).toEqual({
      kind: 'move',
      ...fallback,
    });
  });
});
