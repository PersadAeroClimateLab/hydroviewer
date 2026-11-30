// src/assets/colormaps: the built-in maps (viridis, magma and Francesca Samsel's, converted once from her ParaView
// XML and text files). Run: docker compose run --rm --no-deps web npm test
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parseColorMoves } from '../src/data/colormoves.ts';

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
