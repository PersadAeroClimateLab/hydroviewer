# hydroviewer

Static web app for visualizing climate data (CMIP6, MERRA, ERA5, observational datasets; precipitation
first). Hosted on GitHub Pages. Data lives in Zarr stores in a public bucket (Cloudflare R2). There is
no compute server and no rendering server: everything is drawn in the browser with three.js and Observable Plot.

Read `docs/llm/DEV_PLAN.md` before making architectural decisions. It records the stack, the data
contract, the rationale, and the open questions. If you change a decision, update the plan in the same
change.

## Project state

Live at `https://persadaeroclimatelab.github.io/hydroviewer/` (Pages, deployed from `main`), reading the **real
CMIP6 bucket on R2** (`https://hydroviewer.bandicoots.net/v1`: 10 models, four SSPs, 1950–2100, from
`prep/pipeline/`). Everything below is merged into `main` (last: the rotation GIF, 2026-11-30): the front-end
overhaul (2026-11-17), the data tree (`docs/llm/DATA_TREE_PLAN.md`, plan step 8b), multiple globes
(`docs/llm/MULTI_GLOBE_PLAN.md`, step 8c: selection, per-globe years, a grid fitted to 1–6 globes with + and ×), real
data (step 8), saved views and links (step 10). Next steps are not chosen yet (candidates at the end of the plan's
§8). `App.svelte` is a full-screen stage of three.js globes side by side (`src/viewports/globeStage.ts`, one
`globe.ts` per globe) with floating panels, on **data read from the bucket**: in dev too the R2 bucket
(`VITE_DATA_URL` in `.env`; local copies removed 2026-12-01 to save space), or a local one through the emulator: the
mock (a multi-model, multi-scenario ensemble of analytic 360 × 180 annual fields for 1950–2100 written by
`prep/make_mock.py`) or a pipeline build, both in one layout; see Data path. `main.ts` loads the bucket's `catalog.json`
(`loadCatalog()`), sets up one globe on the tree's first selection (the SSP2-4.5 multi-model mean), or on a view
link's focused globe when the page was opened from one (`#v1=…`, see Saved views), opens it (`openNode()` in
`src/data/catalog.ts`) and then mounts `App` with it, its years and the link, whose view App then applies; if that fails the page shows only
the error. More globes come from the tree chip's +. Each globe (`shared.globes`: `{ id, selection, node, year, look? }`, rules in
`src/state/globes.ts`, tested in `tests/globes.test.ts`) has its own pick and year, and may have its own **look**
(2026-12-01, `docs/llm/PER_GLOBE_LOOK_PLAN.md`, model B: `Look` = colormap, reverse, column colormap, columns by statistic,
stippled statistic, thresholds, color ranges and column ranges; `lookOf()`; dot size, column height, metric, background and
spin stay shared). The ◐ button on a globe's label **detaches** it (a copy of the shared look, and the globe is
focused) or, pressed again, rejoins the shared look; `add()` copies a detached look. The colormap picker and the
gear menu's look settings edit the focused globe's look (`edit` in `App.svelte`: its own, or the shared one; the menu
says which while any globe is detached). While any is detached the labels show the globes' numbers and the legend
has a row per look: the shared one with the globes that follow it, then each detached globe's, each row with its own
color bar, range thumbs and stippling word; each globe has its own lookup tables in `createGlobe()`; `App` keeps a dataset per node key
(`openNode`, each store and node opened once, shared by globes on one node) and sets the globe's `node` once loaded,
on which it reloads; a newer pick wins over a slow load, and a failure shows a notice. The **focus** (`shared.focus`)
is the globe the data tree edits, whose dataset the metric pane, legend and PNG export use and whose series the
timeline charts; `shared.selected` are the globes the timeline moves (none: all, decision D5). A click on a globe
(or its label) selects it alone, again on the only selected one deselects it, Shift/Ctrl/Cmd-click toggles
(`pick()`); a drag rotates instead. The timeline's year range is the focus's first node's (every mock node has the
same). Not done: greying out metrics a node lacks (every mock node has all four):

- **Data tree** (top, `src/ui/DataTree.svelte`; rules in `src/data/tree.ts`, tested in `tests/tree.test.ts`): closed,
  a chip at the top centre reads out the focused globe's selection ("SSP2-4.5 › CanESM5 › Ensemble (50)") and toggles
  the pane; its + adds a globe (a copy of the focused one, placed after it and focused, so the tree then edits it;
  `add()` in `src/state/globes.ts`; at most 6, 3 on phones, `MAX_GLOBES`). Open, the pane takes a row under the top
  row (right of the metric pane) and the globes stay below it (`shared.insetTop` from the pane's lower edge, or the
  chip's when closed). Columns: the dataset (one entry, the catalog's `dataset.label`, e.g. "CMIP6 · AWS", with the
  scenario count; a label, not a button, linked to the scenario shown), scenarios (with model counts), models (sorted by ensemble size, "All models" first; sub-columns of 9 to 14 rows, scrolling
  sideways when there is no room, the picked one scrolled into view), members (an "Ensemble mean" button and a grid
  of 14 px cells: solid with maps, hollow without, blue when picked, the id in the heading on hover). Links are
  SVG curves measured from the items' boxes after each change, thicker for bundles; one that would cross other
  models' names runs along the band above the first row instead. Arrow keys move within a column, Escape closes.
  Phones: the chip gets its own row and the open pane covers the page, columns stacked, no links. Checked with 8
  and (catalog swapped in the browser) 45 models per scenario.

- **Metric pane** (left, `src/ui/MetricPane.svelte`): app title, dataset (model, experiment, member) and its
  metrics grouped (mock: mean precipitation and ten ETCCDI precipitation indices stored at yearly or monthly
  frequency, in groups totals and intensity, extremes, heavy-precipitation days, spells; no temperature, no
  daily data); picking one shows
  it on the globe, legend and timeline (`shared.metric`). Collapses to a title chip («, ☰). Open on wide screens,
  where the globe centres in the area right of it (`shared.insetLeft`; `setViewOffset` shifts the projection, the
  camera stays on its axis, eased); on phones it starts closed, covers the page when open and closes on a pick.
  At its foot (the page's bottom left), small and muted, the developer's contact (`src/ui/Contact.svelte`, values in
  `src/contact.ts`): the name ("Cameron Cummins"), the address as a mailto link with the subject "Hydroviewer feedback" and a
  copy button ("Copied" for 1.5 s; falls back to `execCommand('copy')` where the Clipboard API is missing, i.e. not
  https or localhost), and, after a blank line's space, "Report an issue" (the GitHub repo's new-issue page). The address is decoded with `atob`
  at run time, so the built files never hold it whole (a string join was folded back by the minifier; checked with
  grep on `dist/`). Hidden with the pane folded; the gear menu's **About Hydroviewer** (`src/ui/About.svelte`, a
  native modal `<dialog>`) has it too, with the version (`package.json`, now `0.1.0`) and credits: the CMIP6
  acknowledgement for real data or a mock-data note (`catalog.mock`), Natural Earth, viridis/magma (CC0), Francesca
  Samsel (the other built-in colormaps), SciVisColor.
  Data model in `src/data/cmip6.ts`: a `Dataset` has `Metric`s, each with its field per year, global-mean series
  and `Statistic`s (same ids across metrics, so the stippling pick survives a metric change).

- **Globes** (`globeStage.ts`): one `WebGLRenderer` and canvas for all (Chromium keeps 16 WebGL contexts per page),
  each globe drawn into its cell with `setViewport`/`setScissor` and one camera aimed per cell; shared across globes
  (`globeKit()` in `globe.ts`): geometry, coastlines, lookup tables, light, column settings; per globe
  (`createGlobe()`): its field and stipple textures, ranges, threshold and latest-wins loading. The cells are a grid
  (`layout()` in `src/viewports/grid.ts`, tested in `tests/grid.test.ts`: the column count giving the biggest globe,
  on a tie the fewest empty places, a short last row centred), 16 px apart (`GAP`: each globe is clipped to its cell,
  so zoomed in they stay apart), in the area the panels leave (`insetLeft` the metric pane, `insetTop` the tree's
  chip or open pane, `insetBottom` the timeline); on a change they move over 300 ms (`MOVE`, by time, not frames); `onCells` reports them to `App`, which draws a label above each globe (path and year;
  accent when selected, bold for the focus; a button, so keyboard-selectable; × removes the globe, not the last one) and a tint behind selected cells. All
  globes share one orientation and zoom (D3). Per globe: longitude/latitude per pixel from the sphere position (coarse mesh, no pole pinching), one float
  texture refilled in place when the year changes, colormap lookup in the fragment shader, Natural Earth
  coastlines, a faint rim halo. Grab-to-rotate keeps the grabbed point under the pointer (`grab.ts`, north
  stays up, a flick coasts to a stop) within 30% of the globe's on-screen radius; beyond that `softLimit()` eases it
  so the globe turns slower and slower toward the edge and stops past it (the edge is where a pixel covers a
  large angle and dragging got erratic). OrbitControls only zooms. **Trackball rotation** (branch `trackball-camera`, 2026-12-01;
  a switch in the gear menu, `shared.trackball`, on by default): the globes turn about any axis by the shortest
  rotation that keeps the grabbed point under the pointer (over the poles, rolling), flicks coast about that axis and
  the spin turns them about their own (tilted) axis; switching off sets them upright around the point facing the
  camera. The **Turn north up** button (a compass needle, right of the camera; disabled with the trackball off) eases
  them upright around that point over 500 ms (a `northup` event on the stage's canvas). Saved views and links assume
  north up, so the schema is unchanged: a tilted view reopens upright around the same centre. Spins on its own by default (`shared.spin`; a turn in 90 s, eastward, paused
  while grabbed and until a flick has coasted out; off by default under `prefers-reduced-motion`), toggled by the
  Spin switch left of the colormap (a checkbox with `role="switch"`; on phones only the switch shows, its word stays
  for screen readers). Draws only while something moves, so every frame while spinning and nothing while idle
  with spin off (check idle frames with spin off).
- **Stippling and columns** show a per-cell ensemble statistic (`Statistic` in `src/data/cmip6.ts`, the output
  contract: one grid per time step on the field's grid, `units`, `long_name`, `display_range`, `stipple_threshold`,
  `actual_range`).
  Mock: computed from the runs in `prep/make_mock.py` (`Spread`): agreement (fraction of members, or of models for
  the multi-model mean, on the side of the majority's sign of change from each run's 1961–1990 mean, 0.5–1,
  threshold 0.8) and spread (standard deviation of that change; display range per metric in `METRICS`, threshold
  half of it). A member shows its ensemble's statistics. The gear menu picks which statistic is stippled, or off
  (`shared.stipple`, default spread); the legends name it with its symbol and one word ("Spread", "Agreement", in full on
  hover; a whole line until 2026-12-04), with an info button beside it opening a dialog on how agreement and
  spread are calculated (`src/ui/StatInfo.svelte`, 2026-12-04; its `HOW` sentences are the pictures' notes); the PNG,
  GIF and MP4 write the stippling in full and how its statistic is calculated under the timeline (`noteLines()`,
  `drawNotes()` in `screenshot.ts`). A Threshold slider in the gear menu
  moves the stipple threshold between the statistic's `actual_range` (min and max over all years, written by prep,
  so the browser reads no extra data); moved values live in `shared.thresholds` by `<metric>/<statistic>`, and the
  globe only sets a uniform. Per globe (`createGlobe()`):
  - stippling: in the fragment shader, dots fixed to the surface on rows `shared.stippleSize` degrees apart (a Dot
    size slider in the gear menu, 1–6°, default 2.5°; radius a fifth of the spacing, so bigger dots, fewer of them,
    same stippled area), fewer per row toward the poles, each whole: threshold and ink (dark on light colors,
    light on dark) decided at its centre.
  - columns (2026-11-18, replacing the elevation relief): a radial 8-sided prism through each dot, as wide as the
    dot, from just under the surface to `value / top of display range` (clamped at 1) × `shared.columnScale` ×
    `shared.columnMultiplier` of the radius (a Column height slider in the gear menu, 0–20%, default 8%, times an
    integer multiplier from − / + buttons, ×1–×10; 0 leaves dots only; both disabled with stippling off). Colored
    with the field at the dot's centre, through the surface's colormap or one of their own (`shared.columnColormap`,
    Column colors in the gear menu, "Same as map" = null; a second lookup table on the column material; while it
    differs from the surface's, the legend adds a color bar for the columns), sides lit from the upper left. **Color
    columns by statistic** (gear menu switch under Column colors, part of the look, `columnsByStatistic`, off by
    default, 2026-12-04): the columns take the stippled statistic's color instead (in the column colormap or the
    map's, over the statistic's display range; the legend's column bar then shows the statistic, its moved range in
    `columnRanges` by `<metric>/<statistic>`; the pictures' note says "colored by it"). One instanced draw of every dot centre
    (`dotCentres()`, the shader's layout; at most 41k at 1°); the vertex shader reads the statistic and collapses
    those below the threshold, so threshold, height and a year step only set uniforms or refill the texture. A new
    geometry per dot size (three fixes an instanced geometry's largest instance count when first drawn). The closest
    zoom (`controls.minDistance`) stays 0.05 outside the tallest columns. Grabbing intersects the unit sphere.
  The PNG export has neither (color only).
- **Timeline** (`timeline.ts`, bottom): the focused globe's global mean 1950–2100 as a Plot line with a draggable
  year needle at its year (also a keyboard slider) and ◀ ▶ buttons stepping one year, both setting the year of the
  selected globes (all when none is; they snap to one year); small accent ticks on the axis mark the other globes'
  years. The series is loaded by node key (not the focused `dataset`, which follows a moment later). Over the node's plume (`Series.plume`, faint lines:
  its ensemble's members for an ensemble or member, the scenario's models' ensemble means for the multi-model mean;
  read whole per metric from the series store `members.zarr`, `seriesRows()` in `catalog.ts`). The selected member
  (the focused globe's `selection.member`, also one without maps) is drawn in the accent color, and the line nearest the pointer
  (within 6 px at its year) in the text color, named with its value top right; both are an SVG overlay redrawn on
  its own (`mark()`), not the chart.
- **Smaller screens** (below 1060 px since 2026-12-04, 840 before; `roomy` in `App.svelte`, a breakpoint of its own:
  the desktop top row of pane, tree chip and tools needs 1060 px with undo and redo, and already ran past the edge
  below ~990 px without them): undo, redo, Copy link, the QR code, the camera's pictures and Turn north up leave the top row for
  the gear menu (`actions` on `SettingsMenu`), leaving Spin, the colormap and the gear;
  the closed metric pane's chip shrinks (the metric's name elided), so 320 px phones keep the gear and the
  timeline's ▶.
- **Interface size** (a gear-menu slider, ×1 to ×2 in steps of 0.1, `DEV_PLAN.md` phase 15; a switch to ×1.6 until
  2026-12-03): for touch-screen kiosks, the HUD, the globe labels and the GIF cover are drawn `ui` times larger with
  CSS `zoom`, the globes' canvas not. Applied when the slider is released (the menu holding it grows with it; arrow
  keys apply each step), the value shown meanwhile. Kept in localStorage (`hydroviewer.uiScale`), not in views or
  links; a change resets the legend's position.
  Under `zoom` boxes and pointer coordinates are the screen's, layout and SVG ones the element's own: code that mixes
  them divides by `currentCSSZoom` (timeline, `draggable.ts`, the tree's links, `ColorPicker`), insets multiply by `ui`, and
  viewport units (zoomed too) are divided by `--zoom`, set on the HUD (`calc(100dvh / var(--zoom, 1) - 80px)`).
- **Orientation symbol** (`src/ui/Gnomon.svelte`, 2026-12-03): a small wireframe globe turned like the globes
  (equator, prime meridian, N arrow, the facing point's lat/lon), from the stage's `onTurn` (4th argument of
  `globeStage()`). Floating: at first in the page's bottom right corner beside the timeline's foot (the timeline
  keeps clear of that spot: narrower and moved left where centring would reach under it, `--beside` on `.time`), dragged (or moved
  with arrow keys while focused) like the legend, its offset in localStorage (`hydroviewer.gnomon`; the gear menu's
  Reset legend and orientation positions, and an interface size change, reset both); a click without a drag, or Enter
  or Space, turns north up (trackball on). In the PNG,
  hidden while the GIF is made. Its SVG is styled with attributes and `currentColor`, not the stylesheet:
  html-to-image copies an `<svg>` whole (`cloneNode(true)`), so only the `<svg>` gets its computed style (the N arrow
  is a second `<svg>` for the accent color). The same holds for any SVG a picture should show.
- **Undo and redo** (top right, the first two tools; `src/state/history.ts`, tested in `tests/history.test.ts`,
  `docs/llm/UNDO_PLAN.md`, 2026-12-04): up to 50 steps back through what the viewer shows: the shared state less the
  insets, `spin` and `trackball` (and not the camera, the panes, positions, interface size or imported colormaps).
  An `$effect` in `App.svelte` snapshots that part of `shared` and records it once nothing has changed for 500 ms
  (`SETTLE`), so a drag or quick year steps are one step; a globe's `node` arriving is not a change (`key()`). Undo
  and redo assign the snapshot back, keeping globe ids and nodes, so nothing reloads; a new change drops the redo
  steps. Opening a saved view or a pasted link is a step, the link the page opened with is not. Tooltips name the
  change ("Undo adding a globe", `describe()`); Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z and Ctrl+Y, except in text fields.
- **Copy link** (top right, left of the QR button): copies a link to the view (Saved views below) and says so in a
  notice (naming any imported colormap in use, which others must import themselves).
- **QR code** (right of Copy link, left of the camera; `src/ui/QrLink.svelte`, 2026-12-04, `DEV_PLAN.md` phase 22):
  a dialog with the same link (`viewLink()`) as a QR code (lean-qr, loaded on click; error correction M, black on
  white whatever the theme), so a phone can pick up a kiosk's view, with the imported-colormap warning. On a
  developer's page (not https, or localhost or a private address) it makes no code and says it is a developer
  version, so the browser tool's `http://web:5173` shows only that.
- **Camera** (top right, left of Turn north up and the Spin switch; a menu, `src/ui/CameraMenu.svelte`): **Picture (PNG)** saves a PNG (`hydroviewer-<metric>-<year>.png`, 2× pixels) of the
  globes with their labels, the legend and the timeline under a heading ("Hydroviewer · Precipitation, mm/day"),
  without the tree, metric pane, tools, menus, notices, × buttons and the color range's thumbs (all marked `data-no-shot`) or the
  selection's highlight (`class:shooting` on `main`). `src/ui/screenshot.ts`: the globes' canvas is read through a
  `capture` event that redraws and calls back in the same task (no `preserveDrawingBuffer`), laid over the canvas as
  an image while html-to-image renders `main`, then cropped to the cells, legend and timeline. **Rotation (GIF)**
  (`src/ui/rotationGif.ts`, 2026-11-30) saves `hydroviewer-<metric>-<year>.gif`: one full eastward turn of the globes,
  framed like the PNG, looping, 720 px wide, 25 fps, 12 s (300 frames 1.2° apart; 7.6–9.2 MB measured for one to
  three globes). The page around the globes is drawn once (html-to-image) as a layer under them (the stage's
  background and the heading) and one over them (labels, legend, timeline); each frame turns the globes with
  `setview` and copies the canvas through a `draw` event (redrawn and handed over in the same task, no PNG); gifenc
  (loaded on click) maps every frame to one palette from 8 frames spread over the turn and writes only the changed
  pixels. A cover with "Making the GIF… n / 300" and Cancel holds the page still; the view is restored after.
  Always north up: frames are turned with `setview`, which sets the globes upright, so a trackball's tilt is dropped
  and the globes stay north up after the GIF (decided 2026-12-01: no GIFs of tilted or inverted globes). Made in
  the browser and downloaded, never stored. 60 fps is impossible in a GIF (delays in 1/100 s; browsers slow anything
  under 20 ms to 100 ms) and 50 fps measured 14–17 MB. **Rotation (MP4)** (`src/ui/rotationVideo.ts`, 2026-12-04,
  `docs/llm/MP4_EXPORT_PLAN.md`) saves the same turn as `hydroviewer-<metric>-<year>.mp4`: H.264 from the browser's
  `VideoEncoder`, muxed by mp4-muxer (loaded on click), fitted inside 1920 × 1080 or, chosen under the entry, 3840 × 2160 (`…-4k.mp4`) in the
  page's shape, 60 fps, 12 s (about 16 MB, or 42 MB in 4K). Chunks are muxed after the encoder's flush with decode times, since Firefox's encoder (x264) makes
  B-frames, which the muxer otherwise refuses. Each size listed only where H.264 encoding at that size is supported (`videoSizes()`), so never outside a
  secure context: the browser tool's `http://web:5173` lacks it, a localhost pipe in the script gives it. Both
  rotations take their frames from `src/ui/rotationFrames.ts`; for pictures finer than the screen it sets the stage's
  `pixelratio` event (restored after). The cover reads "Making the GIF…" or "Making the MP4…".
- **Colormap** picker (`src/ui/ColormapPicker.svelte`, top right with no word beside it since 2026-11-30, also the
  gear menu's Column colors with a "Same as map" entry): a button and a listbox, not a native select (which cannot show images in every browser), each entry with
  a preview swatch (`src/ui/swatch.ts`: the map's `bakeLut()` table as an image URL, cached by content so a
  re-imported map under the same name gets a new one; pixel-identical to the legend's color bar), imported maps
  under their own heading; arrow keys, Home/End, Enter or Space, Escape (closes only the list, not the gear menu)
  and an outside click. On phones the button shows the swatch only. **Reverse colormap** (a switch at the top of the
  gear menu, `shared.reverse`, off by default, 2026-11-30): `reversed()` in `src/viewports/colormaps.ts` mirrors the
  points (keeping hard steps' order), applied where the map is drawn: the globe stage (and so the columns while they
  follow the map, not a colormap of their own), the legend's color bar, the PNG export (file name ends
  `-reversed`) and the picker button's swatch (flipped; the list's stay as the maps are). And the **settings gear** (top right; its menu downloads the field as an
  equirectangular PNG, one pixel per cell, `exportPng.ts`, saves and opens views, and imports colormaps; below Reset legend position and above Download PNG,
  **Background Color**: `shared.background`, the stage's color behind the globes, flat, with a Default button back to
  the theme's soft gradient (null); applied by overriding `--stage-inner` and `--stage-outer` on `main`, so the
  camera's PNG, which fills with `--stage-inner`, matches. Under it the **Black coastlines** switch
  (`shared.blackCoastlines`, 2026-12-04): the coastlines black instead of white (a `color` uniform on the shared
  coast material), in saved views, links (field 18, appended to v1) and undo. Its swatch opens `src/ui/ColorPicker.svelte` in place in
  the menu (not a floating window, which the scrolling menu would clip; not the native color input, whose system
  dialog has a confirm button and cannot be changed): a hue and saturation wheel, a brightness slider and the hex
  code, each change applied at once; Escape closes only it. The tools panel sits above the timeline, and above the
  legend while its menu is open; the menu scrolls on short screens), **color bar** (bottom left;
  `src/ui/ColorScale.svelte`, 2026-12-01: one for the map, and one for the columns while they have their own
  colormap). The bar is a canvas on the metric's display range, drawn from the same lookup table as the globe: the
  colormap runs between the picked min and max and the bar holds the end colors beyond them, as the globe does, so
  each place on the bar is one value in its globe color. The min and max are a double slider's two thumbs on the bar
  itself (`src/ui/RangeSlider.svelte`: two overlaid native range inputs, only the thumbs take the pointer, kept a
  step apart, the bar as their track), within the display range (metrics have no `actual_range` yet, so it cannot
  widen past it). Labels under the thumbs give the picked values, joined into one "lo–hi" between them where they
  would touch; while moved, the display range's ends are labelled too (muted, hidden where they would touch another
  label; all measured). Moved ranges live in `shared.ranges` and `shared.columnRanges` by metric id, a Reset link
  appears on a moved one's heading line (so the pictures, which leave it out, keep no gap), the globe only sets uniforms (columns
  without their own colormap follow the map's range) and the PNG export uses the map's range. The legend panel is
  draggable anywhere over the globe (`src/ui/draggable.ts`, a Svelte action: pointer or arrow keys while the panel
  itself has focus, kept inside the page, re-clamped on resize; moves by `translate` only, so the globe does not
  redraw); its offset is kept in localStorage and reset by double-click (not on its controls) or the gear menu.
- **Colormaps** are SciVisColor ColorMoves JSON exports (`{ colormaps: [{ name, space, points: [{ x, o, r, g, b }] }] }`),
  parsed by `src/data/colormoves.ts`. Built-ins are the files in `src/assets/colormaps/` (id = path without
  `.json`): viridis and magma, then 47 maps by Francesca Samsel (and four more in `structured`, 2026-12-04) in subfolders that are the picker's group headings
  (cool, warm, neutral, structured, hue-cycling, discrete; converted once from her ParaView XML and text files,
  four left out for now, `DEV_PLAN.md` step 6; credited in About). A new export dropped there ships as built-in;
  `tests/colormaps.test.ts` checks every file and that a reversed map mirrors its original. Users
  import their own through the gear menu or by dropping a file on the page; those live in localStorage
  (`src/state/colormaps.svelte.ts`). `bakeLut()` in `src/viewports/colormaps.ts` blends the points in Lab or RGB
  into one 1024-entry table that the globe shader, color bars and PNG all sample. Opacity is ignored.

The page starts on the colormap 213b (`defaultColormap` in `src/state/colormaps.svelte.ts`, viridis until 2026-12-03;
links are unaffected, their colormap default being the frozen `COLORMAPS[0]`, viridis).

Shared state (the look fields being the shared look) is `{ colormap, reverse, background, blackCoastlines, metric, insetLeft, insetTop, insetBottom, spin, trackball, globes, focus, selected, stipple, columnScale, columnMultiplier, columnColormap, columnsByStatistic, stippleSize, thresholds, ranges, columnRanges }` (`src/state/shared.svelte.ts`; the colormap object itself, so viewports need no
registry). Real data is in the same layout as the mock (the pipeline writes `catalog.json` and annual
metrics from daily `pr`; model set decided 2026-11-19: 10 models in all four SSPs, at most 10
members each, `docs/llm/DATA_VOLUME.md` §4b; built 2026-11-20 into `.../cmip6-full`, uploaded to R2 and read
on Pages and in dev (the local copy removed 2026-12-01); display ranges in `prep/bucket.py`'s `METRICS` set from its 99th percentiles,
shared with the mock, whose bucket keeps the old ranges until regenerated).

**Saved views** (branch `saved-state`, `DEV_PLAN.md` phase 10): the gear menu's **Save view…** downloads
`hydroviewer-view-<metric>-<year>.json` and **Open view…** (or dropping the file on the page; told from a colormap
export by its `format`) restores it. `src/state/snapshot.ts` (plain functions, tested in `tests/snapshot.test.ts`):
`save()` writes every globe's pick and year (and a detached globe's look, whole), focus and selection, every setting in `shared` except the insets
(including the background color), and
the view (`lon`, `lat`, `zoom`, read from and set on the stage's canvas through `view` and `setview` events);
`restore()` checks every name against the catalog and falls back with a notice. Built-in colormaps by id, imported
ones whole. Names only, never the bucket or catalog positions. Not saved: panes open or closed, the legend's
position. Links (stage 2): `src/state/link.ts` encodes a saved view as a fragment `#v1=<payload>` (data by name;
built-in colormaps by place in the append-only `COLORMAPS`; imported maps by id only, so the opener falls back to
the default colormap, 213b, without them). Its schema and versioning rules are in `docs/llm/VIEW_LINKS.md` ("Link schema"): a released
version is frozen (pinned by `tests/link.test.ts`), a new field is appended, anything else is a new version whose
decoders for older links stay. Stage 3: the **Copy link** button (left of the camera) copies this page's address
without its query (a link names no bucket, so `?data=` is dropped) and `#v1=…` (`copy()` in `src/contact.ts`, with its
fallback where the Clipboard API is missing). A page opened from a link sets up the link's focused globe first
(`fitSelection()` in `snapshot.ts`), so the default globe's data is never fetched, then App applies the whole view
through the same `openView()` as a file ("Opened the shared view.", or the warnings); a link pasted into an open tab
(only the fragment changes) is applied on `hashchange`; an unreadable link leaves the default view with "Could not
open the link: …". The fragment stays in the address bar (a reload reopens the shared view); the address bar is not
kept in step with the view (decided: a button only).
The Pages workflow deploys every push to `main` (last run 2026-11-30, succeeded; see Deploy).

**Removed (2026-11-17):** the trame/ParaView server and its iframe viewport, and the earlier analysis/layout grid
shell (sidebar, Total Precip./Trend/Extremes/Engines analyses, flat map, relief globe, contour boxplot view, Plot
panels, URL-hash sync). The last version with all of it is merge `6506c10` on `main` (tag `grid-trame-archive`);
`git checkout grid-trame-archive` to look at it.

## Stack (see the plan for detail)

- Vite + TypeScript, Svelte 5 (plain Svelte, not SvelteKit)
- three.js for maps and globes, Observable Plot for charts
- zarrita.js reading Zarr v3 (`bytes` + `gzip` only) over HTTP
- html-to-image for the camera's pictures, gifenc for its GIF, mp4-muxer for its MP4 and lean-qr for the link's QR code only (all loaded on click; reasons in the plan's stack table)
- Docker Compose for dev (`node:22-alpine`, Vite on port 5173, bind-mounted source); Python only in `prep/`

## Commands

```bash
docker compose up -d web data                     # dev server (HMR) on :5173 and bucket emulator on :9000
docker compose logs -f web
docker compose run --rm --no-deps web npm run check   # svelte-check (type check)
docker compose run --rm --no-deps web npm test        # tests/*.test.ts (node --test; data tree, globes, grid, colormaps, views, links, undo)
docker compose run --rm --no-deps web npm run build   # production build into dist/
docker compose build web                          # after changing package.json or the Dockerfile
```

- **Deploy:** `.github/workflows/pages.yml` runs on every push to main: `npm ci`, `npm run check`, then
  `npm run build -- --base=/<repo>/`, published with `upload-pages-artifact`/`deploy-pages`. Repo setting once:
  Settings > Pages > Source: GitHub Actions. Repository variable `DATA_URL` becomes `VITE_DATA_URL`; unset, the
  page reads `http://localhost:9000` (`?data=` still overrides). The page needs a bucket with `catalog.json`;
  `DATA_URL` is set to the R2 bucket (the deployed build reads `https://hydroviewer.bandicoots.net/v1`). To check a Pages-like build locally:
  `docker compose exec web sh -c 'npm run build -- --base=/hydroviewer/'`, then
  `docker compose exec -d web vite preview --host --port 4173 --base /hydroviewer/` and open
  `http://web:4173/hydroviewer/` with the browser tool.
- Dependencies live in the image at `/node_modules` (the repo is bind-mounted at `/app`), so there is
  no `node_modules` on the host and no volume to clear. Rebuild the image after any dependency change.
- Edits to `src/` hot-reload. Set `VITE_USE_POLLING=true` on Docker Desktop (Mac/Windows). After a git checkout,
  merge or branch switch, run `docker compose restart web`: Vite can keep a file version from mid-switch (seen
  2026-11-17: `app.css` without `.panel`, so every panel lost its background).
- Vite only accepts the `localhost` and `web` hosts (`allowedHosts`); add others in `vite.config.ts`.
- The sandbox does not publish ports to the host by itself; see the parent CLAUDE.md (`sbx ports`).
  Publish 5173 (the page reads R2 directly); also 9000 only when serving a local bucket with the emulator.

## Data path

- **Source:** the public `cmip6-pds` S3 bucket (Zarr v2, blosc, chunks of ~100 MB). It is only a
  source: the app cannot use it directly. Keys are
  `CMIP6/<activity>/<institution>/<model>/<experiment>/<member>/<table>/<variable>/<grid>/<version>/`.
- **Development reads R2** (decided 2026-12-01, to save local space): `VITE_DATA_URL` in `.env` is the R2 bucket,
  so the dev page needs no emulator, and the local data directories (`mock`, `cmip6-full`) are empty on purpose. The
  emulator, the mock and the pipeline stay for building or testing a new bucket (regenerate into the data directory,
  serve it, then upload under a new prefix, `DEV_PLAN.md` §6 Bucket); with both empty it serves nothing
  (`catalog.json` 404).
- **Data directory:** prep writes into `$DATA_DIR` (set in `.env`, gitignored; default `./data`), the mock. The
  emulator serves the real CMIP6 bucket `$CMIP6_DIR` instead when that is set and holds a `catalog.json`, else
  `$DATA_DIR` (`tools/bucket/choose-bucket.sh`; `docker compose logs data` says which). Each data directory is one
  bucket root. Here they live outside the repo, because home is snapshotted:
  `/home/oxygen/Downloads/hydroviewer_data/mock` (the mock, `DATA_DIR`; empty), `.../cmip6-full` (where the pipeline
  built the real bucket, 52.5 GB, `CMIP6_DIR` in `.env`; empty since it is on R2), `.../cmip6` (the
  GFDL-CM4 slice below; no `catalog.json`, so the app cannot open it yet) and `.../colormaps` (ColorMoves test
  files). To switch, edit `.env` (comment out `CMIP6_DIR` for the mock) or prefix a command with `CMIP6_DIR=`, then
  `docker compose up -d data`.
- **Mock:** `docker compose --profile prep run --rm mock [--models 8] [--map-members 3] [--workers 4]`
  (`prep/make_mock.py`, about 13 minutes and 59 GB for the defaults) writes a mock multi-model ensemble into
  `$DATA_DIR`, replacing a previous mock (it refuses to overwrite a catalog without `"mock": true`). Real model and
  member names (`prep/mock_ensembles.json`: 50 models, 1288 member runs with monthly pr in historical and an SSP in
  the cmip6-pds index, largest ensembles first), four SSPs, analytic values: each model its own bias and climate
  sensitivity, each scenario its forcing after 2015, each member its own year-to-year variability. The `mock`
  service mounts `prep/`, so edits need no image rebuild (only `docker compose --profile prep build mock` once).
  Layout (`docs/llm/DATA_TREE_PLAN.md` §7), under the CMIP6 key path: per model and scenario, map stores for the
  first `--map-members` members (`.../<member>/annual.zarr`: per metric (`pr`, `prcptot`, `sdii`, `rx1day`, `rx5day`, `r95p`, `r99p`, `r10mm`, `r20mm`, `cdd`, `cwd`; ETCCDI
  values derived from the mean with plausible shapes, see `fields()`) an array (year,
  lat, lon), one year per chunk, with `display_range`, and `<metric>_global_mean` over `year`) and an ensemble store
  (`.../ensemble/annual.zarr`: mean of all members plus `<metric>_agreement` and `<metric>_spread` with
  `display_range` and `stipple_threshold`); per scenario a multi-model store
  (`CMIP6/ScenarioMIP/multimodel/<ssp>/annual.zarr`, the same across model means); `members.zarr` with every
  member's and ensemble mean's global mean (rows in catalog order, for plumes); coordinates `year` (int32 calendar
  years), `lat`, `lon`. `catalog.json`: `dataset` (`label`), `scenarios`, `metrics` (`id`, `group`, statistic ids), `multimodel` per
  scenario, and `runs` (scenario, model, institution, `members`, `maps`, store paths, first `series` row); names,
  units and ranges come from the arrays' CF attributes.
- **Pipeline** (`prep/pipeline/`, its README, `docs/llm/PREP_PIPELINE_PLAN.md`; branch `prep-pipeline`): the real
  data, one-time and reproducible. `runs.json` (committed, from `run.py select`) fixes the source stores: 10 models,
  up to 10 members per model and scenario whose historical covers 1950–2014 and scenario 2015–2100 without gaps
  (latest covering version; EC-Earth3 historical r11/r15 are stamped a day early and shifted, `shift_days`).
  `docker compose --profile prep run --rm pipeline all [--models M --max-members N]` (image `pipeline`, mounts
  `prep/`, `$DATA_DIR` and `$WORK_DIR`, the latter in `.env`): `members` streams each run's daily `pr` (own
  retrying downloader, `source.py`, into a scratch copy that xarray opens), computes the 11 metrics per calendar
  year on the native grid (`indices.py`, R95p/R99p from the member's 1961–1990 wet-day percentiles) and regrids
  them conservatively to 1° (`regrid.py`, separable, rectilinear grids only), one Dask task per historical or
  scenario run; `publish` writes the bucket with `prep/bucket.py` (the layout, statistics and writer, shared with
  `make_mock.py`), bit-rounded to 7 bits; `verify` checks it and writes `SHA256SUMS`. The deployment machine runs
  Apptainer only: a SIF built from the exported image (README; tested here with the `ghcr.io/apptainer/apptainer`
  image, `--unsquash` since this VM has no FUSE). Full run here: 1.53 TB read, 5.7 core-hours, network-bound,
  6 h with 6 workers x 48 connections (README). Tests:
  `docker compose --profile prep run --rm --entrypoint python pipeline -m unittest discover -s pipeline/tests`.
- **Prep** (`prep/`, Python in Docker, opt-in profile) converts a slice into our bucket format under
  the same key path, as `.../<version>/map.zarr` plus `aggregates.zarr` in `$DATA_DIR`:
  `docker compose --profile prep build prep`, then
  `docker compose --profile prep run --rm prep CMIP6/CMIP/NOAA-GFDL/GFDL-CM4/historical/r1i1p1f1/Amon/pr/gr1/v20180701 --months 1980`
  (the whole 1850–2014 historical run; about 25 s, 351 MB output). Rebuild the prep image after editing
  `prep/*.py` (the script is copied in). `aggregates.zarr` holds statistics over whole years, all with `units`,
  `long_name` and `period`: maps `pr_trend` and `pr_wettest_month` with `display_range`; series `pr_global_mean`
  and `pr_wettest_month_global` over `year` (cos(lat)-weighted), `pr_trend_zonal` over `lat`,
  `pr_wettest_month_hist` over `bin`; and a contour boxplot of the June–August rain band (`contour_boxplot()`,
  `pr_jja_*`). `map.zarr` also holds `uncertainty`, synthetic noise from `dummy_uncertainty()` that only the removed
  relief globe used. Nothing in the current app reads these stores.
- **Bucket emulator:** the `data` service is nginx serving the chosen bucket (above) with S3-style headers (any-origin
  CORS incl. preflight, byte ranges, ETag, `Content-Range` exposed, no compression, 404 for missing
  keys, `Cache-Control: no-cache` so a data switch is never hidden by a browser's cached catalog). Config:
  `tools/bucket/default.conf`. Use its access log to see which keys a page reads, i.e. what
  must be uploaded to R2.
- **App side:** `src/data/config.ts` picks the bucket URL (`?data=URL` > `VITE_DATA_URL` >
  `http://localhost:9000`); `src/data/catalog.ts` reads `catalog.json` and `openNode(catalog, { scenario, model?,
  member? })` builds a node's `Dataset` from its store's consolidated metadata (explicit `zarr.open.v3`; each store
  opened once); a field is one chunk read per year, keeping the latest per array. `src/data/cmip6.ts` holds the data model and the older, unused loaders for the GFDL-CM4 slice:
  `loadMonth(i)`, `loadField(source)` (the month or an aggregate map), `loadSeries(source)` (a 1D series with its
  coordinate from `dimension_names`), all memoized.
- **Coastlines** are a committed app asset, not bucket data. Regenerate `src/assets/coastlines.json`
  (Natural Earth 110m, pinned to tag v5.1.2, densified to 1° steps) with
  `docker compose --profile prep run --rm --entrypoint python -v "$PWD/src/assets:/assets" prep make_coastlines.py /assets/coastlines.json`.
- The browser tool's page (`http://web:5173/`) reads R2 like any dev page (it allows any origin); a local bucket is
  reached with `?data=http://data:9000`. Either is cross-origin, so CORS is genuinely exercised.

## Browser tool

`tools/browser/` is headless Chromium + Playwright in Docker, for looking at the dev page and
checking it. It is a Compose service in the opt-in `tools` profile, so it reaches the dev server by
service name (`http://web:5173/`).

```bash
docker compose --profile tools build browser          # once, and after editing Dockerfile/package.json
docker compose --profile tools run --rm browser URL [--shot name.png] [--clip SELECTOR] \
    [--wait 'window.ready'] [--eval 'JS expression']... [--settle MS] [--size WxH] [--logs]
```

- Prints one JSON line: `status`, `errors`, `warnings`, `failed_requests`, `evals`, `shot`. Exit status
  is 0 only if the page loaded and has no console errors or failed requests, so it can gate a check.
- Screenshots land in `./.shots/` (gitignored); view them with the Read tool. WebGL canvases are
  captured (software GL, WebGL2 with float textures works).
- `--eval` takes an expression (wrap statements in an IIFE), runs in order, and returns each result.
- For pointer drags, downloads, dark mode (`page.emulateMedia`) or multi-step flows, write a script in
  `tools/browser/src/` importing `open()` from `lib.mjs` (example in its header) and run it with
  `--entrypoint node`. Delete one-off scripts afterwards.
- Smoke test: `docker compose --profile tools run --rm --entrypoint node browser --test test/smoke.mjs`.
  Run it only after changing `tools/browser/src/`.
- Behind the sandbox proxy, a domain the firewall blocks shows up as `ERR_NAME_NOT_RESOLVED`.
  Dotless host names (compose services like `web`, `data`) bypass the proxy.
- If you change the Playwright version, change `package.json` and the image tag in the Dockerfile
  together, then rebuild.
- A proxy CA for image builds, if needed, goes in `tools/browser/certs/*.crt` (gitignored).

## Rules that must hold

1. **Everything must work on GitHub Pages.** Static output only. No server code, no custom response
   headers (so no `SharedArrayBuffer`/COOP/COEP), no client-side router or SPA fallback, no large
   data files in the repo. Vite `base` must match the Pages path (the workflow passes `--base=/<repo>/`).
2. **Minimize client compute.** Do reductions, regridding, aggregation and rechunking in data prep,
   not in the browser. Do colormapping and similar per-pixel work in shaders.
3. **Renderers are framework-agnostic.** Viewports are plain TypeScript modules implementing
   `mount(el, state)` → `{ update(state), destroy() }` (`src/viewports/types.ts`). They must not import
   Svelte; `ViewportHost.svelte` hosts them.
4. **Keep typed arrays out of deep reactive state** (`$state.raw` or non-reactive storage).
5. **Low complexity.** One tool per job. Do not add a state library, router, component library or
   extra chart library without a concrete need documented in the plan.
6. **Do not build features unprompted.**

## Data contract summary

- Target: regular 1° lat/lon, cell-centered (360 × 180). Fixed for all datasets: longitude
  -180..180 (west to east), latitude south to north. Regridding is not implemented yet; the first
  slice keeps the native GFDL-CM4 grid (180 × 288).
- Per variable: a map layout (chunks `(12, nlat, nlon)`, written), a series layout
  (`(all time, ~12, ~12)`, not written yet) and small precomputed aggregates (`aggregates.zarr`, written).
- Time is stored as integers counted from the first month (`units: "months since 1850-01-01"`), so
  the client needs no calendar code. Precipitation is stored in mm/day.
- float32, no NaN in data read by shaders (use a fill value or mask), CF attributes on all arrays,
  and a root `catalog.json`.
- Bucket needs public read and CORS with `Range`. Do not depend on `Content-Encoding` for chunks.
- Bandwidth to the viewer is the primary constraint: per-visualization download estimates (annual, monthly,
  daily) and proposals are in `docs/llm/BANDWIDTH.md`.
- Ensemble statistics (agreement, spread, ...) for stippling and columns: one float32 grid per time step on the
  field's grid and time axis, no NaN, `units`, `long_name`, `display_range`, `stipple_threshold`, `actual_range`
  (plan step 7).

## Working agreements

1. **Never commit automatically.** Always pause for review. Commit only when explicitly told to.
2. **Evaluate complexity and confidence as you go.** When you hit an area of real complexity or
   ambiguity, stop and ask for feedback before proceeding.
3. **Favor the minimal solution.** Prefer an existing function or a small tweak over new code, and
   the standard library over a new dependency. Don't build for edge cases that haven't appeared yet.
   If a test surfaces an edge case, fix it with the smallest change that addresses the root cause,
   without modifying the test.
4. **Keep testing narrow.** Don't run the full test suite unless the change warrants it. Keep tests
   deliberate, and document in a short comment what it means if a given test fails; this also checks
   that the test itself is well written. Kept tests live in `tests/` (Node's runner, no test dependency,
   outside the type check); check each new one by breaking the code on purpose once.

## Conventions

- TypeScript strict mode. Match surrounding code style, naming and comment density; keep comments
  sparse and explain why, not what.
- Pin exact dependency versions (no `latest`); prefer versions at least two weeks old.
- Python (data prep only) lives in `prep/`, with its own Dockerfile and dependency file.
- Docs written for LLM/agent context go in `docs/llm/`.

## Environment notes

- The parent `/home/oxygen/Documents/CLAUDE.md` describes the sandbox (persistent env file, network
  firewall, git auth, port publishing). It applies here. In particular, dev servers must bind to
  `0.0.0.0` and be published with `sbx ports` to be reachable from the host.
- Data goes in `/home/oxygen/Downloads/hydroviewer_data/` (read-write, outside the snapshotted home), never in
  the repo; the bucket directories are kept empty while development reads R2. `/home/oxygen/Documents/Lantern/` (read-only) is an earlier ensemble viewer with visualizations to
  bring over (catalogue picker, plume, uncertainty fractions).
- Use `bash -l -c "..."` if a tool is not found on PATH.
- **Docker's disk is small (about 9.8 GB).** The Playwright image alone is 3.6 GB and build cache piles up.
  If a build fails with "no space left on device", run `docker builder prune -af` (safe, only slows the
  next build), and if needed remove the rebuildable `hydroviewer-browser` image.
- `apt` to Debian mirrors is blocked by the firewall, so images must not `apt-get install`.

## Verified facts

- zarrita 0.7.5 reads our Zarr v3 + gzip store including v3 consolidated metadata; the app loaded it
  cross-origin from the emulator.
- 2026-11-03: a temporary Cloudflare R2 bucket (public `r2.dev` URL, CORS for the Pages origin and
  `http://localhost:5173`, `Range` allowed, `Content-Range`/`Content-Length`/`ETag` exposed) behaves like the
  emulator (200 with CORS, 206 ranges, 204 preflight, 404 for missing keys) and the app loads from it with
  `?data=`. Its CORS does not allow `http://web:5173`, so the browser tool needs a localhost forwarder for it.
- 2026-12-01: the real bucket on R2 (`https://hydroviewer.bandicoots.net/v1`, `catalog.json` dated 2026-11-20, not
  the mock, 40 runs) serves every object with `Cache-Control: public, max-age=31536000, immutable`, `catalog.json`
  included, and allows any origin (`Access-Control-Allow-Origin: *`); a rebuilt bucket goes under a new prefix (with `DATA_URL` changed), never over `/v1` (decided
  2026-12-01, `DEV_PLAN.md` §6 Bucket). The deployed page's bundle reads this URL.
