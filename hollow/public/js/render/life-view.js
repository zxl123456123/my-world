// The same WebGL renderer, camera controls, character rigs and simulation clock
// serve the town and the farm. Only the active scene can contribute pick hits.
import * as THREE from 'three';
import { TILE_M } from '../../../shared/content/config.js';
import { spawnAt } from '../../../shared/rules/grid.js';
import { positionAt, present } from '../../../shared/rules/life/index.js';
import { DOORS, walkable } from '../../../shared/rules/life/map.js';
import { createCamera } from './camera.js';
import { createAvatarsView } from './avatars-view.js';
import { createScenery, makeRoadSign } from './life-scenery.js';
import { createFx } from './fx.js';
import { addShaderPatch } from './models.js';
import { ASSET_ROOT } from './assets.js';

const labels = {
  home: ['我家', 'farmhouse'], shop: ['麦穗面包铺', 'bread'], neighbor: ['邮差家', 'mailbox'],
  farm: ['田园', 'wheat'], street: ['风铃街', 'flower_cart'],
};
const locals = {
  shop: { x: 3.58, z: 2.36, name: '阿麦', away: '柜台', icon: 'bread',
    avatar: { body: 'farmer_b', hat: 'sun_bonnet', hair: 'bun', hairColor: '#78402A', top: '#F19657', bottom: '#8F4D36' } },
  neighbor: { x: 3.37, z: 2.15, name: '小满', away: '书桌', icon: 'mailbox',
    avatar: { body: 'farmer_a', hat: 'cap', hair: 'short', hairColor: '#3F332F', top: '#4789BB', bottom: '#344365' } },
};

// Compose the street across a wide screen and along the diagonal on a phone.
function cameraFor(street, size) {
  const target = street ? { x: 0, z: -1.75 } : { x: 4.55, z: 2.95 };
  const cam = createCamera(target, { framing(aspect) {
    const portrait = aspect < 0.86;
    const defDist = street ? Math.max(37, (portrait ? 38.8 : 61.5) / aspect) : Math.max(24, 28.7 / aspect);
    return { defDist, minDist: street ? 16 : 9, maxDist: defDist * 1.38,
      yaw: street ? (portrait ? 0.96 : 0.34) : 0.55, pitchAdd: street ? (portrait ? -4 : 3) : 1 };
  } });
  cam.setBounds(street ? { x0: -6, z0: -2.5, x1: 6, z1: 3 } : { x0: 0.4, z0: 0.4, x1: 4.6, z1: 3.6 });
  cam.resize(size.w / size.h, size);
  cam.update(0);
  return cam;
}

function roomBackdrop() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(95, 102, 9, 96, 96, 111);
  glow.addColorStop(0, '#926347');
  glow.addColorStop(0.7, '#553A34');
  glow.addColorStop(1, '#3A2930');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 192, 192);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function markerElement(overlay) {
  const tag = document.createElement('div');
  tag.className = 'hh-interior life-place';
  tag.style.cssText = 'position:absolute;left:0;top:0;display:flex;align-items:center;gap:4px;padding:3px 10px 3px 5px;'
    + 'font-size:clamp(12px,1.15vw,15px);font-weight:800;line-height:1.35;color:#55341f;background:#fff8e8;'
    + 'border:1.5px solid #905630;border-radius:20px;white-space:nowrap;box-shadow:0 2px 0 #70482288,0 4px 9px #54310838;'
    + 'user-select:none;pointer-events:none;will-change:transform;';
  const icon = document.createElement('img');
  icon.alt = '';
  icon.style.cssText = 'width:1.5em;height:1.5em;object-fit:contain';
  const text = document.createElement('span');
  tag.append(icon, text);
  overlay.append(tag);
  return { tag, icon, text };
}

function castVolume(x, z, w, d, height) {
  return new THREE.Box3(new THREE.Vector3(x - w / 2, 0, z - d / 2), new THREE.Vector3(x + w / 2, height, z + d / 2));
}

// Reveal a character behind a wall or tree after the camera is rotated.
// The material patch is local to the town. Farm models keep their own occlusion.
function cutaway(group, focus) {
  const materials = new Set();
  group.traverse(obj => {
    if (obj.material?.isMeshLambertMaterial) materials.add(obj.material);
  });
  for (const material of materials) {
    addShaderPatch(material, 'town-cutaway', shader => {
      shader.uniforms.uTownFocus = focus;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uTownFocus;')
        .replace('#include <clipping_planes_fragment>', [
          '#include <clipping_planes_fragment>',
          'vec3 hero = -(viewMatrix * vec4(uTownFocus, 1.)).xyz;',
          'float ahead = hero.z - vViewPosition.z;',
          'if (ahead > 0.75) {',
          '  vec2 gap = hero.xy - vViewPosition.xy * hero.z / vViewPosition.z;',
          '  if (length(gap * vec2(1.15, 0.82)) < 1.0) discard;',
          '}',
        ].join('\n'));
    });
  }
}

// Rain, snow, steam and petals use the farm's particle atlas and motion preferences.
function streetWeather(scene, overlay, project) {
  const layer = new THREE.Group();
  scene.add(layer);
  const fx = createFx(layer, overlay, project);
  const near = new THREE.Vector3();
  const chimney = new THREE.Vector3(-9.01, 5.82, -8.32);
  const blossom = new THREE.Vector3(-5.42, 3.6, -4.9);
  let elapsed = 0;
  let mode;
  return (dt, cam, motion, wx, season) => {
    layer.visible = motion !== 'still';
    if (mode !== motion) { mode = motion; fx.setMotion(mode); }
    const { tx, tz } = cam.get();
    near.set(tx, 0, tz).lerp(cam.camera.position, 0.62);
    fx.setFocus(tx, tz);
    const snowing = season === 'winter';
    fx.rain(snowing || mode === 'still' ? 0 : wx.rain, { near, strength: wx.strength });
    elapsed += dt;
    if (elapsed >= 0.18 && mode !== 'still') {
      elapsed = 0;
      fx.burst('dust', chimney, { n: 1, color: '#FFEDDA', size: 0.56, sizeEnd: 1.68, life: 2.8, up: 1.1, grav: 0, speed: 0.26, alpha: 0.36, ambient: true });
      fx.burst('petal', blossom, { n: 1, color: '#FFD1E0', speed: 0.74, up: 0, size: 0.14, spread: 1.74, life: 3.4, grav: 0.08, ambient: true });
      if (snowing && wx.rain > 0.02) {
        near.set(tx, 8.5, tz);
        fx.burst('snow', near, { n: 15, speed: 0.35, spread: 22, up: -2, size: 0.126, life: 5.5, grav: 0.012, alpha: wx.rain, ambient: true });
      }
    }
    return fx.update(dt);
  };
}

export function createLifeView({ renderer, overlay, farmScene, farmCam, rect, now, invalidate }) {
  const scene = new THREE.Scene();
  const sunlight = new THREE.DirectionalLight('#FFF2DA', 2.4);
  const hemi = new THREE.HemisphereLight('#FFF4DF', '#987053', 1.3);
  const hearth = new THREE.PointLight('#FFAD5D', 8, 7, 1.7);
  hearth.position.set(5, 0.98, 1.4);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(1024, 1024);
  sunlight.shadow.bias = -0.0006;
  sunlight.shadow.normalBias = 0.04;
  sunlight.shadow.intensity = 0.56;
  scene.add(sunlight, sunlight.target, hemi, hearth);
  const backdrop = roomBackdrop();
  const scenery = new Map();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ray = new THREE.Raycaster();
  const scratch = new THREE.Vector3();
  const people = document.createElement('div');
  people.className = 'hh-interior life-people';
  people.style.pointerEvents = 'none';
  overlay.append(people);
  const markers = [];
  let size = { w: 1280, h: 720 };
  let zone = null;
  let state = null;
  let me = null;
  let cam = null;
  let last = null;
  let facing = 0.2;
  let refreshShadow = true;
  let followAt = 0;
  const focusPoint = { value: new THREE.Vector3() };
  const weather = streetWeather(scene, overlay, project);
  let streetCam = null;
  let hasNPC = false;
  let porch = null;
  const roadSign = makeRoadSign();
  roadSign.rotation.y = 0.3;
  roadSign.visible = false;
  farmScene.add(roadSign);
  const goal = new THREE.Mesh(new THREE.RingGeometry(0.23, 0.32, 32),
    new THREE.MeshBasicMaterial({ color: '#FFF5B2', depthWrite: false, transparent: true, opacity: 0.86 }));
  goal.rotation.x = -Math.PI / 2;
  scene.add(goal);

  function project(x, z, y = 0) {
    const r = rect();
    const k = zone === 'farm' ? TILE_M : 1;
    scratch.set(x * k, y, z * k).project(cam.camera);
    return { x: (scratch.x + 1) * r.width / 2 + r.left, y: (1 - scratch.y) * r.height / 2 + r.top,
      visible: scratch.z > -1 && scratch.z < 1 && Math.abs(scratch.x) < 1 && Math.abs(scratch.y) < 1 };
  }

  const hero = createAvatarsView({ avatars: scene, ui3d: scene }, people, (x, z, y) => project(x * TILE_M, z * TILE_M, y));
  const resident = new THREE.Group();
  scene.add(resident);
  // Residents have a single, tappable place tag instead of two stacked nameplates.
  const npc = createAvatarsView({ avatars: resident, ui3d: resident }, document.createElement('div'), () => null);
  hero.setNow(now);
  npc.setNow(now);

  function pin(key, title, icon, x, z, y, volumes = []) {
    const node = markerElement(overlay);
    node.icon.src = ASSET_ROOT + 'icons/64/' + icon + '.png';
    node.text.textContent = title;
    node.tag.dataset.place = key;
    const entry = { ...node, key, x, z, y, volumes, width: 0, height: 0 };
    markers.push(entry);
    return entry;
  }

  function rebuildTags() {
    for (const m of markers) m.tag.remove();
    markers.length = 0;
    if (zone === 'street') {
      pin('shop', ...labels.shop, -10.1, -5.25, 3.9, [castVolume(-10.5, -7.2, 6.6, 5.1, 5.1)]);
      pin('home', ...labels.home, 1.4, -4.3, 4.55, [castVolume(1.65, -6.4, 6.45, 5.5, 4.6)]);
      pin('neighbor', ...labels.neighbor, 9.95, -4.1, 4.28, [castVolume(10.12, -6.23, 6.3, 5.4, 5.5)]);
      pin('farm', ...labels.farm, 8.6, 6.48, 3.72, [castVolume(8.6, 6.52, 3.68, 1.48, 4.1), castVolume(7.08, 5.82, 1.1, 0.61, 1.8)]);
    } else if (zone === 'farm') {
      const x = roadSign.position.x / TILE_M;
      const z = roadSign.position.z / TILE_M;
      pin('street', ...labels.street, x, z, 2.75, [castVolume(x * TILE_M, z * TILE_M, 1.42, 0.58, 2.12)]);
    } else {
      pin('street', ...labels.street, 8.78, 0, 2.98, [castVolume(9, 0.18, 1.67, 0.75, 2.55)]);
      const local = locals[zone];
      if (local) {
        pin('interact', hasNPC ? local.name : local.away, local.icon, local.x, local.z, 2.66,
          [castVolume(local.x, local.z, 1.14, 1.04, 2.14), castVolume(3.55, 3.25, zone === 'shop' ? 4.1 : 2.9, 1.14, 1.36)]);
      } else {
        pin('interact', '窗边的桌子', 'tea_trolley', 4.52, 3.22, 2.05, [castVolume(4.75, 3.7, 2.35, 1.53, 1.59)]);
      }
    }
  }

  function updateTags() {
    const r = rect();
    const head = last && project(last.x, last.z, 2.05);
    const feet = last && project(last.x, last.z);
    const occupied = [];
    for (const m of markers) {
      const p = project(m.x, m.z, m.y);
      m.tag.style.visibility = p.visible ? 'visible' : 'hidden';
      if (!p.visible) { m.at = p; continue; }
      if (!m.width) { m.width = m.tag.offsetWidth; m.height = m.tag.offsetHeight; }
      // Keep the entire name within the frame, even for a narrow phone.
      const pad = m.width / 2 + 5;
      p.x = Math.max(r.left + pad, Math.min(r.left + r.width - pad, p.x));
      if (m.key === 'interact' && hasNPC && r.width < 600) p.y -= 12;
      if (head?.visible && Math.abs(head.x - p.x) < pad + 34 && p.y + m.height / 2 > head.y - 36 && p.y - m.height / 2 < feet.y) {
        p.y = head.y - 36 - m.height / 2;
      }
      for (const o of occupied) {
        if (Math.abs(o.at.x - p.x) < o.width / 2 + pad && Math.abs(o.at.y - p.y) < m.height + 5) {
          p.y = o.at.y + Math.sign(p.y - o.at.y || 1) * (m.height + 5);
        }
      }
      p.y = Math.max(r.top + m.height / 2 + 4, Math.min(r.top + r.height - m.height / 2 - 4, p.y));
      m.at = p;
      occupied.push(m);
      m.tag.style.transform = 'translate(' + Math.round(p.x - m.width / 2) + 'px,' + Math.round(p.y - m.height / 2) + 'px)';
    }
  }

  function loadZone(next) {
    if (zone && zone !== 'farm') scene.remove(scenery.get(zone).group);
    zone = next;
    last = null;
    facing = zone === 'street' ? 0.32 : -0.8;
    const street = zone === 'street';
    roadSign.visible = zone === 'farm';
    people.hidden = zone === 'farm';
    if (zone === 'farm') { cam = farmCam; return; }
    if (!scenery.has(zone)) {
      const entry = createScenery(zone);
      scenery.set(zone, entry);
      entry.ready.then(() => {
        cutaway(entry.group, focusPoint);
        refreshShadow = true;
        invalidate();
      }).catch(err => console.warn('场景加载失败', err));
    }
    scene.add(scenery.get(zone).group);
    if (street && !streetCam) streetCam = cameraFor(true, size);
    cam = street ? streetCam : cameraFor(false, size);
    if (street) {
      cam.resize(size.w / size.h, size);
      // Travel back to the same door, even from a zoomed or panned street.
      const at = state.farm.life;
      const p = project(at.x, at.z, 1);
      if (!p.visible) cam.focus(at.x / TILE_M, at.z / TILE_M);
    }
    const span = street ? 21 : 9;
    sunlight.position.set(street ? -10 : -4, street ? 18 : 9, street ? 11 : 8);
    sunlight.target.position.set(street ? 0 : 5, 0, street ? 0 : 4);
    Object.assign(sunlight.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 65 });
    sunlight.shadow.camera.updateProjectionMatrix();
    sunlight.color.set('#FFF1D6');
    sunlight.intensity = 2.06;
    hemi.color.set('#FFEAD3');
    hemi.groundColor.set('#A67950');
    hemi.intensity = 1.48;
    scene.background = street ? new THREE.Color('#BBE7E1') : backdrop;
    scene.fog = street ? new THREE.Fog('#C7EBDD', 0, 1) : null;
    hearth.visible = !street;
    refreshShadow = true;
    const local = locals[zone];
    if (local) {
      npc.setPlayers({ resident: { ...local, color: local.avatar.top } }, 'resident');
      npc.me({ x: local.x / TILE_M, z: local.z / TILE_M, f: 0.34, a: 0 });
    }
  }

  function sync(next, pid) {
    state = next;
    me = pid;
    const life = state.farm.life;
    if (!life) return;
    const changed = zone !== life.zone;
    if (changed) loadZone(life.zone);
    const p = state.players[me];
    if (p) hero.setPlayers({ [me]: { name: p.name, color: p.color, avatar: p.avatar } }, me);
    const local = present(life, zone, now());
    let repin = changed || local !== hasNPC;
    hasNPC = local;
    resident.visible = hasNPC;
    if (zone === 'farm') {
      const at = spawnAt(state, me);
      repin ||= at.x !== porch?.x || at.z !== porch?.z;
      porch = at;
      roadSign.position.set((at.x + 1.27) * TILE_M, 0, (at.z + 0.14) * TILE_M);
    } else {
      scenery.get(zone).sync?.(life);
    }
    if (repin) rebuildTags();
    if (changed) updateTags();
  }

  function ground(ndc) {
    ray.setFromCamera(ndc, cam.camera);
    const p = ray.ray.intersectPlane(plane, scratch);
    if (!p) return null;
    const k = zone === 'farm' ? TILE_M : 1;
    return { x: p.x / k, z: p.z / k };
  }

  function pick(ndc, touch = false) {
    const at = ground(ndc);
    if (!at) return null;
    const r = rect();
    const x = r.left + (ndc.x + 1) * r.width / 2;
    const y = r.top + (1 - ndc.y) * r.height / 2;
    const pad = touch ? 10 : 2;
    const badge = markers.find(m => m.at?.visible && Math.abs(m.at.x - x) <= m.width / 2 + pad && Math.abs(m.at.y - y) <= m.height / 2 + pad);
    let target = badge?.key;
    if (!target) {
      let best = Infinity;
      for (const m of markers) for (const box of m.volumes) {
        if (!ray.ray.intersectBox(box, scratch)) continue;
        const d = scratch.distanceToSquared(ray.ray.origin);
        if (d < best) { target = m.key; best = d; }
      }
    }
    if (!target && zone === 'farm') return null;
    if (!target) {
      for (const [dest, step] of Object.entries(DOORS[zone])) {
        if (Math.hypot(at.x - step.x, at.z - step.z) < 0.52) target = dest;
      }
    }
    return { kind: 'life', zone, x: at.x, z: at.z, px: at.x, pz: at.z, walk: walkable(zone, at),
      interact: target === 'interact', dest: target !== 'interact' ? target : null };
  }

  function greet() {
    if (hasNPC) npc.emote('resident', zone === 'shop' ? 'wave' : 'heart');
    if (last) hero.act(me, { x: last.x / TILE_M - 0.5, z: last.z / TILE_M - 1 });
    invalidate();
  }

  function update(dt, sky, motion, wx, season) {
    if (zone === 'farm') { updateTags(); return 0; }
    const life = state.farm.life;
    const t = now();
    const position = positionAt(life, t);
    const moving = !!life.route && t <= life.route.arriveAt;
    if (last && Math.hypot(position.x - last.x, position.z - last.z) > 0.0001) {
      facing = Math.atan2(position.x - last.x, position.z - last.z);
    }
    last = position;
    focusPoint.value.set(position.x, 1, position.z);
    if (moving && t >= followAt && !project(position.x, position.z, 1).visible) {
      followAt = t + 800;
      focus();
    }
    hero.me({ x: position.x / TILE_M, z: position.z / TILE_M, f: facing, a: moving ? 1 : 0 });
    goal.visible = moving && !life.route.auto;
    if (goal.visible) {
      const p = life.route.points.at(-1);
      goal.position.set(p.x, 0.045, p.z);
      goal.scale.setScalar(motion === 'full' ? 1 + Math.sin(t / 110) * 0.15 : 1);
    }
    if (hasNPC !== present(life, zone, t)) {
      resident.visible = hasNPC = !hasNPC;
      rebuildTags();
    }
    if (zone === 'street' && sky) {
      sunlight.color.setRGB(...sky.sunColor);
      sunlight.intensity = sky.sunI * 0.92;
      hemi.color.setRGB(...sky.hemiSky);
      hemi.groundColor.setRGB(...sky.hemiGround);
      hemi.intensity = sky.hemiI * 1.2;
      scene.fog.color.setRGB(...sky.fog);
      scene.fog.near = cam.get().dist + 9;
      scene.fog.far = scene.fog.near + 23;
    }
    cam.setMotion(motion);
    hero.setMotion(motion);
    npc.setMotion(motion);
    const want = Math.max(cam.update(dt), hero.update(dt), hasNPC ? npc.update(dt) : 0, moving ? 2 : 0);
    updateTags();
    if (refreshShadow) { renderer.shadowMap.needsUpdate = true; refreshShadow = false; }
    return Math.max(want, weather(dt, cam, zone === 'street' ? motion : 'still', wx, season));
  }

  function focus() {
    const p = zone === 'farm' ? null : positionAt(state.farm.life, now());
    if (p) cam.focus(p.x / TILE_M, p.z / TILE_M);
    invalidate();
  }
  return {
    sync, update, pick, project, focus, greet, ground,
    get scene() { return scene; },
    get cam() { return cam; },
    get active() { return zone && zone !== 'farm'; },
    get ready() { return scenery.get(zone)?.ready; },
    resize(w, h) {
      size = { w, h };
      if (cam && zone !== 'farm') cam.resize(w / h, size);
      for (const m of markers) m.width = 0;
    },
    targets() {
      const ans = Object.fromEntries(markers.map(m => [m.key, m.at]));
      if (last) ans.player = project(last.x, last.z, 1);
      return ans;
    },
  };
}
