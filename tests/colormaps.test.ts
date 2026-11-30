// src/assets/colormaps: the built-in maps (viridis, magma and Francesca Samsel's, converted once from her ParaView
// XML and text files). Run: docker compose run --rm --no-deps web npm test
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parseColorMoves } from '../src/data/colormoves.ts';
import { bakeLut, LUT_SIZE, reversed } from '../src/viewports/colormaps.ts';

const dir = new URL('../src/assets/colormaps/', import.meta.url);
const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json'));

test('every built-in colormap file holds one clean map spanning 0 to 1', () => {
  // Fails if a file added to the folder would ship broken: unparsable, a warning the user would never see (opacity,
  // an unknown colour space, indexed lookup), or points that stop short of either end, so the colour bar's ends
  // would repeat the last colour instead of the map's own.
  assert.ok(files.length >= 49, `only ${files.length} files`);
  for (const f of files) {
    const { maps, warnings } = parseColorMoves(readFileSync(new URL(f, dir), 'utf8'));
    assert.equal(maps.length, 1, f);
    assert.deepEqual(warnings, [], f);
    const xs = maps[0].points.map((p) => p.x);
    assert.deepEqual([xs[0], xs.at(-1)], [0, 1], f);
  }
});

test('a reversed map is the original mirrored, hard steps included', () => {
  // Fails if reversing mirrors the positions but not the order of points that share one (a discrete map's steps
  // would then each show a sliver of the wrong colour), or shifts the map, so the reversed colour bar and globe
  // would not be the original read from the other end. Entries exactly on a step may fall either side.
  for (const f of ['viridis.json', 'discrete/4DisBlGr1.json', 'discrete/7forT.json']) {
    const map = parseColorMoves(readFileSync(new URL(f, dir), 'utf8')).maps[0];
    const [a, b] = [bakeLut(map), bakeLut(reversed(map))];
    let off = 0;
    for (let i = 0; i < LUT_SIZE; i++) {
      const j = LUT_SIZE - 1 - i;
      if ([0, 1, 2].some((k) => Math.abs(a[i * 4 + k] - b[j * 4 + k]) > 1)) off++;
    }
    assert.ok(off <= map.points.length, `${f}: ${off} entries differ`);
  }
});
