# Shareable view links: sizes and encoding (stage 2 of saved views)

Measured 2026-11-30 on branch `view-links` for `DEV_PLAN.md` phase 10. A link would carry the same `SavedView` as a
saved file (`src/state/snapshot.ts`) in the URL fragment (`#…`): never sent to a server, so GitHub Pages and
`?data=` are unaffected, and it names no bucket (the app resolves names against its catalog).

## Method

A throwaway script (not kept) built views with the app's own `save()` from real catalog names (the R2 catalog) and
real colormaps, then encoded each with the browser's own primitives (`CompressionStream('deflate-raw')`, base64url),
so the numbers are what the app would produce with no new dependency. Every lossless encoding was decoded back and
compared with the original. Floats are as the app produces them (`-97.25391740023417`, `0.8350000000000001`).

Encodings, each adding to the one before from "changes only" on:

- **JSON, URL-escaped**: the file as is.
- **deflate, hex** and **deflate, base64url**: compressed; hex is 2 characters per byte, base64url 1.33.
- **changes only**: only what differs from the defaults of format version 1 (frozen, so a link never changes meaning
  when the app's defaults change); `format` and `dataset` dropped; globes always written.
- **short keys**: one- or two-letter keys, globes as `[scenario, model, member, year]`, view as `[lon, lat, zoom]`.
- **rounded** (lossy, below what anyone sees): view to 0.01° (about 1 km) and zoom to 0.001, slider values to 4
  significant digits, imported colormap points to 3 decimals (finer than a 1/255 color step).
- **no deflate**: the rounded short form as URL-escaped JSON, readable but larger.
- **catalog positions**: scenario, model and member as indices into the catalog. Breaks when the catalog changes, so
  it conflicts with the names-only decision; for comparison only.

## Payload sizes (characters after `#v1=`)

| View | JSON escaped | deflate hex | deflate b64url | changes only | + short keys | + rounded* | rounded, no deflate* | catalog positions* |
|---|---|---|---|---|---|---|---|---|
| Default view, 1 globe | 629 | 508 | 339 | 80 | 44 | 44 | 79 | 32 |
| 1 globe: member, year, metric, built-in map reversed, turned | 753 | 660 | 440 | 267 | 192 | 158 | 232 | 132 |
| 2 globes compared, a range moved | 826 | 650 | 434 | 250 | 176 | 146 | 282 | 120 |
| 6 globes, everything moved | 1,654 | 1,104 | 736 | 682 | 546 | 486 | 1,038 | 382 |
| + imported map, 22 points | 2,634 | 1,610 | 1,074 | 1,018 | 867 | 731 | 1,841 | 623 |
| + imported map, 58 points | 4,538 | 2,732 | 1,822 | 1,759 | 1,598 | 1,224 | 3,247 | 1,111 |
| + imported map, 202 points | 11,016 | 6,506 | 4,338 | 4,270 | 4,084 | 2,699 | 8,577 | 2,582 |

\* lossy or fragile. The Pages URL before the fragment adds about 55 characters
(`https://persadaeroclimatelab.github.io/hydroviewer/#v1=`).

Findings:

- **Hex is never worth it**: 1.5 × base64url for the same bytes.
- **Compression alone does little** on a few hundred bytes (about 45%); leaving out defaults and short keys do most
  of the work (default view 339 → 44).
- **Without imported colormaps every view fits in about 550 characters** (about 600 with the URL), even six globes
  with every setting moved.
- **Imported colormaps are the only large part**: about 250 characters for 22 points, 700 for 58, 2,200 for 202
  (rounded). Built-in maps cost a few characters (their id).
- Catalog positions would save another 20–30% but break on a catalog rebuild: not worth it.
- Readable (uncompressed) links are 1.5–2 × larger.

## Where long links break

- **Chromium** (measured with the browser tool): a fragment of 2,000,000 characters reaches the page intact on
  navigation and reload; 2,200,000 is refused (its URL limit is 2 MB). Browsers are not the constraint.
- **Not measured here**: Firefox, Safari, and what chat and mail do to long links (Slack, Teams, Outlook, Gmail
  link detection and rewriting). Test links of 500, 2,000, 8,000 and 32,000 characters (whole link, ending in an
  `END<n>` marker to check after clicking) were generated for a manual paste test.
- **QR codes** (from the QR specification, byte mode, error correction L): version 10 holds 271 bytes, 20 holds 858,
  30 holds 1,732, 40 (the largest) 2,953. Phones read the dense end poorly, so a link under about 800 characters is
  what prints and scans comfortably.

## Indices for what is not data (measured 2026-11-30)

Data names (scenario, model, member, metric and statistic ids, the metric keys of thresholds and ranges, years) stay
names: the catalog can grow. Imported colormaps travel by name only. On top of the rounded short form:

| View | rounded, names | + built-in colormap index | + booleans 0/1 | + fixed field order (tuple) | tuple, no deflate |
|---|---|---|---|---|---|
| Default view, 1 globe | 44 | 44 | 44 | 34 | 59 |
| 1 globe: member, year, metric, built-in map reversed, turned | 158 | 139 | 134 | 118 | 202 |
| 2 globes compared, a range moved | 146 | 146 | 139 | 123 | 275 |
| 6 globes, everything moved | 486 | 434 | 424 | 363 | 797 |
| + imported map (any size, by name) | 468 | 450 | 440 | 380 | 818 |

- **Already indices:** focus and selection (positions in the link's own globe list).
- **Booleans** (Reverse, Spin) as 0/1: no risk, a few characters.
- **Fixed field order** instead of keys: a tuple per version (`null` for a default between two set fields,
  trailing defaults left off). New fields go at the end, so `v1` links keep working; reordering or removing one
  needs `v2`. About 15% shorter.
- **Built-in colormap ids** as their place in a list: up to ~50 characters when a long id is used
  (`structured/DivBgrayYellowmud` → `34`). The list must then be append-only and committed (a sorted list shifts
  when a map is added); a mistake shows the wrong colors without any warning, where a stale name gives a notice.
- Example (six globes, everything moved), before deflate:
  `[1,[["ssp126","","",2025],["ssp245","CanESM5","",2025],…],2,[2,3],"rx1day",34,1,19,"agreement",1.5,0.13,4,
  {"pr/agreement":0.835,…},{"pr":[0.42,9.3],…},{"rx1day":[0,120.5]},[-97.25,31.12,1.783],0]`. What is left is
  mostly data names, which deflate already shortens.

## Decisions (2026-11-30)

- Data stays named: scenario, model, member, metric and statistic ids, the metric keys of thresholds and ranges,
  and years (the catalog can grow). Indices only for what Hydroviewer defines (see the schema below).
- Built-in colormaps by their place in an append-only list; booleans 0/1; fields by position; rounding as measured.
- **Imported colormaps are never in a link**, an accepted limitation: a link carries only the map's id
  (`import:<name>`). Where the opener has imported a map of that name it is used; otherwise the map falls back to
  the default colormap (`defaultColormap`: viridis until 2026-12-03, now 213b; column colors to "Same as map") with the notice `Colormap "…" is not imported.` Saved files still
  carry imported maps whole.
- Links are 32 characters for the default view and about 360 for six globes with everything moved, plus the page's
  address: within every limit found, including comfortable QR codes (about 800).

## Link schema

Code: `src/state/link.ts` (`encodeLink()`, `decodeLink()`, `COLORMAPS`), tested in `tests/link.test.ts`. A link's
fragment is `#v<version>=<payload>`; the payload is the version's field list as JSON, deflated (`deflate-raw`,
`CompressionStream`: Chrome 103, Firefox 113, Safari 16.4 and later) and written in base64url without padding.
Decoding gives a `SavedView` (`src/state/snapshot.ts`), which `restore()` checks against the page's catalog exactly as
it checks a file, so a link names no bucket and a stale name falls back with a notice.

In the app (stage 3): the **Copy link** button left of the camera writes `<page address without its query>#v1=…` to
the clipboard; a page opened from a link opens the link's focused globe first, then applies the whole view; a link
pasted into an open tab applies on `hashchange`. See `CLAUDE.md` (Saved views).

### Versioning rules

- A released version's tables (field order, defaults, value encodings) are **frozen**. `tests/link.test.ts` pins a
  version 1 link that sets almost every field, the default view's link (every default left out) and a hash of the
  colormap list, so any change to what an existing link means fails a test.
- **Adding a field**: append it to the end of the version's field list with its default; older links lack it and get
  the default. No new version needed.
- **Anything else** (reordering, removing or reinterpreting a field, changing a default or a rounding that changes
  meaning): a new version `v2` with its own field list and encoder. Every older decoder stays (`DECODERS` in
  `link.ts`) and keeps turning its links into the current `SavedView`; if `SavedView` itself changes, the old
  decoders are updated to map onto it. Only the newest version is written.
- **The colormap list `COLORMAPS`** is shared by all versions and **append only**: a new built-in map goes at its end
  (a test fails while a built-in is missing from it); an entry is never moved, edited or removed, even when its map
  is removed (it then decodes to an id the page lacks, which falls back with a notice). A built-in not yet in the list
  is still linked by its id.
- A link from a newer version shows `This link is from a newer Hydroviewer.`; one that cannot be decoded,
  `This link is damaged or incomplete.`; a fragment of another shape is not a view and is ignored.

### Version 1 fields

`null` in place of a value, or a field left off the end, means its default.

| # | Field | Encoded as | Default | Index? |
|---|---|---|---|---|
| 0 | globes | `[[scenario, model or "", member or "", year], …]`, in order | `[]` | no: data names, year as is |
| 1 | focus | position in field 0 | `0` | yes: the link's own globe list |
| 2 | selected | positions in field 0 | `[]` | yes: the link's own globe list |
| 3 | metric | metric id | `"pr"` | no: data |
| 4 | colormap | position in `COLORMAPS`, or an id string (`"import:<name>"` for an imported map, a built-in missing from the list) | `0` (viridis) | yes: `COLORMAPS` |
| 5 | reverse | `0` or `1` | `0` | yes: boolean |
| 6 | columnColormap | as field 4; `null` is "Same as map" | `null` | yes: `COLORMAPS` |
| 7 | stipple | statistic id, `""` for off | `"spread"` | no: data |
| 8 | stippleSize | degrees, 4 significant digits | `2.5` | no |
| 9 | columnScale | fraction of the radius, 4 significant digits | `0.08` | no |
| 10 | columnMultiplier | integer | `1` | no |
| 11 | thresholds | `{ "<metric>/<statistic>": value }`, 4 significant digits | `{}` | no: data keys |
| 12 | ranges | `{ "<metric>": [min, max] }`, 4 significant digits | `{}` | no: data keys |
| 13 | columnRanges | as field 12 | `{}` | no: data keys |
| 14 | view | `[lon, lat, zoom]`: lon and lat to 0.01°, zoom to 0.001 | `[15, 12, 1]` | no |
| 15 | spin | `0` or `1` | `1` | yes: boolean |
| 16 | background | `"rrggbb"` (hex, no `#`); appended 2026-11-30, so earlier links get the default | `null` (the theme's gradient) | no |
| 17 | looks | detached globes' own looks: `[[globe position, colormap, reverse, columnColormap, stipple, thresholds, ranges, columnRanges], …]`, each encoded as fields 4–7 and 11–13 (which stay the shared look); appended 2026-12-01 (`PER_GLOBE_LOOK_PLAN.md`), so earlier links have no detached globe | `[]` | yes: positions in field 0, `COLORMAPS` |
| 18 | blackCoastlines | `0` or `1`; appended 2026-12-04, so earlier links get the default | `0` (white coastlines) | yes: boolean |
| 19 | columnsByStatistic | the shared look's, `0` or `1`; appended 2026-12-04. A detached look's is a ninth value at the end of its field 17 entry, left out when `0` (entries without it, all earlier ones, mean off). Moved column ranges while on are in field 13 (and a look's) by `"<metric>/<statistic>"` | `0` (columns colored by the field) | yes: boolean |

Not in a link: the saved file's `format` and `dataset`, imported colormaps' points, panes open or closed, the legend's
position.
