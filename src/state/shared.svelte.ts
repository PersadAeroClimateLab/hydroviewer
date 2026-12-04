import type { Colormap } from '../viewports/colormaps';
import { defaultColormap } from './colormaps.svelte';
import type { Globe } from './globes';

// State shared by every viewport. Kept to plain values: typed arrays must stay out of deep reactive state.
// The colormap itself (not its id) is shared, so viewports need no registry.
// `metric` is the id of the metric on the globes and timeline; `insetLeft` is how many pixels a side pane covers
// on the left (the globes centre right of it), `insetTop` how many the tree's chip or open pane covers at the top and
// `insetBottom` how many the timeline covers at the bottom.
// `globes`, `focus` and `selected`: the globes side by side, each on its own node and year (set from the catalog
// before the app mounts), the one the tree and timeline follow, and the ones the timeline moves (src/state/globes.ts).
// `stipple` is the id of the statistic stippled ('' = off), with a column through each dot; `columnScale` is the
// height of a column at the top of the statistic's display range, as a fraction of the globe's radius (0: dots only).
export const COLUMN_SCALE = { min: 0, max: 0.2, initial: 0.08 };
// `columnMultiplier` (an integer) multiplies it, so the slider keeps its fine steps at any height; the globe
// keeps the closest zoom outside the tallest columns.
export const COLUMN_MULTIPLIER = { min: 1, max: 10 };
// `background` is the stage's color behind the globes, flat ('#rrggbb'); null: the theme's soft gradient.
// `blackCoastlines` draws the coastlines black instead of white (on light colormaps).
// `reverse` draws the map's colormap back to front (globe, color bar, PNG, and the columns while they follow the map).
// `columnColormap` colors the columns (still by the metric's value) with a map of their own; null: the map's.
// `columnsByStatistic` colors them by the stippled statistic instead (its display range; moved ranges in
// `columnRanges` by `<metric>/<statistic>`).
// `spin`: the globe turns slowly on its own (on unless the system asks for reduced motion).
// `trackball` (default): a drag turns the globes about any axis (over the poles, north no longer kept up); off: north
// stays up. Not in saved views or links, which assume north up: a tilted view reopens upright around the same centre.
// `stippleSize` is the spacing of stipple dots in degrees; each dot's radius (and its column's) is a fixed share of it. `thresholds`
// holds stipple thresholds moved from their statistic's default, by `<metric>/<statistic>` (units differ per metric).
// `ranges` and `columnRanges` hold color ranges moved from the metric's display range, by metric id: the map's, and
// the columns' while they have a colormap of their own (otherwise they follow the map's).
export const STIPPLE_SIZE = { min: 1, max: 6, initial: 2.5 };
export const shared = $state<{
  colormap: Colormap;
  reverse: boolean;
  background: string | null;
  blackCoastlines: boolean;
  metric: string;
  insetLeft: number;
  insetTop: number;
  insetBottom: number;
  spin: boolean;
  trackball: boolean;
  globes: Globe[];
  focus: number;
  selected: number[];
  stipple: string;
  columnScale: number;
  columnMultiplier: number;
  columnColormap: Colormap | null;
  columnsByStatistic: boolean;
  stippleSize: number;
  thresholds: Record<string, number>;
  ranges: Record<string, [number, number]>;
  columnRanges: Record<string, [number, number]>;
}>({
  colormap: defaultColormap,
  reverse: false,
  background: null,
  blackCoastlines: false,
  metric: 'pr',
  insetLeft: 0,
  insetTop: 0,
  insetBottom: 0,
  spin: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  trackball: true,
  globes: [],
  focus: 0,
  selected: [],
  stipple: 'spread',
  columnScale: COLUMN_SCALE.initial,
  columnMultiplier: COLUMN_MULTIPLIER.min,
  columnColormap: null,
  columnsByStatistic: false,
  stippleSize: STIPPLE_SIZE.initial,
  thresholds: {},
  ranges: {},
  columnRanges: {},
});

export type SharedState = typeof shared;

// The settings as the page starts, for whatever a saved view lacks (src/state/snapshot.ts).
export const DEFAULTS = (({ metric, colormap, reverse, background, blackCoastlines, columnColormap, columnsByStatistic, stipple, stippleSize, columnScale, columnMultiplier, spin }) => ({
  metric, colormap, reverse, background, blackCoastlines, columnColormap, columnsByStatistic, stipple, stippleSize, columnScale, columnMultiplier, spin,
  thresholds: {}, ranges: {}, columnRanges: {},
}))($state.snapshot(shared));
