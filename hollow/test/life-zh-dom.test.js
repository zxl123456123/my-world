import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, textOf } from './ui-qa2-dom.js';
import { farmAt, put, T0 } from './helpers/rules-goals.js';
import { allLand } from './helpers/rules.js';
import { CONTENT } from '../shared/content/index.js';
import { setLang } from '../public/js/i18n/index.js';

installDom();
globalThis.requestAnimationFrame ??= (fn) => setTimeout(fn, 0);
await setLang('zh-CN', { persist: false });
const chinese = (text) => {
  assert.match(text, /[一-龥]/);
  assert.doesNotMatch(text, /[a-zA-Z]{2,}|缺少翻译|[{}]/);
};

test('actual home panels describe each animal and product in Chinese', async () => {
  const { animalsPanel } = await import('../public/js/ui/panels/animals.js');
  for (const def of CONTENT.homes.keys()) {
    const state = farmAt(40);
    allLand(state);
    const id = put(state, def);
    assert.ok(id);
    const body = document.createElement('div');
    document.body.append(body);
    const noop = () => {};
    const ctx = { args: { id }, store: { state, pid: 'p1', now: () => T0, on: noop }, body, el: body,
      now: () => T0, ui: { panels: { has: () => true, open: noop, badge: noop, retitle: noop } },
      controller: { input: 'mouse' }, every: noop, subscribe: noop, on: noop, setTitle: noop, refreshTabs: noop };
    animalsPanel.mount(body, ctx);
    chinese(textOf(body));
    body.remove();
  }
});

test('giant crops and project locks use localized references instead of raw content fields', async () => {
  const { giantText, unlocksOfLevel } = await import('../public/js/ui/panels/animals-m1b.js');
  const { atlasView } = await import('../public/js/ui/panels/expansions-map.js');
  const { ledgerView } = await import('../public/js/ui/panels/restoration.js');
  const state = farmAt(40);
  for (const e of ['giantFelled', 'giantFormed']) {
    const { message } = giantText(state, { e, crop: 'wheat', qty: 90, by: 'p1' }, 'p1');
    chinese(message);
    assert.match(message, /巨型小麦/);
  }
  chinese(atlasView(state).parcels.find((p) => p.project).aria);
  const locked = ledgerView(state, 'p1').projects.filter((p) => p.lockReason);
  assert.ok(locked.length);
  for (const p of locked) chinese(p.lockReason);
  const cards = [...CONTENT.restoration.values()].flatMap((p) => unlocksOfLevel(p.unlock)).filter((c) => c.id.startsWith('restore-'));
  assert.ok(cards.length);
  for (const c of cards) chinese(c.title);
});
