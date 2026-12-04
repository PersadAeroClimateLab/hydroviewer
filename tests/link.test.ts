// src/state/link.ts: saved views as link fragments, and the promise that a released link version keeps opening.
// Run: docker compose run --rm --no-deps web npm test
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { COLORMAPS, decodeLink, encodeLink } from '../src/state/link.ts';
import type { SavedView } from '../src/state/snapshot.ts';

const view: SavedView = {
  format: 'hydroviewer-view',
  version: 1,
  dataset: 'CMIP6 · AWS',
  globes: [{ scenario: 'ssp245', year: 2025 }, { scenario: 'ssp585', model: 'CanESM5', member: 'r1i1p1f1', year: 2100 }],
  focus: 1,
  selected: [0, 1],
  metric: 'cdd',
  colormap: 'structured/DivBgrayYellowmud',
  reverse: true,
  background: null,
  blackCoastlines: false,
  columnsByStatistic: false,
  columnColormap: { name: 'Mine', space: 'lab', points: [[0, 0, 0, 0], [1, 1, 1, 1]] },
  stipple: 'agreement',
  stippleSize: 1.5,
  columnScale: 0.12345678,
  columnMultiplier: 3,
  thresholds: { 'cdd/spread': 6.3750000000000036 },
  ranges: { cdd: [0.42000000000000004, 210.75] },
  columnRanges: {},
  view: { lon: -97.25391740023417, lat: 31.118450028763245, zoom: 1.7834216690063477 },
  spin: false,
};
// What that view is after a link: rounded, the imported map by name only, no dataset.
const opened = {
  ...view,
  dataset: undefined,
  columnColormap: 'import:Mine',
  columnScale: 0.1235,
  thresholds: { 'cdd/spread': 6.375 },
  ranges: { cdd: [0.42, 210.8] },
  view: { lon: -97.25, lat: 31.12, zoom: 1.783 },
};
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

test('a link opens the view it was made from, rounded, its imported colormap by name', async () => {
  // Fails if encoding or decoding loses or bends a field (a globe's pick or year, a setting, the view), rounds more
  // than to 0.01° and 4 significant digits, carries an imported map's points (links leave them out by decision), or
  // if leaving defaults out stops working (the default view would no longer be a few dozen characters).
  assert.deepEqual(plain(await decodeLink(await encodeLink(view))), plain(opened));
  const start = { ...view, globes: [view.globes[0]], focus: 0, selected: [], metric: 'pr', colormap: 'viridis', reverse: false,
    columnColormap: null, stipple: 'spread', stippleSize: 2.5, columnScale: 0.08, columnMultiplier: 1, thresholds: {}, ranges: {},
    view: { lon: 15, lat: 12, zoom: 1 }, spin: true };
  assert.ok((await encodeLink(start)).length < 40);
  // The background (field 16, appended after the first links were made) travels too.
  assert.equal((await decodeLink(await encodeLink({ ...view, background: '#1a2b3c' })))!.background, '#1a2b3c');
  // So do black coastlines (field 18, appended 2026-12-04).
  assert.equal((await decodeLink(await encodeLink({ ...view, blackCoastlines: true })))!.blackCoastlines, true);
  // And columns colored by the statistic (field 19, appended 2026-12-04).
  assert.equal((await decodeLink(await encodeLink({ ...view, columnsByStatistic: true })))!.columnsByStatistic, true);
});

test('version 1 links keep opening as they did (frozen schema)', async () => {
  // Fails if a change to link.ts alters what an existing version 1 link means: a field moved or reinterpreted, a
  // default changed (the second link leaves them all out), or the colormap list reordered or edited (old links would
  // then show another map, with no warning). Such a change needs a new version; the colormap list may only grow at
  // its end (keep this hash for its first 49 entries). Both links predate fields 16 (background), 18 (black
  // coastlines) and 19 (columns by statistic): they get their defaults.
  const v1 =
    'v1=Jc0xC8IwFATg__Lm85mXNDZ2FcdOjiFDsVEKNYa0TtL_Lqlww_HBcd57WpasG0ugPVppG7CrdVUvQ7re-tqKTJLlIQQtSoUAgVeQALqPI8E4CGh65XdZu35KkUDDs8T4imklCFsoFm0sDL51clxyicNI3YlNa7c_UucVN7pesAsb0mee4Q_nlrWFERYN4daZABV-';
  assert.deepEqual(plain(await decodeLink(`#${v1}`)), plain(opened));
  // The default view leaves every default out, so this pins the defaults.
  assert.deepEqual(plain(await decodeLink('v1=i46OViouLjAyMVXSUQIjIwMj09jYWAA')), {
    format: 'hydroviewer-view', version: 1, globes: [{ scenario: 'ssp245', year: 2025 }], focus: 0, selected: [], metric: 'pr',
    colormap: 'viridis', reverse: false, columnColormap: null, stipple: 'spread', stippleSize: 2.5, columnScale: 0.08,
    columnMultiplier: 1, thresholds: {}, ranges: {}, columnRanges: {}, view: { lon: 15, lat: 12, zoom: 1 }, spin: true,
    background: null, blackCoastlines: false, columnsByStatistic: false,
  });
  const pinned = createHash('sha256').update(JSON.stringify(COLORMAPS.slice(0, 49))).digest('hex');
  assert.equal(pinned, 'b94841e77bc46bce5f7597ff1e5f38770ab9e53840d5aabf95405b52356fdde0');
});

test("a detached globe's look travels in field 17, and links without one are as before", async () => {
  // Fails if a globe's own look is lost or bent in a link, if globes without one gain one, or if field 17 changed
  // the links of views without detached globes (they must stay byte for byte what version 1 wrote before it). A look
  // entry without its ninth value (columns by statistic, appended 2026-12-04) means off.
  assert.equal(
    await encodeLink(view),
    'v1=Jc0xC8IwFATg__Lm85mXNDZ2FcdOjiFDsVEKNYa0TtL_Lqlww_HBcd57WpasG0ugPVppG7CrdVUvQ7re-tqKTJLlIQQtSoUAgVeQALqPI8E4CGh65XdZu35KkUDDs8T4imklCFsoFm0sDL51clxyicNI3YlNa7c_UucVN7pesAsb0mee4Q_nlrWFERYN4daZABV-',
  );
  const look = { colormap: 'magma', reverse: false, columnColormap: 'cool/17b', columnsByStatistic: false, stipple: '', thresholds: {}, ranges: { cdd: [10.123456, 99] as [number, number] }, columnRanges: {} };
  const detached = { ...view, globes: [view.globes[0], { ...view.globes[1], look }] };
  const back = plain(await decodeLink(await encodeLink(detached)));
  assert.equal(back.globes[0].look, undefined);
  assert.deepEqual(back.globes[1].look, { ...look, ranges: { cdd: [10.12, 99] } });
  const byStatistic = { ...view, globes: [view.globes[0], { ...view.globes[1], look: { ...look, columnsByStatistic: true } }] };
  assert.equal(plain(await decodeLink(await encodeLink(byStatistic))).globes[1].look.columnsByStatistic, true);
});

test('a fragment that is not a view, from a newer version or damaged is told apart', async () => {
  // Fails if an ordinary fragment is taken for a view, or a bad link breaks the page or is misreported (the page
  // shows these messages as they are).
  assert.equal(await decodeLink(''), undefined);
  assert.equal(await decodeLink('#section-2'), undefined);
  await assert.rejects(decodeLink('#v9=abc'), /newer Hydroviewer/);
  await assert.rejects(decodeLink('#v1=abc'), /damaged or incomplete/);
});

test('every built-in colormap has its place in the link list', () => {
  // Fails if a map was added to src/assets/colormaps without appending its id to COLORMAPS in link.ts. Its links
  // would still open (by id), only longer; append it at the end, never in between.
  const dir = new URL('../src/assets/colormaps/', import.meta.url);
  const ids = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
  assert.deepEqual(ids.filter((id) => !COLORMAPS.includes(id)), []);
});
