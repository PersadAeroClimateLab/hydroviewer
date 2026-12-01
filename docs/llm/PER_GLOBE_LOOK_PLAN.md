# Per-globe colormaps, stippling and ranges: scope (2026-12-01, branch `per-globe-settings`)

Request: let each globe have its own colormap, stippling and color range, with a legend for each. Today only the node
and the year are per globe (`MULTI_GLOBE_PLAN.md` decision D2); everything else lives once in `shared` and one
legend explains all globes. This note scopes the change and its alternatives.

**Decided and built 2026-12-01:** model B (shared look, a globe can detach whole), legend L2 (one panel, a row per
look), detaching by an explicit button on the globe's label (◐, pressed again to rejoin), the look as in §1 (dot
size, column height and the metric stay shared), saved files at `version: 1` with an optional `look` per globe, links
with the appended field 17. See `CLAUDE.md` for how it behaves; §2–§7 are the scoping as written before.

## 1. What "the look" would be

The settings that decide how a globe's data is colored and marked, and that a legend explains:

| Setting (`shared`) | Per globe? | Why |
|---|---|---|
| `colormap`, `reverse` | yes | the request |
| `ranges` (per metric) | yes | the request |
| `stipple` (statistic or off), `thresholds` | yes | the request ("stipplings") |
| `columnColormap`, `columnRanges` | yes | they color the same globe's columns; leaving them shared makes "Same as map" ambiguous |
| `stippleSize`, `columnScale`, `columnMultiplier` | no (proposed) | the column geometry is one per dot size, shared by every globe (`globeKit`); per globe means one geometry per globe. Possible, not asked for |
| `metric` | no | a per-globe metric changes the timeline (one series), the metric pane and the bandwidth budget; a separate step if wanted |
| `background`, `spin`, `trackball`, orientation and zoom | no | the stage's, not a globe's (D3) |

Call the first five rows the **look**: `{ colormap, reverse, columnColormap, stipple, thresholds, ranges, columnRanges }`.

## 2. Where the work is

Measured against the code as of `219c7b3`:

- **Renderer (`globe.ts`, `globeStage.ts`): small.** Ranges and the stipple threshold are already per-globe uniforms,
  and each globe already loads its own statistic (`load(node, metric, year, stipple)`). Only the lookup tables live in
  the shared kit (`kit.uniforms.lut`, `columnLut`, `setColormaps`): they move into `createGlobe` (two 4 KB textures per
  globe, at most 12). `update(globe, state)` reads the globe's effective look instead of `state`. The stage's closest
  zoom uses the tallest columns of any stippled globe. About 40 changed lines, no shader change.
- **State (`globes.ts`, `shared.svelte.ts`): small.** `Globe` gains `look?: Look`; `lookOf(globe, shared)` returns
  it or the shared look. Plain functions, testable in `tests/globes.test.ts`. `add()` copies the focused globe's look
  with its node (as it does now with the pick).
- **Saved views (`snapshot.ts`): small to medium.** Each saved globe may carry a look; `restore()` checks each one's
  colormaps, statistic and keys against the catalog as it does the shared look now, with notices per globe. Files are
  "every setting in full", so a file carries the shared look plus each detached globe's look. The file `version`
  stays 1 (an optional field; older files have none), or goes to 2 if a strict marker is wanted.
- **Links (`link.ts`): small. The schema does not break.** The versioning rules allow appending a field:
  field 17 `looks`: `[[globe position, look fields…], …]` for detached globes only, colormaps by `COLORMAPS` place as
  in fields 4 and 6, numbers rounded as in 11–13. Fields 4–13 keep their meaning as the shared look, so every v1
  link still opens exactly as before, and a link with no detached globe is byte-identical to today's. One more
  pinned link in `tests/link.test.ts`; one row in `VIEW_LINKS.md`. A v2 is needed only if the shared look is
  dropped (option A below) and fields 4–13 are reinterpreted.
- **UI (`App.svelte`, `SettingsMenu`, `ColormapPicker`, a legend component): medium, and most of the decisions.**
  Which globe a control edits, how a globe is told apart from the others in the legend, and how the legend stays
  readable with six globes. See §3 and §4.
- **Exports: small.** The PNG and GIF already capture every `.legend` element. The equirectangular field PNG and the
  file names use the focused globe's look.
- **Docs:** D2 in `MULTI_GLOBE_PLAN.md` reverses; `CLAUDE.md`, `DEV_PLAN.md`, `VIEW_LINKS.md`.

Overall: the renderer and data paths are already nearly per-globe. The cost is in the UI model and the legends, and
in keeping saved views and links honest about every globe's look.

## 3. Models for who owns a look

**A. Every globe owns its look.** The look fields move into `Globe`; the controls edit the focused globe (as the data
tree does); an "Apply to all globes" action copies it. Simple to reason about. But the common case (all globes alike)
then needs that action after every change, or the controls must edit the selection instead, and the link schema
needs a v2 (fields 4–13 lose their meaning).

**B. Shared look, globes can detach (recommended).** `shared` keeps the look every globe uses by default. A globe can
be *detached*: it gets a copy of the shared look, and from then on its own controls change only it; *rejoining*
drops the copy. Whole-look detachment, not per-setting overrides: a globe either follows the shared look or owns all
of it, which keeps the merge trivial (`globe.look ?? shared`) and the legend unambiguous. With nothing detached, the
app behaves and saves exactly as today. Non-breaking for links and files.

**C. Per-setting overrides.** As B, but a globe overrides only some settings (say its colormap) and follows the
shared look for the rest. The most flexible, and the hardest to read: the legend has to say which parts of a globe's
look are its own, and every control needs a third state ("inherited"). Not recommended unless B proves too coarse.

**D. Look groups.** Each globe belongs to a named group (A, B, …) that shares a look, with a legend per group. Covers
"these two in viridis, those three in magma" without repeating edits. It generalizes B (B is one group plus
singletons), at the cost of group management in the UI. A later step on top of B if it is asked for.

## 4. Legends

- **L1. One legend per globe, in its cell** (under the globe or its label). Always next to what it explains, but
  with six globes the cells are small and the legends cover them. The stippling text needs to fold away.
- **L2. One floating legend panel, one row per look (recommended with B).** The first row is the shared look, labelled
  with the globes that use it; then one row per detached globe, labelled with its name (as on its label, or a short
  marker such as ①②③ also shown on the globe labels). Each row has its own bar and range thumbs, which edit that
  look. With nothing detached it is exactly today's legend. It stays draggable, and the PNG and GIF pick it up as now.
  Grows by about 60 px per detached globe (bar, ticks, stippling line); the stippling description could show only
  where it differs from the row above.
- **L3. The focused globe's legend only.** Simplest, but it misleads for every other globe; rejected.

## 5. Editing (with B and L2)

- The gear menu's look controls and the top-bar colormap picker edit **the focused globe's look**, which is the
  shared look while the focused globe is not detached. That matches the data tree (which edits the focus). Editing a
  look while a shared globe is focused changes all globes that share it, as now.
- Detach and rejoin: a menu entry or a small button on the globe's label ("Own colors" / "Use shared colors").
  Alternatively detaching happens implicitly on the first edit while some toggle ("Change only this globe") is on;
  an explicit action is clearer and easier to save.
- Each legend row's range thumbs edit that row's look, regardless of focus.
- `+` copies the focused globe including its look (detached or not), so "compare viridis with magma on the same
  data" is: +, detach, pick magma.

## 6. Alternatives that avoid per-globe looks

- **Two tabs from a link.** Copy link, open it twice, change the colormap in one. Works today, nothing to build; no
  shared orientation and no single picture.
- **Colormap comparison only.** A focused "compare colormaps" mode: the same globe drawn with 2–4 colormaps side by
  side. Narrower than the request; it would reuse most of B's renderer change anyway.
- **Per-globe auto range only.** A switch that fits each globe's range to its own data (for members with different
  climatologies). Small, but it does not cover colormaps or stippling, and a range per globe needs the legend work
  regardless.

## 7. Open decisions

1. Model: B (recommended), A, C or D.
2. Which settings make up the look: §1's proposal, or also dot size and column height (one column geometry per
   globe), or the metric (a separate, larger step).
3. Legend: L2 (recommended) or L1.
4. Detaching: an explicit action on the label or in the menu, or a "change only this globe" toggle.
5. Saved files: keep `version: 1` with an optional per-globe look, or bump to 2.
