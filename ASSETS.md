# Third-party assets

Everything in this file is licensed separately from the app's own MIT licence.
Record new assets here **when you add them**, not later.

## Chess pieces — `assets/pieces/*.svg`

| | |
|---|---|
| **Set** | Cburnett |
| **Author** | Colin M.L. Burnett |
| **Licence** | [CC-BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| **Source** | [Wikimedia Commons — Standard chess diagram pieces](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces) |

Downloaded as `Chess_{k,q,r,b,n,p}{l,d}t45.svg` and renamed to `{w,b}{k,q,r,b,n,p}.svg`.
The only modification is stripping the XML prolog and `DOCTYPE` so the Metro SVG
transformer can parse them; the artwork itself is unchanged.

**Obligations.** CC-BY-SA requires attribution and share-alike. This applies to
the **artwork only** — it does not affect the licence of the app's source code,
which stays MIT. In practice that means:

- Keep this attribution. It is surfaced in the app on the parent-facing
  settings screen (`app/settings.tsx`, "Credits"); if that section is ever
  removed, the obligation is not met.
- If you modify the piece SVGs, the modified SVGs must stay CC-BY-SA 3.0.
- Replacing the set with a public-domain one would remove this obligation
  entirely, if that is ever preferable.

## Typeface — Fredoka

| | |
|---|---|
| **Family** | Fredoka |
| **Author** | The Fredoka Project Authors |
| **Licence** | [SIL Open Font License 1.1](https://scripts.sil.org/OFL) |
| **Source** | `@expo-google-fonts/fredoka` (weights 400, 500, 600) |

OFL is permissive and does not affect the app's MIT licence. The only real
obligations are keeping the licence text with the font files (npm does this for
us, in `node_modules/@expo-google-fonts/fredoka/LICENSE_FONT`) and not selling
the font on its own. Reserved Font Name rules apply if you ever modify it —
don't ship a modified build still called Fredoka.

## Sticker set — OpenMoji — `assets/stickers/*.svg`

| | |
|---|---|
| **Set** | OpenMoji (colour) |
| **Author** | The OpenMoji Project — HfG Schwäbisch Gmünd |
| **Licence** | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| **Source** | [openmoji.org](https://openmoji.org) / [hfg-gmuend/openmoji](https://github.com/hfg-gmuend/openmoji) |

Both the artwork and the metadata are used. `scripts/build-stickers.mjs`
generates `src/content/stickers/catalogue.ts` from OpenMoji's
`data/openmoji.json` (hexcodes, names, groupings) and downloads the colour SVG
for every sticker that survives curation into `assets/stickers/`, named by
hexcode. The only modification is stripping any XML prolog or `DOCTYPE` so the
Metro SVG transformer can parse them, exactly as for the Cburnett pieces; the
artwork itself is untouched.

Re-running the script prunes files that curation has since excluded, so the
set on disk always matches what ships. **The bundle is the artwork** — 738
stickers is roughly 1.9 MB of the Android bundle — so narrowing
`src/content/stickers/excluded.ts` is what makes the app smaller.

**Obligations.** Same shape as Cburnett: attribution plus share-alike, on the
**artwork and data only**, and it does not affect the app's MIT source licence.

- Keep this attribution, and keep the line in the settings Credits section.
  That section now discharges two obligations rather than one.
- **Do not recolour or edit the sticker SVGs.** A modified OpenMoji is a
  derivative and must itself be released under CC BY-SA 4.0. If one ever must
  be edited, keep it in its own directory and record it here, so the boundary
  between our artwork and theirs stays obvious. Note that the build script
  overwrites nothing it has not downloaded, but *does* delete files for
  excluded stickers — so an edited file in `assets/stickers/` is not a safe
  place to keep work either way.
- [Twemoji](https://github.com/jdecked/twemoji) (CC BY 4.0) and
  [Noto Emoji](https://github.com/googlefonts/noto-emoji) (Apache-2.0 / OFL)
  are both more permissive and would drop the share-alike. Stickers are stored
  by OpenMoji hexcode rather than by filename precisely so either could be
  swapped in without touching a single saved album.

## Brand art — `brand/*.jpg`, and everything built from it

| | |
|---|---|
| **Files** | `brand/rook-source.jpg` (the icon), `brand/board-source.jpg` (the banner) |
| **Origin** | Generated with Google Gemini, from prompts written for this app |
| **Licence** | Ours, under the app's MIT licence |

Unlike everything else in this file these carry no third-party obligation —
they are here because the rule is to record what artwork is and where it came
from, and "a model made it" is a thing a future reader needs told.

`scripts/build-brand.sh` derives every launcher icon, the splash art and the
store graphics from those two files:

| Built | From |
|---|---|
| `assets/icon.png` | rook on `colors.background` |
| `assets/android-icon-{foreground,background,monochrome}.png` | the three adaptive layers |
| `assets/splash-icon.png` | rook, transparent |
| `assets/favicon.png` | rook on the ground |
| `brand/icon-play-store.png`, `brand/feature-graphic.png` | the store listing |

**Edit the sources and re-run the script; never touch the outputs by hand.**
They are committed so no one needs ImageMagick to build the app, which makes
them look editable and they are not — the next run silently reverts anything
done to them.

The rook is **cut off its background and re-composited onto `#221A26`** rather
than used as rendered. The generated plum is a near miss (about `#261C25`), and
a launcher icon sitting a shade off the splash behind it is the kind of thing
nobody can name but everybody sees. The banner keeps its own ground, because
nothing is ever placed against it closely enough for the difference to show.

The flood fill keys on four **sampled corner colours**, so replacing a source
means re-sampling them:

```sh
nix run nixpkgs#imagemagick -- brand/rook-source.jpg \
  -format 'tl:%[pixel:p{5,5}] br:%[pixel:p{2040,2040}]' info:
```

**The style is deliberate.** Flat vector, chunky rounded pieces, gold stars —
matching the OpenMoji stickers and the app's own flat artwork. The first pass
was a photoreal 3D render and read as an adult chess app. Two things to hold on
to if this is ever regenerated: **no faces on the pieces**, because the app has
no characters (see the note on the shelf in AGENTS.md's Design section), and
nothing pastel — the palette was pastel once and read as a toddler's toy.

## Sounds — `assets/sounds/*.wav`

| | |
|---|---|
| **Files** | every sound in the app |
| **Origin** | Mixed by `scripts/build-sounds.mjs` from the recordings in `scripts/sound-samples/` |
| **Recordings** | [VSCO 2: Community Edition](https://github.com/sgossner/VSCO-2-CE), by Versilian Studios / Sam Gossner and Ivy Audio / Simon Dalzell |
| **Licence** | CC0 1.0 for the recordings; the mixes are ours, under the app's MIT licence |

CC0, so no obligation. Its readme *asks* for a credit, which this is. The
recordings are the library's harp, glockenspiel, marimba, slit drum, wood clicks
and bell tree: mixed to mono, high-passed, trimmed to start on the hit, faded
and normalised, and otherwise as recorded. They are not in the app bundle.

**Edit the script and re-run it; never touch the files by hand** — the next run
reverts anything done to them. They are uncompressed on purpose; `src/ui/sounds.ts` says why.

## What is deliberately *not* used

- **[lila](https://github.com/lichess-org/lila) level data** (AGPL-3.0) — we follow
  a similar teaching order, which is an idea and free to reuse, but every FEN and
  star layout in `src/content/levels/` is our own.
- **[chessops](https://github.com/niklasf/chessops)** (GPL-3.0-or-later) — we
  hand-rolled `src/chess/` instead.

Both would relicense the whole app under a copyleft licence, which reopens the
long-standing conflict between GPL-family terms and the iOS App Store. If you
ever need a full chess-rules library (for tier 4's real games), use
[chess.js](https://github.com/jhlywa/chess.js), which is BSD-2-Clause.
