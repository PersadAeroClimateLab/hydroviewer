// src/state/history.ts: what an undo step holds, how far back it goes, and what its tooltip says.
// Run: docker compose run --rm --no-deps web npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import { describe, empty, key, record, redo, undo, type Entry } from '../src/state/history.ts';

const map = (id: string) => ({ id, name: id, space: 'lab' as const, points: [] });
const globe = (id: number, year = 2000) => ({ id, selection: { scenario: 'ssp245' }, node: 'n', year });
const entry = (over: Partial<Entry> = {}): Entry => ({
  metric: 'pr',
  colormap: map('viridis'),
  reverse: false,
  background: null,
  blackCoastlines: false,
  columnColormap: null,
  columnsByStatistic: false,
  stipple: 'spread',
  stippleSize: 2.5,
  columnScale: 0.08,
  columnMultiplier: 1,
  thresholds: {},
  ranges: {},
  columnRanges: {},
  globes: [globe(0)],
  focus: 0,
  selected: [],
  ...over,
});

test('undo goes back step by step, redo forward, and a new change drops what was undone', () => {
  // Fails if undo and redo do not mirror each other (a step lost or repeated), or if redo survives a new change
  // (it would jump to a state that no longer follows from the one shown).
  const [a, b, c] = [entry(), entry({ metric: 'rx1day' }), entry({ metric: 'cdd' })];
  let h = record(record(empty(), a), b); // a -> b -> c, c shown
  const back = undo(h, c)!;
  assert.equal(back.state, b);
  const back2 = undo(back.history, b)!;
  assert.equal(back2.state, a);
  assert.equal(undo(back2.history, a), undefined);
  const fwd = redo(back2.history, a)!;
  assert.equal(fwd.state, b);
  assert.equal(redo(redo(fwd.history, b)!.history, c), undefined);
  h = record(back.history, b); // undone to b, then a new change
  assert.deepEqual(h.future, []);
});

test('at most the limit of steps is kept, the oldest dropped', () => {
  // Fails if the history grows without bound or drops the newest steps instead of the oldest.
  let h = empty();
  for (let i = 0; i < 60; i++) h = record(h, entry({ stippleSize: i }), 50);
  assert.equal(h.past.length, 50);
  assert.equal(h.past[0].stippleSize, 10);
  assert.equal(h.past.at(-1)!.stippleSize, 59);
});

test('a globe finishing its load is not a change; colormaps compare by id', () => {
  // Fails if a node arriving after a pick counts as a step of its own (undo would seem to do nothing), or if a
  // colormap with the same id but another object instance counts as changed.
  const a = entry();
  assert.equal(key(entry({ globes: [{ ...globe(0), node: 'other' }], colormap: { ...map('viridis') } })), key(a));
  assert.notEqual(key(entry({ colormap: map('magma') })), key(a));
});

test('the tooltip names the change', () => {
  // Fails if a step is described by something it did not change, or a globe added reads as a pick or selection change.
  const a = entry();
  assert.equal(describe(a, entry({ colormap: map('magma') })), 'colormap');
  assert.equal(describe(a, entry({ globes: [globe(0, 2050)] })), 'year');
  assert.equal(describe(a, entry({ globes: [globe(0), globe(1)], focus: 1 })), 'adding a globe');
  assert.equal(describe(a, entry({ ranges: { pr: [0, 5] }, background: '#000000' })), 'background and color range');
  assert.equal(describe(a, entry({ blackCoastlines: true })), 'coastlines');
  assert.equal(describe(a, entry({ columnsByStatistic: true })), 'column colors');
  assert.equal(describe(a, entry({ metric: 'cdd', stipple: '', stippleSize: 4 })), '3 changes');
  assert.equal(describe(entry({ globes: [globe(0), globe(1)] }), entry({ globes: [globe(0), globe(1)], focus: 1, selected: [1] })), 'selection');
});
