# hydroviewer — Development Plan

This document records the stack decisions, the constraints behind them, the data contract, and the
order of work. CLAUDE.md summarizes the current state and the commands.

## 1. Goal

A static web app for 2D and 3D visualization of climate data (CMIP6, MERRA, ERA5, and some
observational datasets; precipitation is the initial focus), for students and researchers. Everything is
rendered in the browser with JavaScript: three.js for maps and globes, Observable Plot for charts.

## 2. Hard constraints

| Constraint | Consequence |
|---|---|
| Hosted on GitHub Pages | Static files only. No server-side code, no custom response headers (so no COOP/COEP, no `SharedArrayBuffer`), no SPA fallback routing, ~1 GB site limit. |
| No compute or rendering server | Data is prepared offline and fetched from a bucket. Client-side compute is minimized; heavy lifting is done in prep or on the GPU. |
| Docker for dev | Reproducible, portable dev server with auto-reload. |
| Low complexity | One tool per job. Avoid frameworks, routers and state libraries until they are needed. |

## 3. Stack decisions

| Layer | Choice | Status | Notes |
|---|---|---|---|
| Hosting | GitHub Pages via GitHub Actions (`upload-pages-artifact` + `deploy-pages`) | Decided | Vite `base` set to the repo path. No client-side router. |
| Build / dev server | Vite + TypeScript | Decided | HMR for dev, static `dist/` for Pages. |
| Dev environment | Docker Compose, `node:22-alpine`, source bind-mounted | Decided | Vite runs with `--host 0.0.0.0`; `server.watch.usePolling` is needed on Docker Desktop (Mac/Windows). Port 5173. |
| Maps and globes | three.js | Decided | Fields uploaded as float textures, colormapped in a fragment shader (GPU, not CPU). |
| Charts | Observable Plot (+ d3 utilities), lazy-loaded | Decided | Add uPlot only if a specific time-series view proves too slow. |
| UI layer | Svelte 5 (plain Svelte, not SvelteKit) | Decided | Alternative considered: Lit. See section 5. |
| Data format | Zarr v3, core codecs only (`bytes` + `gzip`) | Decided, verified | zarr-python writes it; v3 consolidated metadata works. |
| Browser Zarr reader | zarrita.js 0.7.5 | Decided, verified | Reads v2/v3 over HTTP. Its WASM codecs (blosc, lz4, zstd) are lazy chunks our gzip data never loads. |
| Page screenshot | html-to-image 1.11.13 | Decided 2026-11-19 | The camera button's picture (globes with labels, legend, timeline; not the tree, metric pane or tools). No browser API screenshots a page, and drawing the legend and the timeline's SVG again by hand (~200 lines, kept in step with every UI change) was the alternative. It renders the DOM through the browser (SVG foreignObject), so the picture matches the screen; ~8 kB gzipped, loaded only on the first click. It cannot copy styled pseudo-elements such as range-slider thumbs, so those are left out of the picture. |
| MP4 muxing | mp4-muxer 5.2.2 | Decided 2026-12-04 | The camera's rotation MP4 (phase 18). The browser encodes H.264 itself (WebCodecs `VideoEncoder`) but has no MP4 writer; mp4-muxer (MIT, 9 kB gzipped, loaded on click) writes one video track with the index at the front. Deprecated by its author for Mediabunny (MPL-2.0, 54 kB gzipped); MP4 boxes do not change and we use one constant-rate track, so it is enough. Our own muxer (~150-200 lines) would be hard to check against QuickTime and PowerPoint here. Scope and measurements: `docs/llm/MP4_EXPORT_PLAN.md`. |
| QR codes | lean-qr 2.7.4 | Decided 2026-12-04 | The view link as a QR code, for a phone in front of a kiosk (phase 22). Browsers have no QR encoder; lean-qr (MIT, no dependencies, about 7 kB, loaded on click) with its SVG path helper. The full build, not `lean-qr/nano`: nano marks every code UTF-8 with an ECI header (OpenCV's reader warns on it), the full build encodes a link as plain bytes. Our own encoder (Reed–Solomon, masks, version tables, 400–600 lines) would gain nothing. |
| GIF encoding | gifenc 1.0.3 | Decided 2026-11-30 | The camera's rotation GIF (phase 11). Browsers have no GIF encoder; gifenc (MIT, 9 KB, no dependencies, no network) quantizes to one palette and LZW-encodes frame by frame, loaded only on click. Writing our own (median cut plus LZW, about 250 lines) would gain nothing. Measured: under a second to encode 120 frames of 800 px. |
| Bucket | Cloudflare R2, public, CORS | Planned, verified with a temporary bucket | Behaves like the emulator. |
| trame / ParaView | **Removed** (2026-11-17) | Decided | Previously an optional iframe viewport backed by a Python VTK server, then a dev tool. Dropped to keep one renderer: no mirrored scenes, no server, no Python outside prep. Custom colormaps also need it gone (an iframe only takes initial state through its URL). Last version with it: merge `6506c10`, tag `grid-trame-archive`. |

## 4. Architecture

```
GitHub Pages (static)                    Bucket (R2; nginx emulator in dev)
┌──────────────────────────────┐         ┌────────────────────────────┐
│ Svelte shell (App.svelte)    │ zarrita │ catalog.json               │
│  ├─ shared state module      │────────▶│ <key path>/map.zarr        │
│  ├─ three.js viewports       │         │            aggregates.zarr │
│  └─ Plot viewports           │         │ mock/annual.zarr           │
└──────────────────────────────┘         └─────────────▲──────────────┘
                                                       │ prep/ (Python, offline)
```

### Viewport module contract

Renderers are plain TypeScript modules with no UI-framework imports. The UI framework only hosts them
(`ViewportHost.svelte`).

```ts
interface Viewport {
  mount(el: HTMLElement, state: SharedState): ViewportHandle;
}
interface ViewportHandle {
  update(state: SharedState): void;
  destroy(): void;
}
```

- A viewport that changes shared state (e.g. the timeline's needle) takes a callback in its factory.
- Shared state (now: colormap and year; later: dataset, variable, color range) lives in a small module.
  Typed arrays stay out of deep reactive state (`$state.raw` or outside reactivity).
- Saved views (phase 10): the shared state as a versioned plain object (`src/state/snapshot.ts`), saved as a JSON
  file or a shareable link (`src/state/link.ts`).

## 5. UI layer: Svelte vs Lit

Svelte 5 was chosen. Lit was set aside for weaker HMR (`customElements.define` cannot re-run), no built-in
shared state, Shadow DOM friction with global CSS and theming, and more boilerplate. Lit's advantage
(pluggable viewports) is covered by the module contract in section 4. Plain CSS, no component library.
Svelte caveat: typed arrays must not go into deep `$state`.

## 6. Data contract

Data is prepared offline (xarray, dask, regridding tools) and written to a public bucket.

### Grid

- Regular lat/lon, **1°**, cell-centered: 360 × 180.
- Longitude **-180..180**, west to east; latitude south to north. Fixed for every dataset; prep wraps and asserts.
- Regridding happens in prep, never in the client. **Not implemented yet:** the first slice (GFDL-CM4, 180 × 288) keeps its native grid, and the stored lat/lon arrays describe it.
- Time is stored as integers counted from the first month (`units: "months since 1850-01-01"`), so the client needs no calendar code (the source uses a `noleap` calendar with hours since 1850). Annual stores (the mock) use a `year` coordinate of int32 calendar years instead.
- Precipitation is stored in mm/day (source: kg m-2 s-1).

### Source data and key layout

The public `cmip6-pds` bucket is a **source**, not something the app can read directly. (Measured 2026-11-19, `docs/llm/DATA_VOLUME.md`: daily `pr`, which the ETCCDI indices need, for 41 models and 910 scenario runs is 7.4 TB, ~5.7 TB for 1950–2100; the viewer's stores come to ~100–440 GB depending on layout, half that bit-rounded. Decided: 10 models in all four scenarios with at most 10 members each (§4b there: CanESM5, MPI-ESM1-2-LR, EC-Earth3, UKESM1-0-LL, MIROC6, IPSL-CM6A-LR, EC-Earth3-Veg, ACCESS-CM2, CESM2, KACE-1-0-G), KACE-1-0-G in place of MRI-ESM2-0, complete runs only (the mirror has runs that start late or stop early), resolved in `prep/pipeline/runs.json`: 84 members, 261 scenario runs, ~1.5 TB to read, ~58 GB of bit-rounded stores. Built by `prep/pipeline/` (`docs/llm/PREP_PIPELINE_PLAN.md`); full run 2026-11-20: 1.53 TB read, 52.5 GB written, 6 h on 24 cores and 1 Gbit; uploaded to R2 (`https://hydroviewer.bandicoots.net/v1`, catalog dated 2026-11-20) and read by the app in dev and on Pages.) Its stores are Zarr v2 with blosc/lz4 and chunks of `(600, nlat, nlon)`: for GFDL-CM4 `pr`, about 102 MB compressed per chunk, so one month would cost a 100 MB download. It also has a `1e20` fill value, a `noleap` calendar and CORS that exposes only `ETag`.

Our bucket mirrors its key path: `CMIP6/<activity>/<institution>/<model>/<experiment>/<member>/<table>/<variable>/<grid>/<version>/`, with our stores inside the version directory (`map.zarr`, `aggregates.zarr`, later `series.zarr`) and other datasets (ERA5, MERRA, observations) under their own top-level prefix. A root `catalog.json` is how the app discovers stores (written so far only by the mock, see below).

### Dev bucket emulator

Each data directory is one bucket root. `$DATA_DIR` (in `.env`, default `./data`) is the one prep writes into and, by default, the emulator serves (the mock); `$CMIP6_DIR`, when set and holding a `catalog.json`, is served instead (decided 2026-11-20, `tools/bucket/choose-bucket.sh`); data lives outside the repo (decided 2026-11-17: in the sandbox, `/home/oxygen/Downloads/hydroviewer_data/{mock,cmip6}`, because home is snapshotted), and switching is `docker compose up -d data` after changing it. Since 2026-12-01 development reads the R2 bucket
(`VITE_DATA_URL`) and the local bucket directories are kept empty to save space; the emulator serves a bucket only
while one is being built or tested. The `data` compose service is nginx serving that bucket with S3-style read behaviour (config in `tools/bucket/default.conf`): `Access-Control-Allow-Origin: *`, preflight, `Range`, ETag, `Content-Range` exposed, no compression, 404 for missing keys, `Cache-Control: no-cache` (2026-11-20: without it a browser kept the mock's catalog and stores for hours after a switch to the real data, by its heuristic from `Last-Modified`). Its access log shows which keys a page reads, i.e. what must be uploaded. Measured 2026-11-16 with the removed grid shell: 19 keys, 3.4 MB of the 352 MB store (all of `aggregates.zarr` plus one `map.zarr` chunk); a time control will need every `map.zarr` chunk.

### Sizes (float32, 1°)

| Slice | Raw size |
|---|---|
| One 2D field | ~259 KB |
| 12 months | ~3.1 MB |
| 1850–2100 yearly | ~65 MB |
| 1850–2100 monthly | ~780 MB |
| 3D variable, 30 levels, one month | ~7.8 MB |

No multiscale pyramids at 1°. Revisit if 0.25° data (e.g. native ERA5, ~4 MB per field) is added.

### Layout per variable

- **Map layout:** chunks `(12, 180, 360)` (one year of months per chunk).
- **Series layout:** chunks `(all time, ~12, ~12)` (~1.7 MB each), so a point time series costs a few requests instead of thousands. Not written yet.
- **Aggregates:** precomputed maps and series (global mean, zonal mean, trend, extremes, contour boxplot) as small separate arrays, so the client never reduces a large array.
- Duplicating data across layouts is preferred over client-side rechunking.

### Encoding

- Zarr v3, `bytes` + `gzip` (browsers decode gzip natively; no WASM dependency). No sharding.
- float32 on disk. If size becomes a problem, quantize to uint16 with scale/offset before considering other codecs.
- No NaN in data the shader reads. Use an explicit fill value or a separate mask.
- CF attributes (`units`, `long_name`) on every array so the UI labels itself.
- v3 consolidated metadata (verified with zarrita).
- A static `catalog.json` at the bucket root lists the scenario › model › member tree, the metrics and every store, so the app discovers content instead of hard-coding it (format: `docs/llm/DATA_TREE_PLAN.md` §7); names, units and ranges come from the arrays' CF attributes.

### Bandwidth

The viewer's connection is the primary constraint (no server reduces data; R2 egress is free). Estimates per
visualization at annual, monthly and daily frequency, measured on the mock and the GFDL-CM4 slice, are in
`docs/llm/BANDWIDTH.md` (2026-11-18): every click today is under ~1.2 MB and a session ~30–50 MB; what grows with
frequency is reading a whole time axis (century scrubs, plumes, region series), which needs layouts chunked along
it. Proposals there, not yet decided: one month per chunk for monthly maps, bit-rounding to ~0.4%, a summed-area
table for region series from monthly upward, daily data reduced to indices except for day steps, bounded playback
and point or region series.

### Mock dataset

Decided 2026-11-17: the mock is data in the bucket, not formulas in the browser, so the app reads mock and real data through one path and switching data directories switches between them. `prep/make_mock.py` (`docker compose --profile prep run --rm mock`) writes a multi-model, multi-scenario ensemble (real model and member names, analytic values, statistics computed from the members) in the data tree's layout: one store per node (member, model ensemble, multi-model mean), a series store for plumes and a tree-shaped `catalog.json` (`docs/llm/DATA_TREE_PLAN.md` §7–8; about 13 minutes and 59 GB for the defaults). Real data should be written in the same layout (`src/data/catalog.ts` reads it).

### Bucket

Public read, CORS allowing the Pages origin with `Range` allowed and `Content-Range`/`Content-Length` exposed, ideally behind a CDN. Do not rely on `Content-Encoding` compression for chunks (it conflicts with range requests); compress in the codec.

**Versioned by prefix** (decided 2026-12-01). Every object, `catalog.json` included, is served with
`Cache-Control: public, max-age=31536000, immutable`, so browsers never re-check it. A rebuilt bucket goes under a
new prefix (`/v1` → `/v2`, with the repository variable `DATA_URL` changed to match), never over an existing one,
which would mix cached old chunks with new ones. The old prefix can be deleted once the new one is deployed. View
links name no bucket, so they keep working across versions (`restore()` falls back on names a rebuild dropped).

## 7. Repository layout

```
hydroviewer/
├── CLAUDE.md, README.md, docs/llm/DEV_PLAN.md
├── docker-compose.yml          # web, data (emulator); profiles: tools (browser), prep
├── Dockerfile                  # node:22-alpine dev image
├── package.json, vite.config.ts, tsconfig.json, index.html
├── src/
│   ├── App.svelte, main.ts, app.css
│   ├── state/                  # shared state module
│   ├── viewports/              # framework-agnostic renderers (globe, timeline) and helpers
│   ├── data/                   # bucket access (zarrita: catalog.ts), data model, colormap parsing
│   ├── ui/                     # Svelte components (viewport host, settings menu)
│   └── assets/                 # coastlines, colormaps
├── prep/                       # Python data prep (xarray), own Dockerfile; make_mock.py writes the mock
├── tools/browser/              # Playwright + Chromium in Docker, for checking the dev page
├── tools/bucket/               # nginx config of the bucket emulator
└── .github/workflows/pages.yml
```

## 8. Phases

Done:

1. **Data path.** GFDL-CM4 historical `pr` (1850–2014) prepped to Zarr v3 + gzip, served by the emulator, read by zarrita, drawn with three.js; coastlines as a committed asset; R2 verified with a temporary bucket.
2. **Dev kit.** Docker Compose + Vite + Svelte + TypeScript with HMR; a Pages workflow that deploys `main` to `https://persadaeroclimatelab.github.io/hydroviewer/` (last run 2026-11-30, succeeded), reading the R2 bucket.
3. **Viewport contract and shared state.**
4. **Analyses on a grid shell** (removed 2026-11-17, kept in history at merge `6506c10`, tag `grid-trame-archive`): a sidebar with layouts and analyses (Total Precip., Trend, Extremes, Engines), three.js maps and globes, trame panels, Plot charts, URL-hash sync, and a contour boxplot of the June–August rain band (Whitaker, Mirzargar and Kirby 2013) drawn in shaders. Prep still writes all of their aggregates.

Done since, all merged into `main` (open points noted per phase):

5. **Front-end overhaul** (branch `frontend-overhaul`, merged 2026-11-17). Layouts brainstormed: full-screen map with floating panels, map with axis-sharing charts, metric gallery plus detail, side-by-side compare, guided story, student workbench, timeline-first. Chosen first: **full-screen globe with floating panels**, on mock data so the work goes into the globe (formulas in `src/data/mock.ts` until 2026-11-17, now a store written by `prep/make_mock.py` and read from the bucket).
   - `stageGlobe.ts` (split into `globe.ts` and `globeStage.ts` on 2026-11-19 for multiple globes): longitude/latitude per pixel from the sphere position (exact colors on a coarse 96 × 48 mesh, no pole pinching), one field texture refilled in place on a year change, grab-to-rotate (`grab.ts` solves yaw then pitch so the grabbed point stays under the pointer and north stays up; a flick coasts to a stop; OrbitControls only zooms; near the edge `softLimit()` eases the target by its on-screen distance from the centre, exact up to 30% of the radius and levelling off before 60%, so the per-pixel turn falls to about a sixth at the edge and to zero past it, measured in the browser as a smooth fall instead of the previous near-tripling), drawing only while something moves (0 frames when idle), a faint rim halo. Since 2026-11-17 it spins on its own by default (a turn in 90 s, eastward; off under reduced motion), toggled by a Spin switch left of the colormap; it then draws every frame, and 0 frames when idle with spin off.
   - `timeline.ts` (1950–2100): the global mean as a Plot line (redrawn only on resize) with a needle for the shared year, dragged or clicked, a keyboard slider, ◀ ▶ buttons stepping one year.
   - Metric pane (2026-11-17, `MetricPane.svelte`): left, collapsible; the dataset and its metrics grouped by variable, for the same model/dataset selection. Data model: `Dataset` → `Metric` (field per year, global-mean series, statistics) in `src/data/cmip6.ts`; mock has four metrics (precipitation, wettest day, longest dry spell, temperature) with generic agreement/spread scaled per metric; since 2026-11-17 mean precipitation and ten ETCCDI precipitation indices (PRCPTOT, SDII, Rx1day, Rx5day, R95p, R99p, R10mm, R20mm, CDD, CWD: those stored at yearly or monthly frequency; temperature and daily data dropped, the project studies precipitation). The globe centres in the area right of the open pane by shifting the projection (`setViewOffset`), eased; on phones the pane overlays the page instead.
   - Draggable legend (2026-11-17): `draggable` action (`src/ui/draggable.ts`), legend only, free placement clamped to the page, offset in localStorage, reset by double-click or the gear menu. Measured: 0 globe frames while dragging (the move is a CSS `translate`). Reusable for other panels if wanted.
   - Settings gear (`SettingsMenu.svelte`): downloads the current field as an equirectangular PNG, one pixel per grid cell, colored with the globe's colormap and range, no coastlines (`exportPng.ts`).

6. **Custom colormaps from SciVisColor ColorMoves** (done 2026-11-17). ColorMoves exports `{ colormaps: [{ name, space, points: [{ x, o, r, g, b }], sections, ... }] }` (ParaView's colormap model): points at arbitrary `x` in 0..1, colors 0..1, interpolation space (`"Lab"` in both samples), opacity sometimes a string, hard steps as two points 1e-5 apart (the "Interlinked" sample: a brown ramp with five solid bands), `sections` as editor metadata only. Plan:
   1. One `Colormap` model (`id`, `name`, `space`, positioned points) and one baked lookup table (`bakeLut`, 1024 entries, Lab or RGB blending) that the globe shader, the color bar (a canvas, since CSS gradients cannot show Lab blending or hard steps exactly) and the PNG export all sample. Built-in viridis and magma move to the same file format, replacing `src/assets/colormaps.json`.
   2. A ColorMoves parser (`src/data/colormoves.ts`): all maps in a file, numeric coercion, sort and clamp `x`, at least two points, readable errors; unknown `space` falls back to RGB with a warning. Built-ins are the ColorMoves files in `src/assets/colormaps/` (until 2026-11-30 only viridis and magma, custom maps arriving by upload; see the next paragraph).
   3. Import from the settings menu (file picker, drag and drop), stored in localStorage, removable; the first imported map is selected and a notice reports names, warnings or the error.
   4. Previews in the colormap pickers (2026-11-19): a custom listbox instead of the native select, which cannot show images in Firefox or Safari (Chrome's `appearance: base-select` can, so it would be a Chrome-only enhancement); swatches from the same lookup table as the globe, so Lab blending and hard steps show as they will. Checked with the team's two samples imported, a re-import under the same name, removal of the map in use, keyboard use and the phone top bar.
   Checked (the team's "Divergent 1" and "Interlinked" samples, now in `hydroviewer_data/colormaps/` (`colormap1.json`, `colormap.json`), uploaded through the menu populate the drop-down and draw on the globe): Lab round trips, L*=50 grey = sRGB 119, viridis unchanged from the old evenly spaced RGB blending (within 1/255), the Interlinked step at x = 0.08 within one table entry, Divergent 1's white midpoint, bad files rejected with messages; in the browser, import by menu and drop, persistence over a reload, removal, a bad file, the PNG.
   Francesca Samsel's maps built in (2026-11-30, branch `custom-colormaps`): 47 maps from her folder of ParaView XML,
   plain-text and ColorMoves files (`hydroviewer_data/colormaps/Colormaps/`), converted once by a throwaway script (not
   kept) to one ColorMoves JSON per map at `src/assets/colormaps/<group>/<file name>.json`, so the app needs no new
   parser. Her folders are the groups (cool, warm, neutral, structured, hue-cycling, discrete), shown as headings in
   the picker after viridis and magma; names are her file names (her internal names repeat, e.g. three "gray5").
   Plain-text files are `x r g b` read as one stream of numbers (one has broken lines and a stray comma), 0..1 or
   0..255, blended in Lab like her XML. The data files are taken as correct where her PNG previews show the map
   reversed (Bl2_6_17, YellowGreenLimes3, 5Dis_Autumn, yelMellow, y1, yel15, yellowSun). Left out for now, waiting
   for XML or JSON exports from her: `YGB_Ynot.txt`, `YGB_LL21points.txt` and `8_5g2Uniform.txt` (hue, chroma,
   lightness columns in a convention that does not reproduce their PNGs) and `17f.xml` (unlike its PNG);
   `8_30T101.txt` is a copy of `8_30T1.xml`. Credited in About. `tests/colormaps.test.ts` checks every built-in file.
   Four more (2026-12-04, branch `new-colormaps`, ParaView XML from the user, converted the same way and not kept):
   `structured/3w_GreBroBlu`, `3wggb`, `BlGr410`, `BlGr510`, in `structured` beside their namesakes (3Wbgy,
   BlGyR661); appended to `COLORMAPS`, so no link version change. `3w_GreBroBlu`'s points ran from x = 0.033 to
   0.967 and were stretched to 0..1 (as ParaView applies a preset over the data range); a fifth file, `BlGyR661.xml`,
   was the built-in point for point and was skipped (internal names again "gray5" and "Customer Colormap").
   Reverse toggle (2026-11-30, branch `reverse-colormap`; many of her maps run light to dark, the opposite of
   viridis): a "Reverse colormap" switch at the top of the gear menu (`shared.reverse`) mirrors the map's colormap
   (`reversed()`: x → 1 − x with the point order reversed, so a hard step's two colors keep their sides) wherever
   the map is drawn: globe, columns while they follow the map, color bar, PNG export, the picker button's swatch.
   A column colormap of their own is not reversed. Not kept across reloads (no other setting is). The top bar's
   "Colormap" word was removed in the same change (the swatch says it).
   Later: export back to ColorMoves JSON, sharing through the URL, labelling bands in the legend.
   Color-range controls built 2026-11-18: a double slider under each color bar in the legend (the map's; the columns' while they have their own colormap) sets min and max within the metric's display range, kept per metric; the PNG uses the map's. Widening past the display range needs an `actual_range` on metrics from prep, as statistics have.
   Color bar on the display range (2026-12-01, branch `colorbar-data-scale`, `ColorScale.svelte`): the slider moved
   the ends while the bar beside it still showed the whole colormap end to end, so the two read as one scale and
   misled. Alternatives weighed: this one; keeping the bar with a funnel drawn from the slider's span to its ends;
   typed numbers instead of a slider; dragging the bar itself (window/level); a histogram of the year's values under
   the bar; arrow ends (matplotlib's `extend`). Chosen: the bar is drawn on the display range with the colormap
   between the picked values and the end colors beyond, the slider's thumbs on the bar. A narrow range squeezes the
   colormap into a short stretch of the bar, which is accepted (it shows what was done). Arrow ends were tried and
   dropped the same day: on this bar they would mark values beyond the display range (the top 1%, past the 99th
   percentile), not the clipping a drag adds, which the bar already shows. The histogram stays a candidate.
7. **Uncertainty, spread and agreement** (2026-11-17: elevation and stippling built on mock data; decided that both exist and the user configures which statistic each reads, or off; which statistic comes first and the reference period for "change" are open). Precipitation stays the color; a second statistic per cell needs its own visual channel. Candidates:
   - **Elevation (relief)**: built, then replaced by columns (2026-11-18); it had a height slider (0–20% of the radius, default 8%) and an integer multiplier (×1–×10, − / + buttons, 2026-11-17) for low-valued statistics such as the multi-model spread; the closest zoom rises with the peaks. Good for a smooth field and for seeing structure while rotating; weak face-on (read mostly from shading and the outline), weak on dark colormap ends, and it displaces the color surface (grabbing and pointer reading become approximate on high relief). Agreement is shown as height above the sphere: flat = 50% (no consensus), top = 100%.
   - **Columns through the stipple dots** (decided and built 2026-11-18, replacing the relief): a radial column through each dot, as wide as the dot (so the dot-size slider sets the diameter), as high as the stippled statistic's value from zero (`value / top of display_range`, clamped, × the height slider and multiplier, which moved over from elevation). Colored with the field at the dot, through the surface's colormap or their own (added 2026-11-18, with a second color bar in the legend while they differ), shaded on its sides; the surface stays an undisplaced sphere, so grabbing is exact again. One instanced draw of every dot centre, the vertex shader collapsing those below the threshold: no extra data, 1.1k–41k instances (6.6k at the default 2.5°) of ~24 triangles. No separate on/off switch: height 0 leaves dots only. The elevation picker and the legend's ⇅ swap are gone.
   - **Stippling** where a statistic is at or above its threshold: built, the IPCC convention, readable face-on. Fragment shader only: dots fixed to the surface (rows 1–6° apart from a dot-size slider, default 2.5°, radius a fifth of the spacing so the stippled area stays the same; fewer per row toward the poles, so even on the sphere and turning with the globe), each whole (threshold and ink decided at the dot's centre). Not in the PNG export yet. Hatching (lines) is the usual alternative for "low agreement".
   - **Value-suppressing color** (desaturate or fade the color where uncertainty is high): one channel, no geometry; needs a 2D lookup (value x uncertainty) and a legend that explains it.
   - **Contours of the second field** (e.g. the 66% and 90% agreement lines), as in the removed contour boxplot shaders.
   - **Toggle or swap**: a picker for what the overlay shows: agreement, inter-model spread (standard deviation), signal-to-noise; off for reading color exactly. Built: the gear menu's pickers, a ⇅ button in the legend that swaps elevation and stippling (2026-11-17: agreement is stepped as elevation with few models, which is accepted; what matters is switching at runtime), and a stipple threshold slider bounded by `actual_range`; with the relief gone (2026-11-18) only the stippling picker remains.
   **Output contract** (the simplest input these need; processing of the real high-resolution multi-model ensembles must produce it): per statistic, one float32 grid per time step on the same 1° grid and time axis as the field it accompanies, no NaN, CF `units` and `long_name`, a `display_range` (columns reach full height at its top), a `stipple_threshold` (cells at or above it are stippled, by default) and an `actual_range` (min and max over all time steps: the limits of the threshold slider, so the browser never scans every year). Stored next to the field, e.g. `pr_agreement` (fraction of models agreeing on the sign of change, 0.5–1), `pr_spread` (inter-model standard deviation of the change), `pr_snr`. In the app this is `Statistic` (`src/data/cmip6.ts`). Mock: `statistics()` in `prep/make_mock.py` (agreement and spread), stored as `<metric>_agreement` and `<metric>_spread`.

8. **Real data** in place of the mock. Done 2026-11-17: the app reads the bucket via zarrita from `catalog.json` (the mock). Done 2026-11-20: the pipeline (`prep/pipeline/`, `docs/llm/PREP_PIPELINE_PLAN.md`) writes the mock's layout (annual metrics, statistics, global means, `catalog.json`) from daily `pr` for 10 models, regridded to 1°; uploaded to R2 and read on Pages. Left: the per-cell series layout (data contract), an `actual_range` on metrics (so the color-range sliders can widen past the display range).
8b. **Data tree** (plan 2026-11-17, `docs/llm/DATA_TREE_PLAN.md`, merged): a top pane showing scenarios, models and ensemble members as a branching diagram (after Lantern's catalogue picker), whose selection picks precomputed member, ensemble and multi-model datasets; multi-model large ensembles (up to ~70 members, ~50 models). Decided D1–D7 (variables stay in the left pane, D7).
8c. **Multiple globes** (plan 2026-11-19, merged, `docs/llm/MULTI_GLOBE_PLAN.md`): globes side by side in a grid that follows how many there are, each on its own node and year, one shared legend; a selected globe takes the timeline's year. Three stages: three fixed globes with selection, a dynamic grid, then globes added from the data tree. Measured: Chromium keeps 16 WebGL contexts per page, so one renderer draws every globe. Decided D1–D8: globes turn and zoom together, nothing selected moves all, at most 6 (3 on phones), the tree edits the focused globe. Stages 1–2 built 2026-11-19 (grid for 1–6 globes, + and ×); stage 3 as decided (option a: the tree edits the focused globe, + copies it, × removes) is in place with them.
9. **Student options** (from the team's notes): color ranges, line widths, background color, image and configuration export.
   Built: importable colormaps and 49 built-ins, color ranges, background color, zoom, image export (PNG, GIF) and
   configuration export (saved views, links). Left from the notes: line and point widths, "paneling images
   together", colormap export (ColorMoves JSON), indicators for the colormap's distribution, a PyCinema-style
   metric menu.
   Background color built 2026-11-30 (branch `background-color`): "Background Color" in the gear menu, below Reset
   legend position, for the stage behind the globes (flat; Default returns to the theme's gradient), kept in saved
   views and links (link field 16). Its picker is our own (`ColorPicker.svelte`: wheel, brightness, hex, applied
   live, opening in place in the menu): the native color input's system dialog has a Select button, custom and
   recent swatches, none of which a page can change. Spelling: "color" throughout code, UI and docs (2026-11-30).
10. **Saved views** (branch `saved-state`, 2026-11-30). The seam is one versioned object, not the file: a file now,
    a link later, both carrying the same `SavedView` (`src/state/snapshot.ts`: `save()`, `restore()`; plain functions,
    tested in `tests/snapshot.test.ts`). Decided 2026-11-30:
    - **Contents:** each globe's pick (scenario, model, member) and year in order, the focus and selection (as
      positions; ids are renumbered), metric, colormap and Reverse, background color (added 2026-11-30), column colors, stippling statistic, dot size,
      column height and multiplier, thresholds, color ranges, Spin, and the view (`lon`, `lat` facing the camera and
      `zoom`, 1 = the starting distance). **Not saved:** panes open or closed, the legend's position (this screen's
      layout), loaded nodes.
    - **Names, never catalog positions or the bucket:** a view outlives a catalog rebuild or a bucket move, and
      `restore()` checks each name against the page's catalog. A pick keeps as much as the catalog has (unknown
      member: its ensemble; unknown model: the multi-model mean; unknown scenario: the tree's first pick); unknown
      metric, statistic or colormap: the default; numbers clamped to the controls' limits; globes past the page's
      `MAX_GLOBES` dropped. Every loss is named in a notice. The catalog's `dataset.label` is kept only for that notice.
    - **Every setting written in full** (`format: "hydroviewer-view"`, `version: 1`): defaults may change between
      versions, so a file never means "whatever the default is". A link encoder can still leave defaults out against
      a frozen table per version.
    - **Colormaps:** built-ins by id (`cool/17b`), imported ones whole (name, space, points), added to the opener's
      imported maps (replacing one of the same name, as an import does).
    - **View:** the stage's orientation and zoom live in the renderer, read and set through `view` and `setview`
      events on its canvas (as the camera button's `capture`), so viewports stay free of Svelte.
    Stage 1, built: gear menu **Save view…** (`hydroviewer-view-<metric>-<year>.json`) and **Open view…**; a view file
    dropped on the page opens too (told from a ColorMoves export by its `format`). Checked in the browser: three
    globes, metric, colormap, Reverse, Spin and a dragged orientation saved, reloaded and reopened identically; a
    dropped, edited file with four different picks and years, a selection, an embedded colormap and an unknown model.
    Stage 2, done 2026-11-30 (branch `view-links`, `docs/llm/VIEW_LINKS.md`): link payloads measured on real saved
    views. Changes only (against frozen version-1 defaults), short keys, rounding below visibility, deflate-raw and
    base64url: 44 characters for the default view, at most ~550 for six globes with everything moved; imported
    colormaps are the only large part (~250 characters for 22 points, ~2,200 for 202). Hex is 1.5 × base64url;
    catalog positions save 20–30% but break on a rebuild (rejected). Chromium carries 2,000,000-character fragments;
    chat, mail, Firefox and Safari untested (test links generated). Decided 2026-11-30: data stays named; indices only for
    what Hydroviewer defines (built-in colormaps by place in an append-only list, booleans, fields by position);
    rounding; imported colormaps never in a link (only their id; without that map the opener gets the default
    colormap, 213b since 2026-12-03, and a notice). The versioned link schema is `src/state/link.ts` (`encodeLink()`, `decodeLink()`), specified with its
    versioning rules and where indices are used in `docs/llm/VIEW_LINKS.md` ("Link schema"), frozen by
    `tests/link.test.ts`: 32 characters for the default view, about 360 for six globes with everything moved. Stage 3 (built 2026-11-30, branch `view-links`): a "Copy
    link" button left of the camera (decided: a button, no live address-bar sync) copies the page's address without
    its query plus `#v1=…`; `main.ts` reads the fragment before the first globe is set up and opens the link's focused
    globe first (no default data fetched), then App applies the view as it opens a file; a later `hashchange` (a link
    pasted into the open tab) applies too. The fragment is left in the address bar. Checked in the browser: a
    three-globe link opened, copied back with the button and reopened identically; a pasted default-view link; a
    damaged link (default view and a notice); phone width.
11. **Rotation GIF** (branch `gif-export`, 2026-11-30): the camera button is a menu, Picture (PNG) or Rotation (GIF),
    one full eastward turn of the globes framed like the PNG, made in the browser and downloaded (never stored).
    Scoped with measurements (headless Chromium, software GL): encoding is fast (under 1 s for 120 frames at 800 px);
    size decides. 60 fps is impossible in a GIF (frame delays in 1/100 s, and browsers slow anything under 20 ms to
    100 ms), 50 fps over 12 s measured 14–17 MB at 720 px; decided 25 fps, 12 s, 720 px wide: 300 frames 1.2° apart,
    7.6–9.2 MB for one to three globes. One palette from 8 frames spread over the turn (colors hold still from frame
    to frame), only changed pixels written (the rest transparent), frames written as they are made (300 frames held
    at full size would take about 375 MB). The default soft background gradient bands slightly at 256 colors; a flat
    background color does not. Checked in the browser: 720 × 545, 300 frames of 40 ms, looping forever, three globes
    with labels, legend, timeline and heading; Cancel partway and completion both restore the view; 81 s here with
    software graphics (a GPU is several times faster).

12. **Trackball rotation** (branch `trackball-camera`, 2026-12-01). The globes turn about any axis by default
    (`shared.trackball`; a gear-menu switch goes back to the north-up drag): the orientation is a quaternion turned
    by the shortest rotation that keeps the grabbed point under the pointer, so it goes over the poles and rolls;
    flicks coast about their axis and Spin turns the globes about their own (tilted) axis. Chosen over three's
    TrackballControls, which moves the camera (breaking the fixed camera axis that the light, cells and saved views
    rely on) and lets the grabbed point drift off the pointer. A **Turn north up** button (right of the camera) eases
    them upright around the point facing the camera in 500 ms. Decided: saved views and links assume north up (no
    schema change; a tilted view reopens upright around its centre), and the rotation GIF is always north up (no
    GIFs of tilted or inverted globes). With it, **smaller screens** (up to 840 px, a breakpoint of its own: the
    desktop top row overflowed from 721 to ~830 px) move Copy link, the camera's pictures and Turn north up into the
    gear menu, and the closed metric pane's chip shrinks, so 320 px phones keep the gear and the timeline's ▶.

13. **Color bar on the display range** (2026-12-01, branch `colorbar-data-scale`): see phase 6.
14. **Per-globe looks** (2026-12-01, branch `per-globe-settings`, `docs/llm/PER_GLOBE_LOOK_PLAN.md`): a globe can
    detach from the shared colormap, reverse, column colors, stippled statistic, thresholds and color ranges (one
    ◐ button on its label), with a legend row of its own. Decided: model B (shared look plus whole detached looks, not
    per-setting overrides), one legend panel with a row per look, an explicit detach button. Saved views and links
    stay version 1 (an optional per-globe `look`; link field 17), so every earlier link opens as before and links
    without a detached globe are unchanged byte for byte (tested). Each globe got its own lookup tables; nothing else
    in the renderer changed. Known: the legend grows by a bar and the stippling text per detached globe, so with
    several it covers more of the lower-left globe.
15. **Large interface for touch-screen kiosks** (2026-12-03, branch `kiosk-scale`): a gear-menu switch draws the
    panels, menus and globe labels 1.6 times as large (`KIOSK_ZOOM` in `App.svelte`) for 5 ft and larger touch screens,
    leaving the desktop and phone layouts as they were. Decided: CSS `zoom` on the HUD (standard since Chrome 128,
    Firefox 126), not the globes' canvas, which keeps its full resolution; not a rewrite of every size into a scale
    variable. Zoom makes boxes and the pointer screen pixels but layout and SVG coordinates the zoomed element's own,
    so the four places that mix them divide by `currentCSSZoom` (timeline, legend drag, data tree links, color wheel)
    and the insets multiply by it; viewport units, zoomed too, are divided by a `--zoom` variable
    set on the HUD (the gear menu's height cap, else it never scrolled). A device setting in localStorage, not in saved views or links. Known: the
    breakpoints stay on the screen's width (meant for screens over 1344 px), and the PNG's and GIF's heading line
    stays desktop-sized. Then (branch `ui-scale-slider`) a slider instead of the switch: Interface size ×1 to ×2 in
    steps of 0.1, applied on release, since the menu holding it zooms too and the thumb would move under the pointer.
16. **Orientation symbol** (2026-12-03, branch `orientation-gnomon`): a small wireframe globe at the bottom right
    (`src/ui/Gnomon.svelte`; above the timeline at first, then, on branch `legend-under-globes`, floating: in the
    corner beside the timeline's foot and draggable like the legend, so the bars in the cells' corners stay clear): equator and prime meridian (far halves faint), an N arrow out of the
    north pole (faint while the pole is on the far side), a cross at the point facing the viewer and its latitude
    and longitude. One for all globes (they share one orientation), fed by the stage's `onTurn` (the quaternion,
    only when a drawn frame turned it). Decided: a click turns north up (with the trackball); in the camera's PNG,
    not in the GIF (its overlay is drawn once, so the symbol would stand still; hidden while the GIF is made).
17. **Legend under each globe** (2026-12-03, branch `legend-under-globes`, an experiment): a button on the legend
    panel moves the color bars under the globes (each globe its own look's bar, one per globe even when globes share
    a look; in `.stage` like the labels, in the bottom right corner of the globe's cell; until 2026-12-03 just below
    the globe, raised over its foot where the cell had no room), and a button on each bar moves them back (`under` in `App.svelte`, not saved). The stippling
    text is one line in both places (in full on hover); the camera's PNG writes the full descriptions under the
    timeline (`notes`, `screenshot()`'s 4th argument), one line per look. Open: whether to keep it, and whether the
    GIF gets the notes too. With the interface enlarged (size above ×1), the bars under the globes have text 40% of its
    enlarged size, e.g. 9.6 px on screen at ×2 (asked for; the panel keeps its size); the bar, thumbs and stippling
    icon keep the enlarged size. Their color bar is shorter than the panel's (98 px, not 200). Changed in phase 21.
18. **Rotation MP4** (2026-12-04, branch `mp4-export`, `docs/llm/MP4_EXPORT_PLAN.md`): a third camera entry, the GIF's
    turn as an H.264 MP4 (`src/ui/rotationVideo.ts`): fitted inside 1920 x 1080 in the page's shape (sides even), 60 fps,
    12 s, 720 frames 0.5° apart, 12 Mbit/s, the browser's `VideoEncoder` (H.264 High 4.2) and mp4-muxer (index at the
    front). The user's first videos (Firefox on Linux, whose WebCodecs encoder is the system's x264, with B-frames)
    stuttered: they held a quarter of the frames, since mp4-muxer takes a chunk's timestamp as its decode time and
    refused every B-frame (they come after the later frame they depend on), inside the encoder's output callback, so
    silently. Now the chunks are muxed after `flush()` with decode times (the k-th chunk at the k-th timestamp, shown a
    reordering delay later: 2 frames for x264, 0 for Chrome's OpenH264), and fewer chunks than frames fail the export.
    Checked with real x264 B-frame packets through a stand-in encoder (720 numbered frames, all back in order). On the
    way, 30 fps was raised to 60 before the cause was found (the judder guess was wrong); which to keep is open. Shown only where that encoder is supported (`videoSizes()` since phase 19; never outside a secure context), else hidden
    (decided). The frames are shared with the GIF (`src/ui/rotationFrames.ts`, moved code; the GIF's output is unchanged
    up to run-to-run noise in the globes, checked). Finer than the screen: the stage's `pixelratio` event draws the
    globes at the picture's pixels per CSS px for the export (restored after, also on Cancel), and the page layers are
    rendered at that ratio. Measured here (1440 x 900 window, software OpenH264, no GPU), one globe: 1460 x 1080,
    16.2 MB and 375 s at 60 fps (9.8 MB and 158 s at 30; three globes at 30: 11.9 MB, 394 s); it plays and seeks in
    Chromium. Not checked here: QuickTime, PowerPoint.
19. **MP4 in 1080p or 4K** (2026-12-04, branch `mp4-4k`): the camera menu's Rotation (MP4) opens a choice of 1080p
    ("Slides, screens") or 4K ("Big screens"); with only one size encodable, the entry makes that one at once (and with
    none, no entry). `SIZES` in `rotationVideo.ts`: fitted inside 1920 x 1080 (H.264 High 4.2, 12 Mbit/s) or
    3840 x 2160 (High 5.2, 40 Mbit/s), each offered only where `VideoEncoder.isConfigSupported` accepts it
    (`videoSizes()`). The 4K file is named `…-4k.mp4`, the cover says "Making the 4K MP4…"; smaller screens get both as
    gear-menu entries. Measured here (1440 x 900 window, one globe, software OpenH264): 2920 x 2160, 720 frames,
    42.3 MB (28 Mbit/s used), 491 s; sharp text and globes, coastlines thinner (1 px lines at 2.7 picture pixels per
    CSS px).
20. **Undo and redo** (2026-12-04, branch `undo`, `docs/llm/UNDO_PLAN.md`): two buttons first in the top row (on smaller
    screens in the gear menu) and Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z, Ctrl+Y: 50 steps of whole snapshots of what the viewer
    shows (`src/state/history.ts`), recorded once a change has settled for 500 ms; tooltips name the change. Decided:
    no camera undo, redo yes, 50 steps, tooltips yes. On the way: the top row needs 1060 px with them, and already ran
    past the page's edge below ~990 px without them, so the `compact` breakpoint moved from 840 to 1060 px.
21. **Legend and orientation-symbol fixes** (2026-12-04, branch `legend-tweaks`; the loose ends of phase 17 and three
    requests): in both legends, the panel and the bars under the globes, the stippling line ("Spread of 10 models ≥ 1
    mm/day · columns ∝ value", asked: it stuck out) is now its symbol and one word, "Spread" or "Agreement" (from the
    statistic's id), with the full description on hover; the PNG still writes it in full under the timeline, in both
    legend modes. The symbol is sized in em, so under the globes it shrinks with the smaller text. Under the globes each bar is as wide as its title (at least 98 px), so the
    title stays on one line where the cell has room, and their text
    eases from 12 px on screen at ×1 to 9.6 px at ×2 (`12px × (1.2 − 0.2 ui) / ui`, `--ui` on the bar; it jumped
    from 12 to 5.3 px at ×1.1). The timeline keeps clear of the orientation symbol in the bottom right corner (it
    covered the timeline's end, and its ▶ on phones and at 900 px): centred at most 960 px wide where there is room,
    otherwise narrower and moved left by a right margin (`--beside`, the symbol's 102 px and a 12 px gap); a phone's
    timeline is 252 px wide at 390 px. Checked at 390, 900, 1100, 1440 and 1920 px, and at ×1.1 and ×2 (×2 on a
    2400 px screen: below 2 × 1060 px the top row and timeline run past the page's edge, as documented).
22. **QR code of the view link** (2026-12-04, branch `qr-link`): a button right of Copy link (in the gear menu below
    1060 px) opens a dialog with the link (`viewLink()`, shared with Copy link) as a QR code, error correction M,
    black on white with a four-module margin whatever the theme (`src/ui/QrLink.svelte`, lean-qr). For a phone to
    pick up a kiosk's view. Decided: on a developer's page (not https, or localhost or a private address) no code
    is made and the dialog says it is a developer version; links with more than three globes open with three on a
    phone ("Only 3 globes fit here", accepted); imported colormaps in use are named with a warning, as Copy link
    does. Links are at most ~440 characters with the Pages URL (`VIEW_LINKS.md`), a 37 × 37 code for a typical view.
    The top row still has a 49 px gap between the tree chip and the tools at 1060 px. Checked: the code in a
    screenshot decodes to the link (OpenCV); not yet scanned with a phone.
23. **Black coastlines** (2026-12-04, branch `coastline-color`): a gear-menu switch under Background Color draws the
    coastlines black instead of white (`shared.blackCoastlines`, shared by all globes like the background; a
    `color` uniform on the kit's coast material, so a toggle only sets it and redraws). In saved views, undo
    ("coastlines") and links: field 18 appended to version 1 (`VIEW_LINKS.md`), so no `v2`; earlier links and files
    open with white coastlines.
24. **Columns colored by the statistic** (2026-12-04, branch `column-statistic-colors`): a gear-menu switch under
    Column colors, part of the look (decided: per globe, like Column colors), off by default. The column shader colors
    by the statistic it already reads for the height (`byStatistic` uniform, `colorOf()`), over the statistic's
    display range in the column colormap or the map's; the legend's column bar shows the statistic and its range,
    moved ranges kept in `columnRanges` by `<metric>/<statistic>` (no new state). Links: field 19 for the shared look
    and an optional ninth value in a detached look's field-17 entry (left out when off, so earlier links and looks
    read as off; no `v2`). Only columns over the threshold are drawn, so agreement colors span 0.8–1 of 0.5–1 unless
    the column range is moved.

Next (candidates, not chosen yet):

- Issues found by a one-off profile of the production build against R2 (2026-11-30), less the phone toolbar fixed
  in phase 12: no message without WebGL 2, landscape phones get the desktop layout, the legend covers
  small phones' globes. Startup is ~0.58 MB, a year step ~183 kB per globe; CPU and memory are not constraints.
- What is left of phase 9 (student options) and of phase 8 (series layout, `actual_range` on metrics).
- The region tool (open question below) and the bandwidth proposals in `docs/llm/BANDWIDTH.md`.

## 9. Open questions

- Who owns the R2 bucket's CORS and access configuration.
- Color range per year (fixed across the timeline, as now) or per field.
- Stored precision (bit-round to ~0.4% or quantise to uint16, about half the bytes), the monthly map chunking, and
  whether daily data ships at all and in which layouts (`docs/llm/BANDWIDTH.md`).
- Region tool (scoped 2026-11-18, not planned yet): latitude/longitude box or screen rectangle, time-series tiles
  (option A) or a summed-area table (option B), size control, hover value, fixed-region (IPCC AR6) plumes.
- Resolved for now: one store per variable per version, at the mirrored CMIP6 key path. Ensembles, scenarios and models are separate stores identified by the key path; multi-member views would need catalog support.

## 10. Out of scope for now

Authentication, a compute or rendering backend, multiscale pyramids.
