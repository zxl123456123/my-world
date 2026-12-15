import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as I from '../public/js/i18n/index.js';
import { AREAS } from '../public/js/i18n/catalogs.js';
import names from '../public/js/i18n/zh-CN/names.js';
import texts from '../public/js/i18n/zh-CN/text.js';
import baseline from '../public/js/i18n/bg/text.js';
import { CONTENT, RELICS, TUTORIAL, STORY_BEATS } from '../shared/content/index.js';
import { goals } from '../shared/rules/goals.js';
import { taskMsg, taskLabelMsg } from '../shared/rules/goal-text.js';
import { goalText } from '../public/js/ui/goal-text.js';
import { itemSources } from '../public/js/ui/item-sources.js';
import { feedText } from '../public/js/ui/feed.js';
import { LOOKS } from '../public/js/ui/panels/w4-model.js';
import { weekLabel } from '../public/js/ui/panels/fair.js';
import { farmAt, T0 } from './helpers/rules-goals.js';

const token = /\{([\w$]+)(?::[\w-]+)?\}/g;
const keys = (s) => [...s.matchAll(token)].map((m) => m[1]).sort();
// Only physical key names, software names and license identifiers can remain in Latin script.
function words(s, at) {
  assert.equal(typeof s, 'string', at);
  const plain = s.replace(/\b(?:Esc|Shift|Ctrl|Del|[A-Z]|JavaScript|WebGL2|GitHub|CC0)\b/g, '');
  assert.doesNotMatch(plain, /[a-zA-Zа-яА-Я{}]|缺少翻译|\[object|\uFFFD/, at + ' — ' + s);
}

function compare(source, zh, at, exact = true) {
  if (typeof source === 'string') {
    assert.ok(typeof zh === 'string' && zh.trim(), at);
    if (exact) assert.deepEqual(keys(zh), keys(source), at);
    words(zh.replace(token, ''), at);
    return 1;
  }
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(source).sort(), at);
  assert.equal(Array.isArray(zh), Array.isArray(source), at);
  return Object.entries(source).reduce((n, [key, v]) => n + compare(v, zh[key], at + '.' + key, exact), 0);
}

await I.setLang('zh-CN', { persist: false });

test('all 4701 player-facing values preserve their variant, interpolation names and multiplicity', () => {
  let count = 0;
  for (const [area, en, , zh] of AREAS) {
    count += compare(en, zh, area);
    for (const k of Object.keys(en)) assert.equal(I.raw(k), zh[k], k);
  }
  assert.equal(count, 4701);
  assert.equal(I.t('err.OFFLINE').includes('没有生效'), true);
  assert.equal(I.tn('common.coins', 1), '1 金币');
  assert.equal(I.tn('common.coins', 2000), '2,000 金币');
  assert.equal(I.fmtDuration(250_000), '4分 10秒');
  assert.equal(I.fmtShort(12345), '1.2万');
  assert.equal(I.ordinal(3), '第3');
  assert.match(I.fmtDate(T0, 'long', 'Asia/Shanghai'), /月.*日/);
  words(weekLabel(T0, {}), 'fair week');
  assert.equal(I.t('multi.farmOf', { name: 'ZXL' }), 'ZXL的小镇');
  assert.doesNotMatch(I.tn('multi.retention', 7), /7|七天/);
});

test('all published names, dynamic descriptions, NPC lines, cards and letters are localized', () => {
  assert.equal(compare(baseline, texts, 'content', false), 1185);
  assert.equal(Object.keys(names).length, 750);
  for (const [k, row] of Object.entries(names)) for (const value of Object.values(row)) words(value, k);
  for (const [family, table] of Object.entries(CONTENT)) {
    if (!(table instanceof Map)) continue;
    for (const [id, def] of table) {
      if (def.name || def.title) words(I.name(id, { family }), family + '.' + id);
      if (def.text) words(I.ctext(family, id, 'desc', def.text), id);
      if (def.card?.text) {
        const key = def.card.key;
        words(key ? I.t(key + '.text') : I.ctext(family, id, 'card.text', def.card.text), id);
      }
      if (def.letter) {
        const body = I.ctext(family, id, 'letter.body', def.letter.body);
        assert.equal(body.length, def.letter.body.length, id);
        for (const line of body) words(line, id);
      }
    }
  }
  for (const r of RELICS) words(I.ctext(null, r.id, 'name', r.name), r.id);
  for (const beat of STORY_BEATS) words(I.ctext('STORY_BEATS', beat.id, 'text', beat.text), beat.id);
  for (const tip of TUTORIAL.firstUse) words(I.ctext('TUTORIAL', 'firstUse.' + tip.id, 'text', tip.text), tip.id);
  for (const opt of Object.values(LOOKS)) if (Array.isArray(opt)) for (const row of opt) words(row.name, row.id);
  assert.equal(I.qty('carrot', 12), '12 根胡萝卜');
  assert.equal(I.qty('wheat', 3), '3 束小麦');
  assert.equal(I.qty('milk', 2, { form: 'chip' }), '牛奶 ×2');
  assert.equal(I.ctext('FISHING', 'fish.roach', 'name', 'Roach'), '拟鲤');
  assert.equal(I.ctext('finds', 'recipe_bread', 'name', 'Bread'), '面包食谱');
  assert.deepEqual(I.missingKeys(), []);
});

test('runtime goals, every quest task, feed rows and item sources render in Chinese', () => {
  for (const level of [1, 7, 13, 24, 38]) {
    const s = farmAt(level);
    for (const card of goals(s, 'p1', T0, { all: true }).all) words(goalText(card.msg), card.msg.key);
    for (const item of CONTENT.items.keys()) for (const src of itemSources(item, s, { now: T0 })) {
      for (const field of ['title', 'text', 'note']) if (src[field]) words(src[field], item + '.' + field);
    }
    for (const row of [
      { k: 'harvest', item: 'carrot', q: 12 }, { k: 'buy', def: 'bakery', c: 50 },
      { k: 'crate', item: 'egg', q: 1 }, { k: 'ribbon', id: 'cream_of_the_crop' },
      { k: 'quest', id: 'a1' }, { k: 'fair', item: 'apple_pie', q: 2, p: 45 },
    ]) words(feedText({ at: T0, by: 'p1', ...row }, s, 'p1').text, row.k);
  }
  for (const q of CONTENT.quests.values()) for (const task of q.tasks) {
    words(goalText(taskMsg(task)), q.id);
    words(goalText(taskLabelMsg(task)), q.id);
  }
  assert.deepEqual(I.missingKeys(), []);
});

test('entry pages start in Chinese including visible and accessible labels', () => {
  for (const file of ['index', 'landing', 'privacy']) {
    const page = readFileSync(new URL('../public/' + file + '.html', import.meta.url), 'utf8');
    assert.match(page, /<html lang="zh-CN"/);
    const html = page.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    for (const [, label] of html.matchAll(/\s(?:title|placeholder|aria-label|alt|data-tip)="([^"]*)"/g)) words(label, file);
    words(html.replace(/<[^>]+>/g, '').replace(/&(?:\w+|#\d+);/g, ''), file);
  }
});
