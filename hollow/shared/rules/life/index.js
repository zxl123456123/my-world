// One clock and one position for the player and the scheduler. The same route
// sampler drives rendering, interruption, browser refresh and journal replay.
import { hash32 } from '../rng.js';
import { DOORS, SPOTS, findRoute } from './map.js';

export const LIFE_VERSION = 1;
export const IDLE_MS = 30_000;
export const SLOT_MS = 30 * 60_000;
const DAY = 48 * SLOT_MS;
const OFFSET = 8 * 3_600_000; // The town follows UTC+8, independent of the farm calendar.
const HISTORY = 2 * DAY;
const KIND = { street: 'flower', home: 'tea', neighbor: 'stamp', shop: 'recipe' };
const dayStart = (at) => Math.floor((at + OFFSET) / DAY) * DAY - OFFSET;
const distance = (a, b) => {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
};
const point = ({ x, z }) => ({ x: x || 0, z: z || 0 });

export function createLife(seed, now) {
  return {
    version: LIFE_VERSION, bornAt: now, zone: 'street', ...point(DOORS.street.home),
    route: null, goal: null, control: 0, manualUntil: 0,
    nextAt: Math.ceil((now + IDLE_MS) / SLOT_MS) * SLOT_MS,
    preference: hash32(seed, 'town') % 4,
    snack: false, friendSince: null, postcard: null, keepsake: null,
    events: [], readAt: 0, recentIds: [],
  };
}

/** Both residents stay in to welcome a new arrival. Each takes an hour off later. */
export function present(life, zone, now) {
  if (zone !== 'shop' && zone !== 'neighbor') return false;
  if (now < life.bornAt + 6 * SLOT_MS) return true;
  const hour = Math.floor((now - dayStart(now)) / 3_600_000);
  return hour !== (zone === 'shop' ? 0 : 1);
}

function length(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

export function positionAt(life, now) {
  if (!life.route) return point(life);
  const { points, startAt, arriveAt } = life.route;
  if (now <= startAt) return point(points[0]);
  if (now >= arriveAt) return point(points.at(-1));
  let left = length(points) * (now - startAt) / (arriveAt - startAt);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const d = distance(a, b);
    if (d > left) return point({ x: a.x + (b.x - a.x) * left / d, z: a.z + (b.z - a.z) * left / d });
    left -= d;
  }
  return point(points.at(-1));
}

export function routeTo(life, now, to, dest = null, auto = false) {
  const path = findRoute(life.zone, positionAt(life, now), point(to));
  if (!path) return null;
  const points = path.map(point);
  const ms = Math.max(150, Math.ceil(length(points) * (auto ? 550 : 275)));
  return { points, startAt: now, arriveAt: now + ms, dest, auto };
}

/** A farm walk is rendered locally. Its only saved position is the porch. */
export function enter(life, dest) {
  const entry = DOORS[dest][life.zone] ?? DOORS[dest].street;
  Object.assign(life, point(entry), { zone: dest });
}

export function remember(life, kind, at, auto) {
  const event = { id: kind + '-' + at, kind, at, zone: life.zone, auto };
  life.events.push(event);
  if (auto) life.keepsake = event;
  if (kind === 'share') life.postcard = event;
}

function choose(life, seed, at) {
  // The last departure of a town day always ends at the tea table. No other
  // departure depends on older events or on how often the page was opened.
  if (at + SLOT_MS === dayStart(at) + DAY) return 'home';
  const choices = ['street', 'shop', 'neighbor', 'home'];
  choices.push(choices[life.preference]);
  const available = choices.filter((z) => z !== life.zone && (z === 'home' || z === 'street' || present(life, z, at)));
  return available[hash32(seed, 'outing', at) % available.length];
}

function depart(life, at) {
  const dest = life.zone === life.goal ? null : life.zone === 'street' ? life.goal : 'street';
  const target = dest ? DOORS[life.zone][dest] : SPOTS[life.zone];
  life.route = routeTo(life, at, target, dest, true);
  if (!life.route) throw new Error('town route unavailable: ' + life.zone + ' -> ' + life.goal);
}

function arrive(life) {
  const { arriveAt: at, points, dest, auto } = life.route;
  life.route = null;
  Object.assign(life, point(points.at(-1)));
  if (dest) enter(life, dest);
  if (!auto) return;
  if (dest) return depart(life, at);
  // Arrival is the only point at which an outing changes the house. A
  // resident must still be there, even if the trip crossed a closing time.
  if (life.zone === 'home' || life.zone === 'street' || present(life, life.zone, at)) {
    remember(life, KIND[life.zone], at, true);
  }
  life.goal = null;
}

export function nextLifeAt(life) {
  if (!life) return Infinity;
  return Math.min(life.route?.arriveAt ?? Infinity, life.manualUntil || Infinity,
    life.nextAt, life.events.length ? life.events[0].at + HISTORY : Infinity);
}

/** Resolve all already due transitions in a single transaction. */
export function advanceLife(saved, seed, now) {
  const life = structuredClone(saved);
  const keepFrom = dayStart(now - HISTORY);
  for (let at = nextLifeAt(life); at <= now; at = nextLifeAt(life)) {
    while (life.events.length && life.events[0].at + HISTORY <= at) life.events.shift();
    if (life.route?.arriveAt === at) {
      arrive(life);
      life.control = Math.max(at, life.control + 1);
    }
    if (life.manualUntil === at) {
      life.manualUntil = 0;
      life.control = Math.max(at, life.control + 1);
    }
    if (life.nextAt !== at) continue;
    life.nextAt += SLOT_MS;
    if (life.route || life.manualUntil) continue;
    // Manual routes and their grace period are settled first. Skip only at
    // midnight in the canonical end-of-day position. The retained window is
    // then simulated normally, including the first outing of that day.
    if (at < keepFrom && at === dayStart(at) && life.zone === 'home' && distance(life, SPOTS.home) === 0) {
      life.nextAt = keepFrom;
      life.events = [];
      continue;
    }
    life.goal = choose(life, seed, at);
    depart(life, at);
    life.control = Math.max(at, life.control + 1);
  }
  return life;
}
