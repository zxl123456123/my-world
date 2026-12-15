// Streets and rooms use metres. The farm keeps its original tile coordinates.
// Door points are the two ends of a threshold. The farm has an extra shortcut home.
const point = (x, z) => ({ x, z });
const roomDoor = point(9, 1.1);
export const DOORS = {
  street: { shop: point(-9, -2.4), home: point(0, -2.4), neighbor: point(9, -2.4), farm: point(8.6, 5.5) },
  farm: { street: point(20.5, 29.5), home: point(19, 29.5) },
  shop: { street: roomDoor },
  home: { street: roomDoor },
  neighbor: { street: roomDoor },
};

export const SPOTS = {
  street: point(-3, 1.3), farm: DOORS.farm.street,
  shop: point(4.1, 4.75), home: point(5.25, 5.35), neighbor: point(4.4, 4.75),
};

const room = { minX: 0.55, maxX: 9.45, minZ: 0.6, maxZ: 7.45 };
export const BOUNDS = {
  street: { minX: -13, maxX: 13, minZ: -2.9, maxZ: 6.1 },
  farm: { minX: 17, maxX: 22, minZ: 29, maxZ: 30 },
  shop: room, home: room, neighbor: room,
};

// Footprints include clearance for the avatar. Corners and edges are walkable.
const block = (x, z, w, d) => ({ x, z, w, d });
const walls = [
  block(3.85, 0, 7.7, 2.3),   // dresser, fireplace, plant
  block(0, 4.3, 2.3, 6.8),    // shelving and window seat
];
export const BLOCKS = {
  street: [
    block(-4.5, -2.35, 4.4, 2.6), block(4.5, -2.35, 4.4, 2.6),
    block(-12.5, -2.35, 3.1, 2.6), block(12.5, -2.35, 3.1, 2.6),
    block(-7.9, 5.7, 6.2, 3), block(0.2, 5.95, 4.6, 4.1), block(5, 5.35, 3.5, 2.2),
    block(11.5, 5.35, 3.5, 2.2),
  ],
  farm: [],
  shop: [
    ...walls, block(3.55, 2.4, 4.8, 3.35),    // counter and staff area
    block(2.5, 7.2, 3.9, 2), block(8.85, 6.25, 2.3, 3.1),
  ],
  home: [
    ...walls, block(4.75, 3.7, 3.1, 2.55),   // table
    block(2.35, 7.1, 3.55, 2.1),             // daybed
    block(9, 5.9, 2, 3.9),
  ],
  neighbor: [
    ...walls, block(3.5, 2.6, 4, 3.2),        // writing desk and postman
    block(2.15, 7.2, 3.4, 2), block(8.9, 5.7, 2.2, 3.9),
  ],
};

export function walkable(zone, p) {
  if (!Object.hasOwn(BOUNDS, zone) || !Number.isFinite(p?.x) || !Number.isFinite(p?.z)) return false;
  const { minX, maxX, minZ, maxZ } = BOUNDS[zone];
  return p.x >= minX && p.x <= maxX && p.z >= minZ && p.z <= maxZ &&
    BLOCKS[zone].every(b => Math.abs(p.x - b.x) >= b.w / 2 - 1e-8 || Math.abs(p.z - b.z) >= b.d / 2 - 1e-8);
}

// Clip the whole segment against each open rectangle, including very short moves at a corner.
function clear(zone, a, b) {
  return BLOCKS[zone].every(rect => {
    let enter = 0;
    let leave = 1;
    for (const axis of ['x', 'z']) {
      const half = (axis === 'x' ? rect.w : rect.d) / 2 - 1e-8;
      const c = rect[axis] - a[axis];
      const d = b[axis] - a[axis];
      if (!d) {
        if (Math.abs(c) >= half) return true;
        continue;
      }
      const u = (c - half) / d;
      const v = (c + half) / d;
      enter = Math.max(enter, Math.min(u, v));
      leave = Math.min(leave, Math.max(u, v));
    }
    return enter >= leave;
  });
}

const corners = {};
for (const [zone, rects] of Object.entries(BLOCKS)) {
  const nodes = [];
  for (const b of rects) {
    for (const dx of [-b.w / 2, b.w / 2]) for (const dz of [-b.d / 2, b.d / 2]) {
      const p = point(b.x + dx, b.z + dz);
      if (walkable(zone, p)) nodes.push(p);
    }
  }
  corners[zone] = nodes;
}

// Shortest path on the small visibility graph. Return fresh points only, never a reference to state.
export function findRoute(zone, from, to) {
  if (!walkable(zone, from) || !walkable(zone, to)) return null;
  const start = point(from.x, from.z);
  const end = point(to.x, to.z);
  if (clear(zone, start, end)) return [start, end];
  const nodes = [start, end, ...corners[zone]];
  const costs = nodes.map(() => Infinity);
  const prev = [];
  const done = new Set();
  costs[0] = 0;
  for (;;) {
    let i = -1;
    for (let j = 0; j < nodes.length; j++) {
      if (!done.has(j) && costs[j] < (i < 0 ? Infinity : costs[i])) i = j;
    }
    if (i < 0) return null;
    if (i === 1) {
      const path = [];
      for (; i !== undefined; i = prev[i]) path.push({ ...nodes[i] });
      return path.reverse();
    }
    done.add(i);
    for (let j = 0; j < nodes.length; j++) {
      if (done.has(j)) continue;
      const dx = nodes[j].x - nodes[i].x;
      const dz = nodes[j].z - nodes[i].z;
      const cost = costs[i] + Math.sqrt(dx * dx + dz * dz);
      if (cost < costs[j] && clear(zone, nodes[i], nodes[j])) {
        costs[j] = cost;
        prev[j] = i;
      }
    }
  }
}
