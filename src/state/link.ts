import type { SavedView } from './snapshot';

// A saved view (snapshot.ts) as the fragment of a shareable link, `v<version>=<payload>`. The schema of each version is
// in docs/llm/VIEW_LINKS.md ("Link schema"); what a version's tables say is frozen once released, so a link made today
// opens the same in any later Hydroviewer:
// - a new field goes at the end of the version's field list (older links lack it: its default);
// - anything else (reordering, removing, a new meaning) is a new version with its own encoder, while every older
//   decoder stays and keeps turning its links into the current SavedView, which restore() then checks as it checks a
//   file. Only the newest version is written.
// Data names (scenario, model, member, metric and statistic ids, years) are always names: the catalog can grow.
// Indices are used only for what Hydroviewer itself defines: built-in colormaps (COLORMAPS), booleans (0/1), the
// fields (by position) and the focus and selection (positions in the link's own globe list).
// Plain functions with browser built-ins only (CompressionStream, atob/btoa), so tests run them in Node.

// Built-in colormaps by position, shared by every version. Append only: an entry that moves or changes makes old
// links show another map without a warning (tests/link.test.ts pins the entries so far). A built-in missing here is
// still linked, by id.
export const COLORMAPS = [
  'viridis', 'magma',
  'cool/17b', 'cool/213b', 'cool/7_16c', 'cool/8_30T1', 'cool/8_31b2', 'cool/Bl2_6_17', 'cool/bl_4_6_a', 'cool/blue_iceU',
  'cool/c16', 'cool/cezanneb', 'cool/gray15g', 'cool/Green5match', 'cool/GY2', 'cool/oliveGr_Bl', 'cool/Thalo1',
  'cool/TheROX', 'cool/Violet1', 'cool/YellowGreenLimes3',
  'warm/Red2B', 'warm/Red3B', 'warm/redy3', 'warm/rose1', 'warm/y1', 'warm/yel14light', 'warm/yel15', 'warm/yel_peach_br',
  'warm/yellowSun', 'warm/YelMellow',
  'neutral/BlueGray12', 'neutral/gray5', 'neutral/YG3',
  'structured/3Wbgy', 'structured/5waveAm01', 'structured/BGDm01', 'structured/bgtest2', 'structured/BlGyR661',
  'structured/DivBgrayYellowmud', 'structured/GG918', 'structured/RO918', 'structured/test12',
  'hue-cycling/warm2', 'hue-cycling/YGB23r', 'hue-cycling/YGBLLext1',
  'discrete/4DisBlGr1', 'discrete/5Dis_Autumn', 'discrete/5DisMutedTones1', 'discrete/7forT',
  'structured/3w_GreBroBlu', 'structured/3wggb', 'structured/BlGr410', 'structured/BlGr510', // appended 2026-12-04
];

// Version 1: the fields in order, each with its default (a link leaves a default out: null, or nothing at the end).
// Frozen: never edit, only append (docs/llm/VIEW_LINKS.md).
const V1: [keyof SavedView | 'looks', unknown][] = [
  ['globes', []], // [scenario, model or "", member or "", year] each
  ['focus', 0],
  ['selected', []],
  ['metric', 'pr'],
  ['colormap', 0], // a COLORMAPS index, or an id (an imported map: "import:<name>", only its name)
  ['reverse', 0], // 0 or 1
  ['columnColormap', null], // as colormap; null: "Same as map"
  ['stipple', 'spread'],
  ['stippleSize', 2.5],
  ['columnScale', 0.08],
  ['columnMultiplier', 1],
  ['thresholds', {}],
  ['ranges', {}],
  ['columnRanges', {}],
  ['view', [15, 12, 1]], // [lon, lat, zoom]
  ['spin', 1], // 0 or 1
  ['background', null], // 'rrggbb' (no '#'); null: the theme's default. Appended 2026-11-30
  // The detached globes' own looks: [globe position, colormap, reverse, columnColormap, stipple, thresholds, ranges,
  // columnRanges] each, encoded as fields 4–7 and 11–13. Appended 2026-12-01; fields 4–7 and 11–13 are the shared look.
  // Since 2026-12-04 an entry may end with a ninth value, its columnsByStatistic as field 19 (left out when 0).
  ['looks', []],
  ['blackCoastlines', 0], // 0 or 1. Appended 2026-12-04
  ['columnsByStatistic', 0], // the shared look's: 0 or 1. Appended 2026-12-04
];

// Rounding below what anyone sees: lon and lat to 0.01° (about 1 km), zoom to 0.001, slider values to 4 significant
// digits. Years and integers are kept.
const sig = (x: number) => (Number.isInteger(x) ? x : Number(x.toPrecision(4)));
const roundAll = (o: unknown): unknown =>
  typeof o === 'number' ? sig(o) : Array.isArray(o) ? o.map(roundAll) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, roundAll(v)])) : o;
const r = (x: number, places: number) => Math.round(x * 10 ** places) / 10 ** places;

const colormapOut = (c: SavedView['colormap'] | null) => {
  if (c === null) return null;
  const id = typeof c === 'string' ? c : `import:${c.name}`; // an imported map goes by name only
  return COLORMAPS.includes(id) ? COLORMAPS.indexOf(id) : id;
};
const colormapIn = (c: unknown) => (typeof c === 'number' ? (COLORMAPS[c] ?? `#${c}`) : c);

function toV1(v: SavedView): unknown[] {
  const value: Record<string, unknown> = {
    globes: v.globes.map((g) => [g.scenario, g.model ?? '', g.member ?? '', g.year]),
    focus: v.focus,
    selected: v.selected,
    metric: v.metric,
    colormap: colormapOut(v.colormap),
    reverse: +v.reverse,
    columnColormap: colormapOut(v.columnColormap),
    stipple: v.stipple,
    stippleSize: sig(v.stippleSize),
    columnScale: sig(v.columnScale),
    columnMultiplier: v.columnMultiplier,
    thresholds: roundAll(v.thresholds),
    ranges: roundAll(v.ranges),
    columnRanges: roundAll(v.columnRanges),
    view: [r(v.view.lon, 2), r(v.view.lat, 2), r(v.view.zoom, 3)],
    spin: +v.spin,
    background: v.background?.slice(1) ?? null,
    blackCoastlines: +v.blackCoastlines,
    columnsByStatistic: +v.columnsByStatistic,
    looks: v.globes.flatMap((g, i) =>
      g.look
        ? [[
            i, colormapOut(g.look.colormap), +g.look.reverse, colormapOut(g.look.columnColormap), g.look.stipple, roundAll(g.look.thresholds),
            roundAll(g.look.ranges), roundAll(g.look.columnRanges), ...(g.look.columnsByStatistic ? [1] : []),
          ]]
        : [],
    ),
  };
  const out = V1.map(([key, fallback]) => (JSON.stringify(value[key]) === JSON.stringify(fallback) ? null : value[key]));
  while (out.length && out.at(-1) === null) out.pop();
  return out;
}

// A version 1 link as a SavedView for restore(), which checks every value.
function fromV1(t: unknown[]): SavedView {
  const field = (i: number) => (t[i] === null || t[i] === undefined ? V1[i][1] : t[i]);
  const [lon, lat, zoom] = field(14) as number[];
  const looks = new Map((field(17) as unknown[][]).map(([i, ...look]) => [i, look]));
  return {
    format: 'hydroviewer-view',
    version: 1,
    globes: (field(0) as unknown[][]).map(([scenario, model, member, year], i) => {
      const look = looks.get(i);
      return {
        scenario: scenario as string,
        ...(model ? { model: model as string } : {}),
        ...(member ? { member: member as string } : {}),
        year: year as number,
        ...(look
          ? {
              look: {
                colormap: colormapIn(look[0]) as string,
                reverse: look[1] === 1,
                columnColormap: colormapIn(look[2]) as string | null,
                stipple: look[3] as string,
                thresholds: (look[4] ?? {}) as Record<string, number>,
                ranges: (look[5] ?? {}) as Record<string, [number, number]>,
                columnRanges: (look[6] ?? {}) as Record<string, [number, number]>,
                columnsByStatistic: look[7] === 1,
              },
            }
          : {}),
      };
    }),
    focus: field(1) as number,
    selected: field(2) as number[],
    metric: field(3) as string,
    colormap: colormapIn(field(4)) as string,
    reverse: field(5) === 1,
    columnColormap: colormapIn(field(6)) as string | null,
    stipple: field(7) as string,
    stippleSize: field(8) as number,
    columnScale: field(9) as number,
    columnMultiplier: field(10) as number,
    thresholds: field(11) as Record<string, number>,
    ranges: field(12) as Record<string, [number, number]>,
    columnRanges: field(13) as Record<string, [number, number]>,
    view: { lon, lat, zoom },
    spin: field(15) === 1,
    background: typeof field(16) === 'string' ? `#${field(16)}` : null,
    blackCoastlines: field(18) === 1,
    columnsByStatistic: field(19) === 1,
  };
}

const DECODERS: Record<number, (t: unknown[]) => SavedView> = { 1: fromV1 };
const VERSION = 1; // the one written

// JSON, deflated, as base64url (no padding).
const stream = async (bytes: Uint8Array, through: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(through)).arrayBuffer());
const toBase64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// The fragment (without '#') for a saved view.
export async function encodeLink(v: SavedView): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(toV1(v)));
  return `v${VERSION}=${toBase64url(await stream(json, new CompressionStream('deflate-raw')))}`;
}

// The saved view in a fragment (with or without '#'), for restore(); undefined when the fragment holds no view.
// Throws when it does but cannot be read.
export async function decodeLink(fragment: string): Promise<SavedView | undefined> {
  const m = /^#?v(\d+)=([\w-]*)$/.exec(fragment);
  if (!m) return undefined;
  const decode = DECODERS[Number(m[1])];
  if (!decode) throw new Error('This link is from a newer Hydroviewer.');
  let tuple: unknown;
  try {
    tuple = JSON.parse(new TextDecoder().decode(await stream(fromBase64url(m[2]), new DecompressionStream('deflate-raw'))));
  } catch {
    throw new Error('This link is damaged or incomplete.');
  }
  if (!Array.isArray(tuple)) throw new Error('This link is damaged or incomplete.');
  return decode(tuple);
}
