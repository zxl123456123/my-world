import { LIFE_VERSION, IDLE_MS, SLOT_MS, routeTo } from './index.js';
import { DOORS, SPOTS, walkable } from './map.js';

const exact = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const count = (v) => Number.isSafeInteger(v) && v >= 0;
const samePoint = (a, b) => a.x === b.x && a.z === b.z;
const destinations = { flower: 'street', recipe: 'shop', stamp: 'neighbor', tea: 'home' };
const events = { ...destinations, sample: 'shop', share: 'neighbor', greet: 'neighbor' };
const fields = ['version', 'bornAt', 'zone', 'x', 'z', 'route', 'goal', 'control', 'manualUntil',
  'nextAt', 'preference', 'snack', 'friendSince', 'postcard', 'keepsake', 'events', 'readAt', 'recentIds'];

function validEvent(e, bornAt) {
  return exact(e, ['id', 'kind', 'at', 'zone', 'auto']) && count(e.at) && e.at >= bornAt &&
    typeof e.kind === 'string' && Object.hasOwn(events, e.kind) && events[e.kind] === e.zone &&
    e.id === e.kind + '-' + e.at && e.auto === Object.hasOwn(destinations, e.kind);
}

function validRoute(l) {
  const r = l.route;
  if (r === null) return l.goal === null;
  if (!exact(r, ['startAt', 'arriveAt', 'points', 'auto', 'dest']) ||
      !count(r.startAt) || r.startAt < l.bornAt || !count(r.arriveAt) || r.arriveAt <= r.startAt ||
      !Array.isArray(r.points) || r.points.length < 2 || r.points.length > 64 ||
      !r.points.every((p) => exact(p, ['x', 'z']) && walkable(l.zone, p)) || !samePoint(l, r.points[0])) return false;
  if (r.auto === true) {
    if (l.manualUntil !== 0 || !['home', 'street', 'shop', 'neighbor'].includes(l.goal)) return false;
    const door = l.zone === l.goal ? null : l.zone === 'street' ? l.goal : 'street';
    if (r.dest !== door || (!door && !samePoint(SPOTS[l.zone], r.points.at(-1)))) return false;
  } else if (r.auto !== false || l.goal !== null || l.manualUntil !== r.arriveAt + IDLE_MS || l.zone === 'farm') return false;
  const end = r.points.at(-1);
  if (r.dest !== null && (typeof r.dest !== 'string' || !Object.hasOwn(DOORS[l.zone], r.dest) ||
      !samePoint(DOORS[l.zone][r.dest], end))) return false;
  const expected = routeTo({ ...l, route: null }, r.startAt, end, r.dest, r.auto);
  return expected && expected.arriveAt === r.arriveAt && expected.points.length === r.points.length &&
    expected.points.every((p, i) => samePoint(p, r.points[i]));
}

export function validLife(l) {
  return exact(l, fields) && l.version === LIFE_VERSION && count(l.bornAt) &&
    typeof l.zone === 'string' && walkable(l.zone, l) && (l.zone !== 'farm' || samePoint(l, SPOTS.farm)) && validRoute(l) &&
    count(l.control) && count(l.manualUntil) && count(l.nextAt) && l.nextAt > l.bornAt && l.nextAt % SLOT_MS === 0 &&
    count(l.preference) && l.preference < 4 && typeof l.snack === 'boolean' &&
    (l.friendSince === null || count(l.friendSince) && l.friendSince >= l.bornAt) &&
    (l.postcard === null || (!l.snack && validEvent(l.postcard, l.bornAt) && l.postcard.kind === 'share' &&
      l.friendSince !== null && l.friendSince <= l.postcard.at)) &&
    (l.keepsake === null || validEvent(l.keepsake, l.bornAt) && l.keepsake.auto) &&
    Array.isArray(l.events) && l.events.length <= 102 &&
    l.events.every((e, i) => validEvent(e, l.bornAt) && (!i || e.at >= l.events[i - 1].at)) &&
    new Set(l.events.map((e) => e.id)).size === l.events.length &&
    count(l.readAt) && Array.isArray(l.recentIds) && l.recentIds.length <= 32 &&
    l.recentIds.every((id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id)) &&
    new Set(l.recentIds).size === l.recentIds.length;
}
