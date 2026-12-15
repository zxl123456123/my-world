import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../server/engine.js';
import { ServerClock } from '../server/clock.js';
import { migrate } from '../server/migrations.js';
import { createFarm, validateState } from '../shared/rules/state.js';
import { dueSystemActions, nextSystemDueAt } from '../shared/rules/system.js';
import { advanceLife, createLife, IDLE_MS, nextLifeAt, positionAt, present, SLOT_MS } from '../shared/rules/life/index.js';
import { DOORS, SPOTS, walkable } from '../shared/rules/life/map.js';
import { ERR } from '../shared/net/protocol.js';

const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 15, 2, 15); // 10:15 town time
const FIRST = 'windowa';
const SECOND = 'windowb';
const quiet = { error() {}, warn() {} };

function town(start = START, seed = 42) {
  let time = start;
  const server = { clients: {}, auth: {}, clock: {} };
  const state = createFarm(seed, time, 'Asia/Shanghai');
  const clock = new ServerClock(server.clock, { wall: () => time, log: quiet });
  const lines = [];
  const deltas = [];
  const journal = { append: (line) => lines.push(structuredClone(line)) };
  const engine = new Engine({ state, server, clock, journal, onDelta: (d) => deltas.push(d), log: quiet });
  const life = () => state.farm.life;
  const join = () => {
    assert.ok(engine.system('_join', { pid: 'p1', name: '花生' }).ok);
    for (const cid of [FIRST, SECOND]) engine.client(cid, 'p1', time);
  };
  const act = (op, extra = {}, cid = FIRST, at = clock.now()) => {
    const seq = server.clients[cid].lastSeq + 1;
    const args = { op, control: life().control, id: cid + '_' + seq, ...extra };
    return engine.act({ pid: 'p1', cid }, { type: 'life', seq, args, at });
  };
  const tick = (at) => {
    time = at;
    engine.runDue();
    assert.equal(engine.stuck.size, 0);
    assert.ok(nextSystemDueAt(state, clock.now()) > clock.now());
    assert.deepEqual(validateState(state), []);
  };
  const arrive = () => tick(life().route.arriveAt);
  const door = (dest) => {
    assert.equal(act('door', { dest }), null);
    if (life().route) arrive();
    assert.equal(life().zone, dest);
  };
  const approach = () => {
    assert.equal(act('walk', SPOTS[life().zone]), null);
    arrive();
  };
  return { state, life, engine, clock, lines, deltas, join, act, tick, arrive, door, approach };
}

test('no calendar before a claim, then zero-input life catches up in one _life transaction', () => {
  const t = town();
  assert.equal(t.life(), null);
  assert.ok(!dueSystemActions(t.state, START + DAY).some((a) => a.type === '_life'));
  t.join();
  assert.equal(t.life().zone, 'street');
  assert.deepEqual(positionAt(t.life(), START), DOORS.street.home);
  const { wallet, inventory } = structuredClone(t.state.farm);
  t.tick(START + 6 * SLOT_MS);
  assert.equal(t.lines.filter((line) => line.type === '_life').length, 1);
  assert.ok(t.life().events.length >= 5);
  assert.deepEqual(t.life().keepsake, t.life().events.at(-1));
  assert.ok(t.life().events.every((event) => event.auto));
  assert.deepEqual(t.state.farm.wallet, wallet);
  assert.deepEqual(t.state.farm.inventory, inventory);
  const saved = structuredClone(t.life());
  assert.equal(t.engine.runDue(), 0);
  t.tick(t.clock.now() - 120_000);
  assert.deepEqual(t.life(), saved);
});

test('rerouting and concurrent clients use current feet, not an abandoned target', () => {
  const t = town();
  t.join();
  assert.equal(t.act('door', { dest: 'shop' }), null);
  const old = t.life();
  const halfway = Math.floor((START + old.route.arriveAt) / 2);
  t.tick(halfway);
  assert.equal(t.act('door', { dest: 'neighbor', control: 0 }, SECOND).code, ERR.ALREADY_DONE);
  assert.equal(t.act('door', { dest: 'neighbor', id: old.recentIds.at(-1) }, SECOND).code, ERR.ALREADY_DONE);
  assert.equal(t.act('door', { dest: 'neighbor' }, SECOND), null);
  assert.deepEqual(t.life().route.points[0], positionAt(old, halfway));
  for (let i = 0; i <= 100; i++) {
    const now = halfway + (t.life().route.arriveAt - halfway) * i / 100;
    assert.ok(walkable('street', positionAt(t.life(), now)));
  }
  t.tick(old.route.arriveAt);
  assert.equal(t.life().zone, 'street');
  t.arrive();
  assert.equal(t.life().zone, 'neighbor');
  assert.equal(t.act('door', { dest: 'shop' }).code, ERR.BLOCKED);
  assert.equal(t.act('sample').code, ERR.NOT_READY);
  assert.equal(t.act('walk', { x: 3.5, z: 2.6 }).code, ERR.BLOCKED);
  assert.equal(t.act('walk', { x: Infinity, z: 1 }).code, ERR.BAD_ARGS);
  assert.equal(t.act('walk', { ...SPOTS.neighbor, at: 1 }).code, ERR.BAD_ARGS);
  t.approach();
  assert.equal(t.act('share').code, ERR.NO_ITEMS);
  assert.equal(t.act('greet'), null);
  const since = t.life().friendSince;
  assert.ok(since > START);
  assert.equal(t.act('greet'), null);
  assert.equal(t.life().events.length, 1);
  const until = t.life().manualUntil;
  assert.equal(until, t.clock.now() + IDLE_MS);
  t.tick(until - 1);
  assert.equal(t.act('read'), null);
  assert.equal(t.life().readAt, until - 1);
  assert.equal(t.life().manualUntil, until);
  t.tick(until);
  assert.equal(t.life().manualUntil, 0);
});

test('zero-farming visit, one postcard, journal rollback, replay and permanent provenance', () => {
  const t = town();
  t.join();
  const wallet = structuredClone(t.state.farm.wallet);
  t.door('shop');
  assert.equal(t.act('sample').code, ERR.NOT_READY);
  assert.equal(t.act('walk', SPOTS.shop), null);
  t.tick(t.life().route.arriveAt - 1);
  assert.equal(t.act('sample').code, ERR.NOT_READY);
  t.arrive();
  assert.equal(t.act('sample'), null);
  assert.equal(t.act('sample').code, ERR.ALREADY_DONE);
  t.door('street');
  t.door('neighbor');
  t.approach();
  const journal = t.engine.journal;
  const version = t.engine.v;
  const before = structuredClone(t.life());
  const broadcasts = t.deltas.length;
  t.engine.journal = { append() { throw new Error('simulated full disk'); } };
  assert.equal(t.act('share').code, ERR.INTERNAL);
  assert.deepEqual(t.life(), before);
  assert.equal(t.engine.v, version);
  assert.equal(t.deltas.length, broadcasts);
  t.engine.journal = journal;
  assert.equal(t.act('share'), null);
  assert.equal(t.act('share').code, ERR.NO_ITEMS);
  const card = t.life().postcard;
  assert.equal(card.kind, 'share');
  assert.equal(t.life().snack, false);
  assert.deepEqual(t.life().events.at(-1), card);
  t.door('street');
  t.door('home');
  t.approach();
  const restart = town();
  for (const line of t.lines) restart.engine.replay(line);
  assert.deepEqual(restart.life(), t.life());
  assert.deepEqual(restart.life().postcard, card);
  assert.equal(t.state.farm.xp, 0);
  t.tick(START + 30 * DAY);
  assert.deepEqual(t.life().postcard, card);
  assert.equal(t.life().friendSince, card.at);
  assert.deepEqual(t.state.farm.wallet, wallet);
  assert.ok(t.life().events.every((e) => e.at > t.clock.now() - 2 * DAY));
  assert.ok(t.life().events.every((e) => !['neighbor', 'shop'].includes(e.zone) || present(t.life(), e.zone, e.at)));
});

test('continuous, segmented and single long catch-up match across midnight with an interrupted trip', () => {
  const midnight = Date.UTC(2026, 11, 15, 16);
  const t = town(midnight - 800);
  t.join();
  assert.equal(t.act('door', { dest: 'shop' }), null);
  assert.ok(t.life().route.arriveAt > midnight);
  const saved = structuredClone(t.life());
  t.tick(midnight + 1);
  assert.equal(t.life().route.dest, 'shop');
  t.arrive();
  assert.equal(t.life().zone, 'shop');
  const seed = t.state.meta.farmSeed;
  let continuous = saved;
  let segmented = saved;
  for (const end of [midnight + 6 * SLOT_MS + 1200, midnight + DAY * 30 + 4200]) {
    while (nextLifeAt(continuous) <= end) continuous = advanceLife(continuous, seed, nextLifeAt(continuous));
    for (let at = nextLifeAt(segmented); at < end; at += 7 * SLOT_MS + 127) segmented = advanceLife(segmented, seed, at);
    segmented = advanceLife(segmented, seed, end);
    assert.deepEqual(advanceLife(saved, seed, end), continuous);
    assert.deepEqual(segmented, continuous);
  }
  const centuries = advanceLife(saved, seed, midnight + DAY * 36500);
  assert.ok(centuries.events.length <= 97 && centuries.events.length >= 95);
  assert.equal(centuries.route.startAt, midnight + DAY * 36500);
});

test('a resident must be present and an autonomous interaction must actually finish', () => {
  const t = town();
  t.join();
  t.tick(t.life().nextAt);
  assert.ok(t.life().route.auto);
  assert.equal(t.life().keepsake, null);
  const route = t.life().route;
  t.tick(route.arriveAt - 25);
  assert.equal(t.act('walk', DOORS.street.home), null);
  t.arrive();
  assert.equal(t.life().events.length, 0);
  const midnight = Date.UTC(2026, 11, 15, 16);
  t.tick(midnight - 15_000);
  if (t.life().zone !== 'street') t.door('street');
  t.door('shop');
  t.approach();
  t.tick(midnight + 1);
  assert.equal(present(t.life(), 'shop', t.clock.now()), false);
  assert.equal(t.act('sample').code, ERR.NOT_READY);
  assert.equal(t.life().snack, false);
});

test('a snack survives unattended trips, the farm porch and accepted farm activity', () => {
  const t = town();
  t.join();
  t.door('shop');
  t.approach();
  assert.equal(t.act('sample'), null);
  t.door('street');
  t.door('farm');
  assert.equal(t.act('walk', SPOTS.farm).code, ERR.BLOCKED);
  t.tick(t.life().manualUntil - 20);
  assert.equal(t.act('farm'), null);
  const until = t.life().manualUntil;
  t.tick(until - 10);
  const who = { pid: 'p1', cid: FIRST };
  const seq = t.engine.server.clients[FIRST].lastSeq + 2;
  const plant = { seq, type: 'plant', args: { id: 'home.0.0', crop: 'wheat' } };
  assert.equal(t.engine.act(who, plant), null);
  assert.equal(t.engine.act(who, plant).t, 'ack');
  assert.equal(t.life().manualUntil, t.clock.now() + IDLE_MS);
  t.door('home');
  assert.deepEqual(positionAt(t.life(), t.clock.now()), DOORS.home.street);
  const wallet = structuredClone(t.state.farm.wallet);
  t.tick(START + 30 * DAY);
  assert.deepEqual(t.state.farm.wallet, wallet);
  assert.equal(t.life().snack, true);
  assert.equal(t.life().postcard, null);
});

test('stale frames, a repeated seq and lost acknowledgements cannot move the player twice', () => {
  const t = town();
  t.join();
  const who = { pid: 'p1', cid: FIRST, lifeSince: START };
  const frame = { type: 'life', seq: 1, args: { id: 'click1', op: 'door', dest: 'home', control: 0 }, at: START - 1 };
  assert.equal(t.engine.act(who, frame).code, ERR.OFFLINE);
  assert.equal(t.engine.act(who, { ...frame, seq: 2, at: START + 99_000 }).code, ERR.OFFLINE);
  const accepted = { ...frame, seq: 3, at: START };
  assert.equal(t.engine.act(who, accepted), null);
  t.arrive();
  assert.equal(t.engine.act(who, accepted).t, 'ack');
  assert.equal(t.life().zone, 'home');
  assert.equal(t.lines.filter((line) => line.type === 'life').length, 1);
});

test('schema 2 migration is deterministic, malformed and future save formats cannot be opened for writing', () => {
  const t = town();
  t.join();
  const old = structuredClone(t.state);
  old.schema = 2;
  delete old.farm.life;
  assert.deepEqual(migrate(old).farm.life, createLife(old.meta.farmSeed, START));
  assert.deepEqual(migrate(old), t.state);
  for (const mutate of [
    (s) => s.schema++, (s) => s.farm.life.version++, (s) => { s.farm.life.zone = 'other'; },
    (s) => { s.farm.life.x = 999; }, (s) => { s.farm.life.gold = 999; },
    (s) => { s.farm.life.events = [{ kind: 'share' }]; }, (s) => { s.farm.life = null; },
    (s) => { s.players = {}; },
  ]) {
    const s = structuredClone(old);
    mutate(s);
    assert.throws(() => migrate(s));
  }
  assert.equal(t.act('door', { dest: 'shop' }), null);
  const walking = structuredClone(t.state);
  assert.deepEqual(migrate(walking), t.state);
  walking.farm.life.route.points.at(-1).x = 0;
  assert.throws(() => migrate(walking));
});
