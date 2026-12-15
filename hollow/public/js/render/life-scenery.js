// Original layouts built from the farm's models, lights and dollhouse shell.
// Decorative copies never become farm objects or unlock their economic rewards.
import * as THREE from 'three';
import { DOORS } from '../../../shared/rules/life/map.js';
import { roomGeometry, dresserHutchGeometry } from './interior-view.js';
import { models } from './models.js';
import { addSway } from './world-uniforms.js';
import { box, ball, cyl, cone, merge } from './world-kit.js';

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const rand = i => (Math.imul(i ^ (i << 13), 0x7feb352d) >>> 0) / 4294967296;

function mesh(parent, geometry, material = models.createMaterial()) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function makeRoadSign() {
  const parts = [
    cyl(0.09, 0.1, 2, 7, '#78502E'),
    box(1.54, 0.68, 0.15, '#8D5831', { y: 1.23 }),
    box(1.41, 0.56, 0.16, '#458779', { y: 1.29 }),
    box(0.86, 0.113, 0.035, '#FFE4A3', { y: 1.53, z: 0.09 }),
  ];
  for (const direction of [-1, 1]) parts.push(box(0.34, 0.11, 0.035, '#FFE4A3',
    { x: -0.35, y: 1.53 + 0.11 * direction, z: 0.09, rz: direction * 0.6 }));
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6;
    parts.push(ball(0.16, '#639053', { x: Math.sin(a) * 0.21, y: 0.14, z: Math.cos(a) * 0.21 }),
      ball(0.076, i % 2 ? '#FFCF49' : '#FF9266', { x: Math.sin(a) * 0.23, y: 0.306, z: Math.cos(a) * 0.24 }));
  }
  return new THREE.Mesh(merge(parts), models.createMaterial());
}

// Copies of a flower tuft, fence section or tree share one instanced draw.
function collection(parent) {
  const groups = new Map();
  const put = (key, x, z, scale = 1, angle = 0, y = 0) => {
    if (!groups.has(key)) groups.set(key, []);
    const matrix = new THREE.Matrix4().makeRotationY(angle);
    matrix.scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, y, z);
    groups.get(key).push(matrix);
  };
  const load = async () => {
    await models.ensure([...groups.keys()]);
    const material = addSway(models.createMaterial(), { stiffness: 1.35, push: 0 });
    const foliage = addSway(models.createMaterial({ side: THREE.DoubleSide }), { stiffness: 1.35, push: 0 });
    for (const [key, copies] of groups) {
      const geometry = models.geometryFor(key);
      if (!geometry) throw new Error('未能读取场景模型 ' + key);
      const batch = new THREE.InstancedMesh(geometry, models.info(key)?.doubleSided ? foliage : material, copies.length);
      batch.name = key;
      batch.castShadow = batch.receiveShadow = true;
      copies.forEach((matrix, i) => batch.setMatrixAt(i, matrix));
      parent.add(batch);
    }
  };
  return { put, load };
}

function pavement(parts) {
  // Warm limestone lanes with two darker gutters and scattered patches of worn cobbles.
  parts.push(box(90, 0.5, 86, '#8FC553', { y: -0.57, z: -34 }),
    box(90, 0.5, 60, '#84B84F', { y: -0.57, z: 45 }),
    box(90, 0.3, 7, '#45BED0', { y: -0.8, z: 12 }));
  const stone = ['#DDB575', '#E2BB7F', '#E5C18A', '#E9C58C', '#EBC78D', '#E4BD84'];
  let i = 0;
  function row(x, z, width, length, turn) {
    parts.push(box(turn ? width : length, 0.035, turn ? length : width, '#C59A68', { x, y: -0.075, z }));
    const n = Math.round(width / 0.55);
    const thin = width / n;
    for (let j = 0; j < n; j++) {
      let a = -length / 2;
      while (a < length / 2 - 0.02) {
        let w = Math.min(length / 2 - a, 0.58 + rand(++i) * 0.63);
        if (length / 2 - a - w < 0.42) w = length / 2 - a;
        const b = thin * (j + 0.5) - width / 2;
        const edge = j === 0 || j === n - 1;
        parts.push(box((turn ? thin : w) - 0.016, 0.035, (turn ? w : thin) - 0.016,
          edge ? ['#D7A970', '#DAB079', '#D0A36C'][i % 3] : stone[Math.floor(rand(i + 43) * stone.length)],
          { x: x + (turn ? b : a + w / 2), z: z + (turn ? a + w / 2 : b), y: -0.048 + 0.012 * rand(i + 21) }));
        a += w;
      }
    }
  }
  row(0, 1.25, 4.4, 31, false);
  for (const dest of ['shop', 'neighbor', 'home']) row(DOORS.street[dest].x, -3.2, 3.25, 4.5, true);
  row(8.6, 5.95, 3.3, 5, true);
  for (const x of [-3.5, 2.75]) row(x, 5.1, 1.55, 3.3, true);
  // Narrow timber bridge over the mill stream.
  for (let j = 0; j < 18; j++) {
    const z = 8.45 + j * 0.43;
    parts.push(box(3.65, 0.18, 0.4, j % 2 ? '#AB7352' : '#BE865D', { x: 8.6, z, y: -0.18 }));
    if (j % 4 === 0) for (const x of [6.85, 10.35]) {
      parts.push(cyl(0.16, 0.19, 1.55, 8, '#754937', { x, z, y: -0.55 }), cyl(0.18, 0.18, 0.09, 8, '#F1CC92', { x, z, y: 0.9 }));
    }
  }
  for (const x of [6.85, 10.35]) parts.push(box(0.13, 0.16, 7.1, '#92532D', { x, y: 0.68, z: 11.95 }));
  for (let j = 0; j < 90; j++) {
    const x = 52 * (rand(j * 9) - 0.5);
    if (x > 6.6 && x < 10.6) continue;
    parts.push(box(0.18 + rand(j * 17) * 1.2, 0.02, 0.065, j % 2 ? '#85E4E1' : '#ADE9DF', { x, y: -0.501, z: 8.7 + rand(j * 13) * 6.2 }));
  }
}

function gardens(put, parts) {
  // The walkable street opens onto three small front gardens.
  for (const x of [-12.35, -4.5, 4.5, 12.35]) {
    const wide = Math.abs(x) < 6;
    put('decor:picket_fence', x, -1.55, 1.08);
    for (const side of [-1, 1]) {
      put('prop:bush_2', x + side * 0.66, -1.9, 1.12, side);
      put('prop:flower_tuft', x + side * 0.78, -1.23, 1.3, side);
      put('decor:tulip_planter', x + side * (wide ? 1.54 : 1.08), -1.84, 0.67, -side * 0.25);
    }
    put('decor:lantern', x, -1.78, 1.28);
  }
  put('prop:mailbox', 10.95, -3.18, 1.35, -0.35);
  put('decor:flower_cart', 12.4, -4.5, 0.94, -0.5);
  put('prop:milk_can', -2.1, -3.35, 1.22);
  put('decor:sunflower_planter', 3.7, -3.7, 0.82);
  put('decor:cherry_blossom', -5.42, -4.9, 1.45);
  put('tree:orange_tree:ready', 6.05, -4.42, 1.17);
  put('decor:cherry_blossom', 14, -2, 1.32);
  put('decor:flower_bed', -4.2, -3.3, 0.96);
  put('decor:flower_bed', 4.4, -3, 0.96);
  for (const x of [-14, 14]) {
    put('prop:forest_round_2', x, 2.15, 1.47, -x);
    put('decor:bunting', x, 1.2, 1.38, HALF);
    for (let i = 0; i < 4; i++) put('prop:bush_2', x, i * 1.65 - 1, 1.2, i);
  }
  put('decor:fountain', 0.2, 5.95);
  for (const x of [-9.6, -6.3, 4.95, 11.65]) {
    put('prop:bench', x, 5.15, 1.42, Math.PI);
    put('decor:flower_bed', x, 6.14, 0.87);
  }
  for (const x of [-10.6, -7.96, -5.28, 3.85, 6.18, 10.8, 12.87]) {
    put('decor:lantern', x, 5.4, 1.02);
    put('prop:bush_1', x, 5.98, 0.87, x);
  }
  put('decor:rose_arch', 8.6, 6.77, 1.12);
  for (let i = 0; i < 26; i++) {
    const x = -24 + i * 1.96;
    if (x < 5.7 || x > 11.4) {
      put('decor:picket_fence', x, 7.78);
      put(i % 2 ? 'prop:bush_2' : 'prop:bush_1', x + 0.5, 7.42, 0.75, i);
      put('prop:flower_tuft', x - 0.25, 7, 1.2, i);
    }
    for (let j = 0; j < 3; j++) {
      const y = -0.5;
      const z = 8.7 + 5.9 * (j % 2);
      const xx = x + j * 0.7;
      if (xx > 6.5 && xx < 10.7) continue;
      parts.push(ball(0.36 + rand(i + j) * 0.24, j % 2 ? '#8D9579' : '#AAB28F', { x: xx, y, z, sy: 0.8 }));
      if (j === 0) put('prop:reeds', x, z + 0.28, 1.5, i, y);
      if (j === 1) put('prop:lilypad', x, z - 0.43 - rand(i), 1.05, i, y + 0.01);
    }
  }
  // Alternating orchard and forest rows frame the view even after a camera turn.
  for (let i = 0; i < 280; i++) {
    const x = (i % 20 - 10) * 3.1 + rand(i * 11) * 1.7;
    const z = (Math.floor(i / 20) - 7) * 3.4 + rand(i * 5) * 1.2;
    if (Math.abs(x) < 15.6 && z > -11.4 && z < 16) continue;
    if (z > 8.2 && z < 15.4) continue;
    const name = ['forest_round_1', 'forest_pine_1', 'forest_round_2', 'forest_round_3', 'forest_pine_2'][Math.floor(rand(i * 9) * 5)];
    put('prop:' + name, x, z, 0.88 + rand(i * 3) * 0.8, rand(i) * TAU, -0.08); // i18n-ok: asset key prefix
    if (i % 2) put('prop:bush_1', x + 0.82, z + 1.14, 1.18, i);
  }
  for (let i = 0; i < 170; i++) {
    const x = (rand(i * 3) - 0.5) * 34;
    const z = i % 2 ? -1.1 - rand(i * 11) * 5.2 : 3.6 + rand(i * 13) * 4.5;
    if (z < 0 ? Math.abs(x - 9 * Math.round(x / 9)) < 1.62 : Math.abs(x - 8.6) < 1.68 || Math.abs(x) < 3.7) continue;
    put(i % 4 === 0 ? 'prop:flower_tuft' : 'prop:grass_tuft', x, z, 0.62 + 0.88 * rand(i), i, -0.05);
  }
}

function outdoors(group, put) {
  const parts = [];
  pavement(parts);
  gardens(put, parts);
  mesh(group, merge(parts));
  const sign = makeRoadSign();
  sign.position.set(7.08, 0, 5.82);
  sign.rotation.y = -0.28;
  group.add(sign);
  const houses = [
    ['town:village_bakery', -10.77, -7.57, 1.26],
    ['building:farmhouse', 1.7, -5.91, 0.88],
    ['town:cottage_2', 10.22, -6.17, 1.59],
  ];
  for (const row of houses) put(...row);
  for (const [i, x] of [-16.8, -7.7, 1.5, 10.8].entries()) put('town:cottage_' + (i + 1), x, -15.1, 1.3, -x / 18);
}

function bread(parts, x, y, z, rye = false) {
  parts.push(ball(0.155, rye ? '#B7622F' : '#DF8B3D', { x, y, z, sx: 1.48, sy: 0.86 }));
  for (const dx of [-0.09, 0, 0.09]) parts.push(ball(0.023, '#FFE2A2', { x: x + dx, y: y + 0.117, z, sz: 3.3, ry: -0.32 }));
}

function bakery(put, parts) {
  put('furniture:kitchen_hutch', 0.48, 2.2, 1, HALF);
  put('furniture:lemon_pot', 7, 0.57);
  put('furniture:hall_runner', 6.98, 3.72);
  put('furniture:rag_rug', 4.06, 4.94, 1.24);
  put('decor:jam_shelf', 8.78, 6.3, 1.36, 0.32);
  put('furniture:fern_pot', 9.05, 5.21, 1.08);
  put('furniture:plate_rack', 0.14, 2.05, 1, HALF, 0.42);
  for (const x of [2.1, 2.84, 3.58]) put('prop:crate', x, 7.09);
  for (let i = 0; i < 6; i++) put('prop:sack', 1.75 + i * 0.44, 7.08, 1, i, 0.66);
  // Striped counter with a display of fresh loaves under the shopkeeper's hands.
  parts.push(box(3.92, 0.95, 0.88, '#895431', { x: 3.53, z: 3.27 }));
  for (let i = 0; i < 13; i++) {
    const x = 1.73 + i * 0.3;
    parts.push(box(0.294, 0.72, 0.09, i % 2 ? '#BB4F42' : '#F6E5BE', { x, y: 0.16, z: 3.7 }));
  }
  parts.push(box(4.1, 0.08, 1, '#D9995E', { x: 3.53, y: 0.94, z: 3.27 }));
  for (let i = 0; i < 6; i++) for (const z of [3.13, 3.48]) bread(parts, 2.02 + i * 0.54, 1.15, z, i < 3);
  put('prop:milk_can', 5.24, 3.18, 0.96, 0, 1.03);
  put('prop:barrel', 1.95, 2.22);
}

function postOffice(put, parts) {
  put('furniture:bookcase', 0.45, 2.17, 1, HALF);
  put('furniture:cuckoo_clock', 6.99, 0.12, 1, 0, 0.48);
  put('furniture:lemon_pot', 6.82, 0.58);
  put('furniture:writing_desk', 3.8, 3.11, 1.22);
  put('furniture:braided_rug', 4.63, 4.95, 0.97);
  put('furniture:floor_lamp', 2.01, 2.81, 1.15);
  put('furniture:sofa', 2.06, 7.12, 0.98, 0);
  put('furniture:gramophone', 8.91, 4.84, 1.15, -HALF);
  put('furniture:armchair', 8.75, 6.51, 1.14, -2.35);
  put('prop:mailbox', 2.36, 3.32);
  for (let i = 0; i < 5; i++) {
    const y = i * 0.19;
    parts.push(box(0.68, 0.17, 0.47, i % 2 ? '#EAC791' : '#C58654', { x: 4.96, z: 3.03, y }),
      box(0.05, 0.18, 0.48, '#FFEDD0', { x: 4.96, z: 3.03, y }));
  }
}

function letter() {
  const parts = [
    box(0.72, 0.48, 0.05, '#FFF4CD', { y: 0.03 }),
    box(0.085, 0.12, 0.01, '#D35455', { x: 0.24, y: 0.34, z: 0.03 }),
    box(0.33, 0.13, 0.01, '#83BCD7', { x: -0.15, y: 0.28, z: 0.03 }),
    box(0.33, 0.13, 0.01, '#8DA557', { x: -0.15, y: 0.15, z: 0.03 }),
    box(0.13, 0.08, 0.01, '#B84A37', { x: -0.11, y: 0.21, z: 0.045 }),
  ];
  for (let i = 0; i < 3; i++) parts.push(box(0.21, 0.018, 0.01, '#7D6044', { x: 0.17, y: 0.15 + i * 0.05, z: 0.03 }));
  parts.push(box(0.79, 0.075, 0.18, '#734E35', {}));
  return merge(parts);
}

function cottage(group, put, parts) {
  put('furniture:daybed', 2.44, 7, 1.08, Math.PI);
  put('furniture:quilt_hanging', 0.11, 2.1, 1, HALF, 0.74);
  put('furniture:floor_lamp', 0.62, 2.64, 1.12);
  put('furniture:fern_pot', 0.59, 1.4);
  put('furniture:lemon_pot', 6.87, 0.61);
  put('furniture:braided_rug', 4.69, 4.25, 1.24);
  put('furniture:armchair', 8.85, 5.39, 1.18, -1.88);
  put('furniture:piano', 8.92, 7, 1, -0.48);
  put('furniture:hall_runner', 7.09, 3.85);
  // A clear surface for persistent keepsakes. The card and the latest outing
  // are independent, so a new day never replaces the friend's postcard.
  for (const x of [3.91, 5.59]) for (const z of [3.26, 4.14]) parts.push(cyl(0.09, 0.055, 0.78, 8, '#814F36', { x, z }));
  parts.push(box(2.2, 0.14, 1.38, '#8E5036', { x: 4.75, z: 3.7, y: 0.76 }),
    box(2.25, 0.08, 1.44, '#D69556', { x: 4.75, z: 3.7, y: 0.9 }),
    box(0.87, 0.02, 1.46, '#A3373E', { x: 4.75, z: 3.7, y: 0.98 }));
  for (const z of [3.08, 4.32]) parts.push(box(0.85, 0.015, 0.04, '#FFF1D6', { x: 4.75, y: 1, z }));
  put('furniture:couple_photo', 3.94, 3.43, 1, 0.23, -0.3);
  for (let j = 0; j < 7; j++) for (let i = 0; i < 4; i++) {
    if ((i + j) % 2) parts.push(box(0.21, 0.005, 0.19, '#D06A51', { x: 4.43 + i * 0.21, y: 1.001, z: 3.1 + j * 0.2 }));
  }
  const card = mesh(group, letter());
  card.position.set(4.78, 1, 3.74);
  card.rotation.set(-0.31, 0.18, 0);
  const keepsakes = {};
  for (const kind of ['stamp', 'recipe', 'tea', 'flower']) {
    const display = [];
    if (kind === 'flower') {
      display.push(cyl(0.09, 0.174, 0.39, 8, '#3988A5'));
      for (let j = -1; j <= 1; j++) {
        display.push(cyl(0.025, 0.025, 0.41, 6, '#718740', { y: 0.36, rz: -j * 0.34 }),
          ball(0.12, j ? '#FF7984' : '#FFC53E', { y: 0.81 - Math.abs(j) * 0.09, x: 0.15 * j }));
      }
    } else if (kind === 'tea') {
      display.push(cyl(0.24, 0.2, 0.025, 14, '#E7F2ED'), cyl(0.155, 0.1, 0.2, 12, '#80BEC1', { y: 0.02 }),
        cyl(0.13, 0.13, 0.01, 12, '#974E29', { y: 0.215 }), ball(0.071, '#F8E8CE', { y: 0.14, x: 0.15 }));
    } else {
      display.push(box(0.43, 0.07, 0.58, kind === 'stamp' ? '#537787' : '#D6713B'),
        box(0.36, 0.02, 0.51, '#FCEBC7', { y: 0.07 }));
      if (kind === 'recipe') bread(display, 0, 0.18, 0);
      else for (let i = 0; i < 4; i++) display.push(box(0.125, 0.01, 0.17, ['#C6504F', '#6995B0', '#6F803D', '#D8A044'][i],
        { x: (i % 2) * 0.16 - 0.08, y: 0.091, z: Math.floor(i / 2) * 0.21 - 0.1 }));
    }
    const obj = mesh(group, merge(display));
    obj.position.set(5.5, 0.98, 3.57);
    keepsakes[kind] = obj;
  }
  return life => {
    card.visible = !!life.postcard;
    for (const [kind, obj] of Object.entries(keepsakes)) obj.visible = life.keepsake?.kind === kind;
  };
}

function indoors(group, put, zone) {
  const paper = { shop: ['#F9DEB3', '#F6CA91'], neighbor: ['#CADCD2', '#BBD2C9'], home: ['#F1E3C8', '#EAD6B4'] }[zone];
  mesh(group, roomGeometry({ paperA: paper[0], paperB: paper[1], memoryWall: false }));
  mesh(group, dresserHutchGeometry());
  const glass = mesh(group, merge([box(0.035, 1.42, 1.72, '#BFEAFF', { x: 0.02, y: 1.14, z: 5.5 })]),
    new THREE.MeshBasicMaterial({ vertexColors: true }));
  glass.castShadow = false;
  const parts = [];
  if (zone === 'shop') bakery(put, parts);
  if (zone === 'neighbor') postOffice(put, parts);
  const sync = zone === 'home' ? cottage(group, put, parts) : null;
  // A little fire at the back of each house.
  for (let i = 0; i < 5; i++) {
    parts.push(cone(0.13, 0.22 + rand(i) * 0.4, 7, i % 2 ? '#FFD453' : '#FF7732', { x: 4.6 + 0.19 * i, z: 0.64, y: 0.19 }));
  }
  mesh(group, merge(parts));
  return sync;
}

export function createScenery(zone) {
  const group = new THREE.Group();
  const { put, load } = collection(group);
  const sync = zone === 'street' ? outdoors(group, put) : indoors(group, put, zone);
  return { group, sync, ready: load() };
}
