import test from 'node:test';
import assert from 'node:assert/strict';
import { BOUNDS, DOORS, SPOTS, findRoute, walkable } from '../shared/rules/life/map.js';
import { routeTo, positionAt } from '../shared/rules/life/index.js';

// A walk can be interrupted on any edge of a footprint. Every legal position
// must still have a way back to each exit as well as the interaction point.
for (const [zone, bounds] of Object.entries(BOUNDS)) {
  test('life map: reachable doors and collision-free paths in ' + zone, () => {
    const goals = [...Object.values(DOORS[zone]), SPOTS[zone]];
    for (const p of goals) assert.ok(walkable(zone, p));
    for (let x = bounds.minX; x <= bounds.maxX; x += 0.25) {
      for (let z = bounds.minZ; z <= bounds.maxZ; z += 0.25) {
        const start = { x, z };
        if (!walkable(zone, start)) {
          assert.equal(findRoute(zone, start, goals[0]), null);
          assert.equal(findRoute(zone, goals[0], start), null);
          continue;
        }
        for (const goal of goals) {
          const route = routeTo({ zone, ...start }, 1000, goal);
          assert.ok(route, 'unreachable from ' + x + ', ' + z);
          assert.deepEqual(route.points[0], start);
          assert.deepEqual(route.points.at(-1), goal);
          for (let t = route.startAt; t < route.arriveAt; t += 40) {
            const p = positionAt({ route }, t);
            assert.ok(walkable(zone, p), 'blocked at ' + p.x + ', ' + p.z);
          }
        }
      }
    }
  });
}

test('life map: invalid coordinates, walls, shop counter and bed reject both endpoints', () => {
  const bad = [{ x: NaN, z: 0 }, { x: 1, z: Infinity }, { x: '0', z: 1 }, { x: 0, z: -40 }];
  for (const p of bad) assert.equal(findRoute('street', p, SPOTS.street), null);
  for (const [zone, p] of [['home', { x: 0.55, z: 0.6 }], ['shop', { x: 4, z: 3.2 }], ['home', { x: 2.4, z: 7 }]]) {
    assert.equal(findRoute(zone, p, SPOTS[zone]), null);
    assert.equal(findRoute(zone, SPOTS[zone], p), null);
  }
});
