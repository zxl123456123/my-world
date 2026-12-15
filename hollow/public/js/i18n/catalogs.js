// Player-facing areas include Simplified Chinese at import time. Literal paths also let the server version the files.
import core from './en/core.js';
import zh_core from './zh-CN/core.js';
import shell from './en/shell.js';
import zh_shell from './zh-CN/shell.js';
import hud from './en/hud.js';
import zh_hud from './zh-CN/hud.js';
import toolbar from './en/toolbar.js';
import zh_toolbar from './zh-CN/toolbar.js';
import toasts from './en/toasts.js';
import zh_toasts from './zh-CN/toasts.js';
import moments from './en/moments.js';
import zh_moments from './zh-CN/moments.js';
import settings from './en/settings.js';
import zh_settings from './zh-CN/settings.js';
import social from './en/social.js';
import zh_social from './zh-CN/social.js';
import game from './en/game.js';
import zh_game from './zh-CN/game.js';
import multi from './en/multi.js';
import zh_multi from './zh-CN/multi.js';
import league from './en/league.js';
import zh_league from './zh-CN/league.js';
import weekly from './en/weekly.js';
import zh_weekly from './zh-CN/weekly.js';
import feed from './en/feed.js';
import zh_feed from './zh-CN/feed.js';
import goals from './en/goals.js';
import zh_goals from './zh-CN/goals.js';
import market from './en/market.js';
import zh_market from './zh-CN/market.js';
import farm from './en/farm.js';
import zh_farm from './zh-CN/farm.js';
import collect from './en/collect.js';
import zh_collect from './zh-CN/collect.js';
import home from './en/home.js';
import zh_home from './zh-CN/home.js';
import keep from './en/keep.js';
import zh_keep from './zh-CN/keep.js';
import privacy from './en/privacy.js';
import zh_privacy from './zh-CN/privacy.js';
import front from './en/front.js';
import zh_front from './zh-CN/front.js';
import dock from './en/dock.js';
import zh_dock from './zh-CN/dock.js';
import cheer from './en/cheer.js';
import zh_cheer from './zh-CN/cheer.js';
import feat from './en/feat.js';
import zh_feat from './zh-CN/feat.js';
import boot from './en/boot.js';
import zh_boot from './zh-CN/boot.js';

/** [area, English catalog, Bulgarian loader, Simplified Chinese catalog] in load order. */
export const AREAS = [
  // lane A: core and shell
  ['core', core, () => import('./bg/core.js'), zh_core],
  ['shell', shell, () => import('./bg/shell.js'), zh_shell],
  ['hud', hud, () => import('./bg/hud.js'), zh_hud],
  ['toolbar', toolbar, () => import('./bg/toolbar.js'), zh_toolbar],
  ['toasts', toasts, () => import('./bg/toasts.js'), zh_toasts],
  ['moments', moments, () => import('./bg/moments.js'), zh_moments],
  ['settings', settings, () => import('./bg/settings.js'), zh_settings],
  ['social', social, () => import('./bg/social.js'), zh_social],
  ['game', game, () => import('./bg/game.js'), zh_game],
  ['multi', multi, () => import('./bg/multi.js'), zh_multi],
  // lane B: league and weekly panels (the content names table is i18n/bg/names.js)
  ['league', league, () => import('./bg/league.js'), zh_league],
  ['weekly', weekly, () => import('./bg/weekly.js'), zh_weekly],
  // lane C: feed, Journal, goals and quests
  ['feed', feed, () => import('./bg/feed.js'), zh_feed],
  ['goals', goals, () => import('./bg/goals.js'), zh_goals],
  // lane D: economy, collect and home panels
  ['market', market, () => import('./bg/market.js'), zh_market],
  ['farm', farm, () => import('./bg/farm.js'), zh_farm],
  ['collect', collect, () => import('./bg/collect.js'), zh_collect],
  ['home', home, () => import('./bg/home.js'), zh_home],
  // multi-farm hosting: the keys (a lost device's way back), privacy, and the landing page's words (also the game's
  // ideas card and star card). 'keep' and 'front' are also registered on their own (i18n/keep.js, i18n/front.js) by
  // the modules the landing page shares: register() keeps the first.
  ['keep', keep, () => import('./bg/keep.js'), zh_keep],
  ['privacy', privacy, () => import('./bg/privacy.js'), zh_privacy],
  ['front', front, () => import('./bg/front.js'), zh_front],
  // release 1.0 (docs/agent-briefs/release-scope.md §3 step 0): one new area per lane, so no two lanes share a
  // catalog. dock: ui-shell; cheer: life-feel; feat: features; boot: infra (harvey keeps 'harness', infra 'front').
  ['dock', dock, () => import('./bg/dock.js'), zh_dock],
  ['cheer', cheer, () => import('./bg/cheer.js'), zh_cheer],
  ['feat', feat, () => import('./bg/feat.js'), zh_feat],
  ['boot', boot, () => import('./bg/boot.js'), zh_boot],
];

/**
 * Areas registered on demand by their own entry, not with the page (the tests check them like the others):
 * [area, () => import(en), () => import(bg)]. 'harness': the in-game helper (i18n/harness.js, loaded by
 * ui/harness/boot.js only when the farm's server offers the helper).
 */
export const LAZY_AREAS = [
  ['harness', () => import('./en/harness.js'), () => import('./bg/harness.js')],
];

/** Every area with its English catalog loaded: [area, en, () => import(bg)] (tests and tools). */
export const allAreas = async () => [...AREAS, ...await Promise.all(LAZY_AREAS.map(async ([a, en, bg]) => [a, (await en()).default, bg]))];
