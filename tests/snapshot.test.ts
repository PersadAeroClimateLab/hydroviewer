// src/state/snapshot.ts: saved views, written by save() and read back by restore() against a small catalog.
// Run: docker compose run --rm --no-deps web npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import { restore, save, type RestoreContext, type Settings } from '../src/state/snapshot.ts';
import type { Colormap } from '../src/viewports/colormaps.ts';

const map = (id: string, name = id): Colormap => ({ id, name, space: 'lab', points: [{ x: 0, rgb: [0, 0, 0] }, { x: 1, rgb: [1, 1, 1] }] });
const viridis = map('viridis');
const builtIn = [viridis, map('cool/17b', '17b')];
const run = (scenario: string, model: string, members: string[]) => ({ scenario, model, institution: 'X', members, maps: members, store: '', ensemble: '', series: 0 });
const defaults: Settings = {
  metric: 'pr', colormap: viridis, reverse: false, background: null, blackCoastlines: false, columnColormap: null, columnsByStatistic: false, stipple: 'spread', stippleSize: 2.5,
  columnScale: 0.08, columnMultiplier: 1, thresholds: {}, ranges: {}, columnRanges: {}, spin: true,
};
const ctx: RestoreContext = {
  catalog: {
    dataset: { label: 'CMIP6 · AWS' },
    scenarios: [{ id: 'ssp245', label: 'SSP2-4.5' }, { id: 'ssp585', label: 'SSP5-8.5' }],
    metrics: [{ id: 'pr', group: 'g', statistics: ['agreement', 'spread'] }, { id: 'cdd', group: 'g', statistics: ['spread'] }],
    runs: [run('ssp245', 'CanESM5', ['r1i1p1f1', 'r2i1p1f1']), run('ssp585', 'CanESM5', ['r1i1p1f1'])],
  },
  years: [1950, 2100],
  maxGlobes: 6,
  limits: { stippleSize: { min: 1, max: 6 }, columnScale: { min: 0, max: 0.2 }, columnMultiplier: { min: 1, max: 10 } },
  defaults,
  view: { lon: 15, lat: 12, zoom: 1 },
  initial: { scenario: 'ssp245' },
  findColormap: (id) => builtIn.find((c) => c.id === id),
};

test('a saved view opens as it was saved', () => {
  // Fails if save() or restore() loses or bends anything the file is meant to keep: a globe's pick or year, which
  // globes were focused and selected (ids need not be 0, 1, 2: they are saved as positions), a setting, the view,
  // a built-in colormap (by id) or an imported one (carried whole and handed back for the page to keep). The JSON
  // step is the file.
  const imported = map('import:Mine', 'Mine');
  const state = {
    ...defaults,
    globes: [
      { id: 3, selection: { scenario: 'ssp245' }, year: 2025 },
      { id: 7, selection: { scenario: 'ssp585', model: 'CanESM5' }, year: 2100 },
      { id: 9, selection: { scenario: 'ssp245', model: 'CanESM5', member: 'r2i1p1f1' }, year: 1950 },
    ],
    focus: 9,
    selected: [7, 9],
    metric: 'cdd',
    colormap: imported,
    reverse: true,
    background: '#203040',
    blackCoastlines: true,
    columnColormap: builtIn[1],
    columnsByStatistic: true,
    stipple: '',
    stippleSize: 4,
    columnScale: 0.12,
    columnMultiplier: 3,
    thresholds: { 'cdd/spread': 2.5 },
    ranges: { cdd: [0, 80] as [number, number] },
    columnRanges: { pr: [1, 9] as [number, number] },
    spin: false,
  };
  const view = { lon: -97.25, lat: 31.1, zoom: 1.8 };
  const r = restore(JSON.parse(JSON.stringify(save(state, view, 'CMIP6 · AWS'))), ctx);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(
    r.globes.map((g) => [g.selection, g.year]),
    state.globes.map((g) => [g.selection, g.year]),
  );
  assert.deepEqual([r.focus, r.selected], [2, [1, 2]]);
  const settings = (s: Settings) => ({ ...s, colormap: s.colormap.id, columnColormap: s.columnColormap?.id });
  const { globes, focus, selected, view: v, imports, warnings, ...rest } = r;
  const { globes: g, focus: f, selected: sel, ...saved } = state;
  assert.deepEqual(settings(rest), settings(saved));
  assert.deepEqual(r.colormap, imported);
  assert.deepEqual(imports, [imported]);
  assert.deepEqual(v, view);
});

test('what this catalog or page cannot show falls back and is named', () => {
  // Fails if a file from another catalog or version (or a hand-edited one) breaks the page or is applied silently:
  // each pick keeps as much as the catalog has (a missing member: its ensemble; a missing model: the multi-model
  // mean; a missing scenario: the first pick), a missing metric or statistic its default, numbers are clamped,
  // extra globes and impossible selections dropped, and every loss is in the warnings.
  const r = restore(
    {
      format: 'hydroviewer-view',
      version: 2,
      dataset: 'Mock data',
      globes: [
        { scenario: 'ssp245', model: 'CanESM5', member: 'r9i1p1f1', year: 1800 },
        { scenario: 'ssp585', model: 'NoSuchModel', year: 2050.4 },
        { scenario: 'ssp119', year: 2000 },
        ...Array(5).fill({ scenario: 'ssp245', year: 2000 }),
      ],
      focus: 40,
      selected: [1, 1, -1, 12, 'x'],
      metric: 'tas',
      stipple: 'agreement',
      stippleSize: 99,
      columnMultiplier: 2.6,
      background: 'red',
      blackCoastlines: 'yes',
      colormap: 'no-such-map',
      columnColormap: { name: 'Broken', points: [[0, 0, 0]] },
      ranges: { pr: [5, 1], cdd: [0, 50] },
      view: { lon: 200, lat: 120 },
    },
    ctx,
  );
  assert.deepEqual(
    r.globes.slice(0, 3).map((g) => [g.selection, g.year]),
    [
      [{ scenario: 'ssp245', model: 'CanESM5' }, 1950],
      [{ scenario: 'ssp585' }, 2050],
      [{ scenario: 'ssp245' }, 2000],
    ],
  );
  assert.equal(r.globes.length, 6);
  assert.deepEqual([r.focus, r.selected], [0, [1]]);
  assert.deepEqual([r.metric, r.stipple, r.stippleSize, r.columnMultiplier], ['pr', 'agreement', 6, 3]);
  assert.deepEqual([r.colormap.id, r.columnColormap, r.imports], ['viridis', null, []]);
  assert.deepEqual(r.ranges, { cdd: [0, 50] });
  assert.equal(r.background, null);
  assert.equal(r.blackCoastlines, false);
  assert.deepEqual(r.view, { lon: -160, lat: 90, zoom: 1 });
  assert.equal(r.warnings.length, 9, r.warnings.join('\n'));
  assert.ok(r.warnings.includes('Colormap "no-such-map" is not imported.'), r.warnings.join('\n'));
  assert.throws(() => restore({ colormaps: [] }, ctx), /Not a Hydroviewer view/);
});

test('a detached globe keeps its own look, checked like the shared one', () => {
  // Fails if a globe's own look is lost or bent on the way through a file, if globes without one gain one (they
  // follow the shared look), or if an unusable part of a globe's look is applied instead of falling back to the
  // shared look's with a warning.
  // The shared look differs from the defaults, so a fallback to the defaults instead of the shared look shows.
  const own = { colormap: viridis, reverse: true, columnColormap: null, columnsByStatistic: true, stipple: '', thresholds: { 'pr/spread': 1 }, ranges: { pr: [2, 6] as [number, number] }, columnRanges: {} };
  const state = {
    ...defaults,
    colormap: builtIn[1],
    stipple: 'agreement',
    globes: [
      { id: 0, selection: { scenario: 'ssp245' }, year: 2025 },
      { id: 1, selection: { scenario: 'ssp245' }, year: 2025, look: own },
    ],
    focus: 1,
    selected: [],
  };
  const r = restore(JSON.parse(JSON.stringify(save(state, ctx.view))), ctx);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.globes[0].look, undefined);
  assert.deepEqual({ ...r.globes[1].look, colormap: r.globes[1].look!.colormap.id }, { ...own, colormap: 'viridis' });
  const saved = JSON.parse(JSON.stringify(save(state, ctx.view)));
  saved.globes[1].look = { ...saved.globes[1].look, colormap: 'no-such-map', stipple: 'tas-spread' };
  const bad = restore(saved, ctx);
  assert.deepEqual([bad.globes[1].look!.colormap.id, bad.globes[1].look!.stipple], ['cool/17b', 'agreement']);
  assert.deepEqual(bad.warnings, ['Colormap "no-such-map" is not imported.']);
});
