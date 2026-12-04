import type { Catalog } from '../data/catalog';
import type { Selection } from '../data/tree';
import type { Colormap } from '../viewports/colormaps';
import type { Look } from './globes';

// A saved view: what the viewer shows, as a plain object (docs/llm/DEV_PLAN.md, saved views). A JSON file now, a
// link later, both this object. Everything is named (scenario, model, member, metric, colormap ids), never by catalog
// position or bucket, so a view outlives a catalog rebuild or a bucket move; restore() checks each name against the
// catalog the page has. Every setting is written out in full (defaults can change between versions). Not saved:
// panes open or closed and the legend's position (this screen's layout), globe ids (renumbered), loaded nodes.
// A globe with a look of its own (docs/llm/PER_GLOBE_LOOK_PLAN.md) carries it whole; the top-level look is the shared
// one, so a file without per-globe looks (all of version 1 before them) means every globe follows it.
// Plain functions with type-only imports, so tests run them in Node.

export const FORMAT = 'hydroviewer-view';
export const VERSION = 1;

// A built-in colormap by id; an imported one whole, so the view opens where it was never imported.
export type SavedColormap = string | { name: string; space: 'lab' | 'rgb'; points: [number, number, number, number][] };

export interface Settings {
  metric: string;
  colormap: Colormap;
  reverse: boolean;
  background: string | null; // '#rrggbb'; null: the theme's default
  blackCoastlines: boolean;
  columnColormap: Colormap | null;
  columnsByStatistic: boolean;
  stipple: string;
  stippleSize: number;
  columnScale: number;
  columnMultiplier: number;
  thresholds: Record<string, number>;
  ranges: Record<string, [number, number]>;
  columnRanges: Record<string, [number, number]>;
  spin: boolean;
}

// What faces the camera (degrees) and the zoom (1: the starting distance, 2: twice as close).
export interface View {
  lon: number;
  lat: number;
  zoom: number;
}

// A look with its colormaps as saved.
export interface SavedLook extends Omit<Look, 'colormap' | 'columnColormap'> {
  colormap: SavedColormap;
  columnColormap: SavedColormap | null;
}

export interface SavedView extends Omit<Settings, 'colormap' | 'columnColormap'> {
  format: typeof FORMAT;
  version: number;
  dataset?: string; // what the catalog called its data, for a notice when it differs
  globes: (Selection & { year: number; look?: SavedLook })[];
  focus: number; // index into globes
  selected: number[]; // indices into globes
  colormap: SavedColormap;
  columnColormap: SavedColormap | null;
  view: View;
}

const IMPORT = 'import:'; // id prefix of imported colormaps (src/state/colormaps.svelte.ts)

const savedColormap = (c: Colormap): SavedColormap =>
  c.id.startsWith(IMPORT) ? { name: c.name, space: c.space, points: c.points.map((p) => [p.x, ...p.rgb]) } : c.id;

const savedLook = (l: Look): SavedLook => ({
  colormap: savedColormap(l.colormap),
  reverse: l.reverse,
  columnColormap: l.columnColormap && savedColormap(l.columnColormap),
  columnsByStatistic: l.columnsByStatistic,
  stipple: l.stipple,
  thresholds: { ...l.thresholds },
  ranges: { ...l.ranges },
  columnRanges: { ...l.columnRanges },
});

export function save(
  s: Settings & { globes: { id: number; selection: Selection; year: number; look?: Look }[]; focus: number; selected: number[] },
  view: View,
  dataset?: string,
): SavedView {
  const index = (id: number) => s.globes.findIndex((g) => g.id === id);
  return {
    format: FORMAT,
    version: VERSION,
    dataset,
    globes: s.globes.map((g) => ({ ...g.selection, year: g.year, ...(g.look ? { look: savedLook(g.look) } : {}) })),
    focus: Math.max(0, index(s.focus)),
    selected: s.selected.map(index).filter((i) => i >= 0),
    metric: s.metric,
    ...savedLook(s),
    background: s.background,
    blackCoastlines: s.blackCoastlines,
    stippleSize: s.stippleSize,
    columnScale: s.columnScale,
    columnMultiplier: s.columnMultiplier,
    view,
    spin: s.spin,
  };
}

export const isSavedView = (raw: unknown) => (raw as { format?: unknown })?.format === FORMAT;

type Range = { min: number; max: number };
export interface RestoreContext {
  catalog: Pick<Catalog, 'scenarios' | 'metrics' | 'runs'> & { dataset?: { label: string } };
  years: [number, number];
  maxGlobes: number;
  limits: { stippleSize: Range; columnScale: Range; columnMultiplier: Range };
  defaults: Settings; // for anything missing or unusable
  view: View; // the starting view, likewise
  initial: Selection; // a globe whose scenario this catalog lacks
  findColormap: (id: string) => Colormap | undefined;
}

export interface Restored extends Settings {
  globes: { id: number; selection: Selection; year: number; look?: Look }[];
  focus: number;
  selected: number[];
  view: View;
  imports: Colormap[]; // imported colormaps the view carried, for the page to add
  warnings: string[];
}

// A saved pick kept as far as this catalog has it: an unknown member gives its ensemble, an unknown model the
// multi-model mean, an unknown scenario `initial` (a member without its model is not a pick).
export function fitSelection(asked: Partial<Selection> | undefined, catalog: Pick<Catalog, 'scenarios' | 'runs'>, initial: Selection): Selection {
  if (!catalog.scenarios.some((s) => s.id === asked?.scenario)) return { ...initial };
  const selection: Selection = { scenario: asked!.scenario! };
  const run = catalog.runs.find((r) => r.scenario === selection.scenario && r.model === asked!.model);
  if (run) {
    selection.model = run.model;
    if (typeof asked!.member === 'string' && run.members.includes(asked!.member)) selection.member = asked!.member;
  }
  return selection;
}

// The view in `raw` (parsed JSON from anywhere) as this page can show it. Throws only when it is not a saved view at
// all; anything else it cannot use falls back to the default and is named in `warnings`.
export function restore(raw: unknown, ctx: RestoreContext): Restored {
  if (!isSavedView(raw)) throw new Error('Not a Hydroviewer view file.');
  const v = raw as Partial<Record<keyof SavedView, unknown>>;
  const { catalog, defaults: d } = ctx;
  const warnings: string[] = [];
  if (typeof v.version === 'number' && v.version > VERSION) warnings.push('Saved by a newer Hydroviewer: some of it may be missing.');
  if (typeof v.dataset === 'string' && catalog.dataset && v.dataset !== catalog.dataset.label)
    warnings.push(`Saved from ${v.dataset}, shown on ${catalog.dataset.label}.`);

  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  const clamp = (x: unknown, r: Range, fallback: number) => (num(x) ? Math.min(r.max, Math.max(r.min, x)) : fallback);
  const record = <T>(x: unknown, ok: (y: unknown) => y is T): Record<string, T> =>
    x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, y]) => ok(y))) : {};
  const pair = (y: unknown): y is [number, number] => Array.isArray(y) && y.length === 2 && y.every(num) && y[0] < y[1];

  // Globes: each pick kept as far as this catalog has it.
  const names = new Map(catalog.scenarios.map((s) => [s.id, s.label]));
  const label = (s: Selection) => [names.get(s.scenario) ?? s.scenario, s.model, s.member].filter(Boolean).join(' › ');
  const year = (y: unknown) => Math.round(clamp(y, { min: ctx.years[0], max: ctx.years[1] }, ctx.years[0]));
  const saved = (Array.isArray(v.globes) ? v.globes : []).slice(0, ctx.maxGlobes) as Partial<Selection & { year: number; look: Partial<Record<keyof SavedLook, unknown>> }>[];
  if (Array.isArray(v.globes) && v.globes.length > ctx.maxGlobes) warnings.push(`Only ${ctx.maxGlobes} globes fit here.`);
  const globes: Restored['globes'] = saved.map((g, id) => {
    const asked = { scenario: String(g?.scenario), model: g?.model, member: g?.member };
    const selection = fitSelection(asked, catalog, ctx.initial);
    if (label(selection) !== label({ scenario: asked.scenario, model: asked.model ?? undefined, member: asked.member ?? undefined }))
      warnings.push(`${label(asked)} is not in this dataset: showing ${label(selection)}.`);
    return { id, selection, year: year(g?.year) };
  });
  if (!globes.length) globes.push({ id: 0, selection: { ...ctx.initial }, year: ctx.years[0] });
  const index = (i: unknown): i is number => num(i) && Number.isInteger(i) && i >= 0 && i < globes.length;
  const selected = [...new Set((Array.isArray(v.selected) ? v.selected : []).filter(index))];

  const metrics = new Map(catalog.metrics.map((m) => [m.id, m]));
  const metric = typeof v.metric === 'string' && metrics.has(v.metric) ? v.metric : d.metric;
  if (metric !== v.metric) warnings.push(`No metric "${v.metric}" here: showing ${metric}.`);

  // Colormaps: built-ins by id; imported ones taken whole (and handed back for the page to keep).
  const imports: Colormap[] = [];
  const colormap = (c: unknown, what: string): Colormap | undefined => {
    if (typeof c === 'string') {
      const found = ctx.findColormap(c);
      // By its name, without the import prefix or a built-in's group folder.
      if (!found) warnings.push(`${what[0].toUpperCase()}${what.slice(1)} "${c.replace(IMPORT, '').split('/').pop()}" is not imported.`);
      return found;
    }
    const m = c as { name?: unknown; space?: unknown; points?: unknown };
    const points = Array.isArray(m?.points) ? m.points : [];
    const ok = typeof m?.name === 'string' && points.length >= 2 && points.every((p) => Array.isArray(p) && p.length === 4 && p.every(num));
    if (!ok) return void warnings.push(`The ${what} in the file is unusable.`);
    const map: Colormap = {
      id: `${IMPORT}${m.name}`,
      name: m.name as string,
      space: m.space === 'lab' ? 'lab' : 'rgb',
      points: (points as number[][])
        .map(([x, r, g, b]) => ({ x, rgb: [r, g, b].map((y) => Math.min(1, Math.max(0, y))) as [number, number, number] }))
        .sort((a, b) => a.x - b.x),
    };
    imports.push(map);
    return map;
  };

  // A look (the shared one, or a detached globe's), anything unusable taken from `fallback`.
  const look = (l: Partial<Record<keyof SavedLook, unknown>>, fallback: Look): Look => ({
    colormap: colormap(l.colormap, 'colormap') ?? fallback.colormap,
    reverse: typeof l.reverse === 'boolean' ? l.reverse : fallback.reverse,
    columnColormap: l.columnColormap === null ? null : (colormap(l.columnColormap, 'column colormap') ?? fallback.columnColormap),
    columnsByStatistic: typeof l.columnsByStatistic === 'boolean' ? l.columnsByStatistic : fallback.columnsByStatistic,
    stipple: l.stipple === '' || (typeof l.stipple === 'string' && metrics.get(metric)!.statistics.includes(l.stipple)) ? l.stipple : fallback.stipple,
    thresholds: record(l.thresholds, num),
    ranges: record(l.ranges, pair),
    columnRanges: record(l.columnRanges, pair),
  });
  const shared = look(v, d);
  globes.forEach((g, i) => {
    const own = saved[i]?.look;
    if (own && typeof own === 'object') g.look = look(own, shared);
  });

  const view = (v.view ?? {}) as Partial<View>;
  return {
    globes,
    focus: index(v.focus) ? v.focus : 0,
    selected,
    metric,
    ...shared,
    background: v.background === null ? null : typeof v.background === 'string' && /^#[0-9a-f]{6}$/i.test(v.background) ? v.background.toLowerCase() : d.background,
    blackCoastlines: typeof v.blackCoastlines === 'boolean' ? v.blackCoastlines : d.blackCoastlines,
    stippleSize: clamp(v.stippleSize, ctx.limits.stippleSize, d.stippleSize),
    columnScale: clamp(v.columnScale, ctx.limits.columnScale, d.columnScale),
    columnMultiplier: Math.round(clamp(v.columnMultiplier, ctx.limits.columnMultiplier, d.columnMultiplier)),
    spin: typeof v.spin === 'boolean' ? v.spin : d.spin,
    view: {
      lon: num(view.lon) ? ((((view.lon + 180) % 360) + 360) % 360) - 180 : ctx.view.lon,
      lat: clamp(view.lat, { min: -90, max: 90 }, ctx.view.lat),
      zoom: num(view.zoom) && view.zoom > 0 ? view.zoom : ctx.view.zoom,
    },
    imports,
    warnings,
  };
}
