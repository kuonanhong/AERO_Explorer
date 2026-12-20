// Original metre-scale training range. X = east, -Z = north, Y = altitude.
import * as T from 'three';
import { createCanvasView } from './scene-canvas.js';

const TAU = Math.PI * 2;
const skyColor = 0xd8eff3;
const water = w => w.mode === 'rescue';
const soccer = w => w.mode === 'soccer';
const colors = { blue: 0x168aff, red: 0xff4d3d, active: 0xffd139, inactive: 0x70e7ff, done: 0x67ddba };
const labelOf = i => String(i + 1).padStart(2, '0');
const clamp = T.MathUtils.clamp;

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function release(group) {
  const objects = new Set();
  group.traverse(o => {
    if (o.isInstancedMesh) objects.add(o);
    if (o.geometry && !o.isSprite) objects.add(o.geometry);
    if (o.material) {
      objects.add(o.material);
      if (o.material.map) objects.add(o.material.map);
    }
  });
  objects.forEach(o => o.dispose());
  group.clear();
}

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const result = new T.Mesh(geometry, material);
  result.position.set(x, y, z);
  parent.add(result);
  return result;
}

function flat(color, opacity = 1) {
  return new T.MeshBasicMaterial({color, transparent: opacity < 1, opacity,
    depthWrite: opacity === 1, side: T.DoubleSide});
}

function surface(draw, size = 1024, height = size) {
  const bitmap = document.createElement('canvas');
  bitmap.width = size;
  bitmap.height = height;
  draw(bitmap.getContext('2d'), size, height);
  const map = new T.CanvasTexture(bitmap);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Batch low-poly scenery by shape. Several thousand details take only a handful of draws.
function batch(parent, alpha = 1) {
  const shapes = {
    block: () => new T.BoxGeometry(),
    orb: () => new T.IcosahedronGeometry(0.54, 0),
    cone: () => new T.ConeGeometry(0.5, 1, 7),
    drum: () => new T.CylinderGeometry(0.5, 0.5, 1, 12),
    ring: () => new T.TorusGeometry(0.5, 0.022, 5, 24)
  };
  const items = new Map(), dummy = new T.Object3D();
  function add(shape, color, x, y, z, width, height, depth, ry = 0, rx = 0, rz = 0) {
    if (!items.has(shape)) items.set(shape, []);
    dummy.position.set(x, y, z);
    dummy.scale.set(width, height, depth);
    dummy.rotation.set(rx, ry, rz, 'YXZ');
    dummy.updateMatrix();
    items.get(shape).push([dummy.matrix.clone(), new T.Color(color)]);
  }
  function finish() {
    const paint = new T.MeshLambertMaterial({flatShading: true, transparent: alpha < 1,
      opacity: alpha, depthWrite: alpha === 1});
    for (const [shape, list] of items) {
      const group = new T.InstancedMesh(shapes[shape](), paint, list.length);
      list.forEach(([matrix, color], i) => {
        group.setMatrixAt(i, matrix);
        group.setColorAt(i, color);
      });
      parent.add(group);
    }
  }
  return {add, finish};
}

function groundTexture(w, rng) {
  const pitch = soccer(w), port = ['harbor', 'factory'].includes(w.map), flood = water(w);
  return surface((c, size) => {
    const paint = (color, x, z, width, depth) => {
      c.fillStyle = color;
      c.fillRect(x, z, width, depth);
    };
    function arc(x, z, r, start = 0, end = TAU) {
      c.beginPath();
      c.arc(x, z, r, start, end);
      c.stroke();
    }
    // Ground texture covers exactly 128 m; all marks use world coordinates.
    c.translate(size / 2, size / 2);
    c.scale(size / 128, size / 128);
    paint(flood ? '#4597a7' : pitch ? '#267c58' : port ? '#7f898a' :
      w.map === 'stadium' ? '#469668' : '#80a65c', -64, -64, 128, 128);
    if (!flood) for (let i = 0; i < 32; i++) {
      paint(i % 2 ? '#ffffff0c' : '#083e3d08', -64, i * 4 - 64, 128, 4);
    }
    if (w.map === 'forest' && !flood && !pitch) {
      // A meandering creek and gravel banks are painted flush with the training ground.
      c.beginPath();
      c.moveTo(-43, -66);
      c.bezierCurveTo(-13, -36, -61, -15, -42, 8);
      c.bezierCurveTo(-31, 24, -40, 49, -22, 66);
      for (const [color, width] of [['#729451',14], ['#d2c3a1',9], ['#57999c',7], ['#3c8791',4]]) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.stroke();
      }
      for (let i = 0; i < 95; i++) {
        const x = (rng() > 0.5 ? 1 : -1) * (41 + rng() * 21);
        const z = (rng() - 0.5) * 125;
        c.fillStyle = i % 2 ? '#32572d1e' : '#fbffa114';
        c.beginPath();
        c.ellipse(x, z, 2 + rng() * 5, rng() * 2.5, rng(), 0, TAU);
        c.fill();
      }
    }
    if (flood) {
      // Keep the three report sites recognizable from the air, with no fake obstacles.
      for (const site of w.markers.filter(m => m.type === 'report')) {
        c.save();
        c.translate(site.x, site.z);
        if (site.label.includes('道路')) {
          c.rotate(0.27);
          paint('#54777c', -4, -20, 8, 40);
          for (let z = -19; z < 20; z += 3) paint('#ebda93', -0.09, z, 0.18, 1.4);
          for (const sign of [-1,1]) paint('#b4cfc3', sign * 3.5, -20, 0.15, 40);
          paint('#35869ed4', -4, -5, 8, 10);
          for (let i = 0; i < 12; i++) paint('#d9f1f694', rng()*6 - 4, rng()*8 - 4, 1.8, 0.1);
        } else if (site.label.includes('屋頂')) {
          paint('#193d4666', -5, -3.5, 11.6, 9);
          paint('#ffdf9b', -5.5, -4, 11, 8);
          paint('#a9553e', -5.1, -3.6, 10.2, 7.2);
          for (let i = -5; i <= 5; i++) paint('#e78f6d', i - 0.08, -3.55, 0.16, 7.1);
          paint('#ffede1', -2.1, -0.55, 4.2, 1.1);
          paint('#ffede1', -0.55, -2.1, 1.1, 4.2);
        } else {
          paint('#d5d0b2', -7, -5, 14, 10);
          paint('#578464', -6.75, -4.75, 13.5, 9.5);
          for (const sign of [-1,1]) {
            paint('#ecf2de', 5.15 * sign - 0.96, -3.8, 1.92, 7.6);
            paint('#a2c6c4', 5.15 * sign, -3.8, 0.96, 7.6);
          }
        }
        c.restore();
      }
      paint('#2c5860', -4.2, 25.8, 8.4, 8.4);
      paint('#788987', -4, 26, 8, 8);
    }
    for (let i = 0; i < 6800; i++) {
      const x = rng() * 128 - 64, z = rng() * 128 - 64;
      paint(rng() > 0.5 ? '#ffffff1c' : '#002f3415', x, z,
        flood ? 0.3 + rng() * 2 : 0.09 + rng() * 0.32, 0.08 + rng() * 0.1);
    }
    if (pitch) {
      // Centre stripe, penalty boxes, posts and dead-ball circles.
      for (let i = 0; i < 11; i++) paint(i % 2 ? '#ffffff13' : '#003e3822', -12, -22 + i * 4, 24, 4);
      c.strokeStyle = '#e2ffe6';
      c.lineWidth = 0.18;
      c.strokeRect(-12, -22, 24, 44);
      arc(0, 0, 4.3);
      paint('#e2ffe6', -12, -0.09, 24, 0.18);
      for (const side of [-1, 1]) {
        c.strokeRect(-6, side * 22, 12, -side * 8);
        c.strokeRect(-3.5, side * 22, 7, -side * 3);
        paint(side < 0 ? '#ff745dcc' : '#179ff4cc', -12, side * 22, 24, side * 1.2);
        arc(0, side * 16, 0.24);
        arc(0, side * 19, 2.5);
      }
    } else {
      if (w.map === 'school' && !flood) {
        c.strokeStyle = '#c6704b';
        c.lineWidth = 8;
        c.beginPath();
        c.roundRect(-29, -47, 58, 94, 28);
        c.stroke();
        c.lineWidth = 0.12;
        c.strokeStyle = '#fff1cd';
        for (let i = -4; i <= 4; i += 1.6) {
          c.beginPath();
          c.roundRect(-29 - i, -47 - i, 58 + i * 2, 94 + i * 2, 28 + i);
          c.stroke();
        }
      }
      if (port && !flood) {
        for (let n = -10; n <= 10; n++) {
          paint('#162f3828', n * 6, -64, 0.09, 128);
          paint('#162f3828', -64, n * 6, 128, 0.09);
        }
        for (const s of [-1, 1]) {
          paint('#e8bb5d', s * 44, -54, 0.16, 108);
          paint('#e8bb5d', s * 44 + 0.4, -54, 0.16, 108);
        }
      }
      c.strokeStyle = '#f3fff26b';
      c.lineWidth = 0.12;
      c.setLineDash([0.5, 0.45]);
      c.strokeRect(-52, -55, 104, 110);
      c.setLineDash([]);
      for (let z = -50; z <= 50; z += 10) {
        for (let x = -50; x <= 50; x += 10) {
          paint('#f0fff476', x - 0.45, z - 0.07, 0.9, 0.14);
          paint('#f0fff476', x - 0.07, z - 0.45, 0.14, 0.9);
        }
      }
      // Mark the gate entrance side and its projected centre for top-down pilots.
      w.gates.forEach(g => {
        c.save();
        c.translate(g.x, g.z);
        c.rotate(g.yaw);
        paint('#062f3f52', -g.r-0.35, -0.16, 2*g.r+0.7, 0.32);
        c.lineWidth = 0.25;
        c.strokeStyle = '#fff8da';
        for (let n = 1; n <= 3; n++) {
          c.beginPath();
          c.moveTo(-1.2, n*1.2 + 0.8);
          c.lineTo(0, n*1.2 + 0.18);
          c.lineTo(1.2, n*1.2 + 0.8);
          c.stroke();
        }
        c.restore();
      });
      // Mark a small landing pad on the southern side and a north arrow.
      c.strokeStyle = '#fff6be';
      c.lineWidth = 0.24;
      arc(0, 30, 2.5);
      for (const x of [-0.84, 0.55]) paint('#fff6be', x, 28.65, 0.29, 2.7);
      paint('#fff6be', -0.68, 29.82, 1.36, 0.3);
      for (let n = 0; n < 3; n++) {
        c.beginPath();
        c.moveTo(-1.25, 26 - n);
        c.lineTo(0, 25.45 - n);
        c.lineTo(1.25, 26 - n);
        c.stroke();
      }
    }
  }, 1536);
}

function buildLand(parent, w) {
  const rng = randomSource(1994), {add, finish} = batch(parent);
  const pitch = soccer(w), stadium = pitch || w.map === 'stadium';
  const flood = water(w), port = w.map === 'harbor';
  const ground = mesh(parent, new T.PlaneGeometry(128, 128),
    new T.MeshBasicMaterial({map: groundTexture(w, rng)}));
  ground.rotation.x = -Math.PI / 2;
  mesh(parent, new T.PlaneGeometry(1000, 1000),
    flat(port ? 0x428e9f : 0x779563), 0, -0.15).rotation.x = -Math.PI / 2;
  const sky = new T.SphereGeometry(400, 32, 20);
  const positions = sky.getAttribute('position'), gradient = [];
  const skyBase = new T.Color(skyColor), skyTop = new T.Color(flood ? 0x6889a3 : 0x408ec8);
  for (let i = 0; i < positions.count; i++) {
    const k = clamp(positions.getY(i) / 320, 0, 1);
    const shade = skyBase.clone().lerp(skyTop, Math.sqrt(k));
    gradient.push(shade.r, shade.g, shade.b);
  }
  sky.setAttribute('color', new T.Float32BufferAttribute(gradient, 3));
  const dome = mesh(parent, sky, new T.MeshBasicMaterial({side: T.BackSide, vertexColors: true, fog: false}));
  dome.frustumCulled = false;
  for (let i = 0; i < 28; i++) {
    const a = i * TAU / 28;
    const x = Math.cos(a) * 125, z = Math.sin(a) * 125, y = 36 + rng() * 28;
    for (let p = 0; p < 4; p++) {
      const s = rng() * 7 + 5;
      add('orb', 0xfffdf5, x + (p - 1.5) * 7, y + rng() * 2, z, s * 2, s * 0.6, s);
    }
  }
  for (let i = 0; i < 92; i++) {
    const a = (i + rng()) * TAU / 46, d = i < 46 ? 206 : 148;
    if (port && Math.cos(a) > 0.66) continue;
    const h = (i < 46 ? 42 : 24) + rng() * (port ? 24 : 56);
    add('cone', i < 46 ? 0x6b8896 : (i % 2 ? 0x457d78 : 0x4d8074),
      Math.cos(a) * d, h * 0.4 - 10, Math.sin(a) * d,
      58 + rng() * 30, h, 55 + rng() * 25, a, 0, (rng() - 0.5) * 0.35);
  }
  if (port) {
    // Taiwan's west-coast warehouse and shipping quays. Leave a clear practice volume.
    const paints = [0xcf5e3b, 0xe3a63a, 0x468cb4, 0x5b9790, 0xe1e6de];
    for (let i = 0; i < 38; i++) {
      const side = i % 2 ? -1 : 1;
      const x = i < 18 ? side * (65 + rng() * 25) : (rng() - 0.5) * 134;
      const z = i < 18 ? (rng() - 0.5) * 116 : side * (66 + rng() * 30);
      const h = 2.5 + rng() * (flood ? 9 : 4);
      add('block', flood ? 0xe9e1cd : 0xb5c7c5, x, h / 2, z, 10, h, 8);
      add('block', paints[i % paints.length], x, h + 0.25, z, 10.6, 0.5, 8.5);
      for (const delta of [-1, 1]) {
        add('block', 0x285367, x, h * 0.65, z + 4.03 * delta, 7.6, 1, 0.09);
        add('block', 0x285367, x + 5.03 * delta, h * 0.65, z, 0.09, 1, 5.2);
      }
      if (flood && i % 6 === 0) {
        add('block', 0xff533c, x, h + 0.55, z, 4.5, 0.1, 1.4);
        add('block', 0xff533c, x, h + 0.55, z, 1.4, 0.1, 4.5);
      }
    }
    for (const x of [-82, -65, 70]) {
      const z = x + 9;
      add('block', 0xe6883b, x, 10, z, 1.7, 20, 1.7);
      add('block', 0xf6a442, x, 20, z, 32, 1.2, 1.5);
      add('block', 0x253b47, x + 12, 14, z, 0.17, 12, 0.17);
      add('block', 0x164657, x - 3, 20, z, 4, 3.7, 3.7);
      add('block', 0xd45734, x + 12, 8, z, 6, 2.5, 2.5);
    }
    for (let i = 0; i < 50; i++) {
      const x = 60 + rng() * 30, h = 2 + rng() * 6;
      add('block', paints[i % paints.length], x, h / 2, rng() * 104 - 52, 4, h, 7);
    }
  }
  if (['school', 'factory'].includes(w.map) && !pitch) {
    const school = w.map === 'school';
    for (let side = 0; side < 4; side++) {
      const a = side * Math.PI / 2, s = Math.sin(a), c = Math.cos(a);
      const piece = (color, p, h, d, width, height, depth) =>
        add('block', color, s * d + p * c, h, c * d - p * s, width, height, depth, a);
      piece(school ? 0xe5c898 : 0x8d9fad, 0, 7, 67, 70, 14, 12);
      piece(school ? 0xa14834 : 0x326573, 0, 14.5, 67, 72, 1, 13.5);
      for (let floor = 0; floor < 3; floor++) {
        if (school) piece(0xfff7e5, 0, 4.25 * floor + 0.36, 60, 70, 0.42, 3);
        for (let k = -30; k <= 30; k += 5)
          piece(0x295369, k, 4.25 * floor + 2.65, 60.85, 3.9, 2.1, 0.42);
      }
      if (!school) {
        const x = s * 74 + c * 29, z = c * 74 - s * 29;
        for (let i = 0; i < 6; i++) add('drum', i % 2 ? 0xcf6539 : 0xfff1d6, x, 2.5 + i * 5, z, 4, 5, 4);
        for (let i = -3; i <= 3; i++) piece(0x264661, i * 9, 15.55, 67, 8.6, 0.9, 9);
      }
    }
  }
  if (stadium && !flood) {
    for (let side = 0; side < 4; side++) {
      const a = side * Math.PI / 2, s = Math.sin(a), c = Math.cos(a);
      const edge = pitch ? (side % 2 ? 17 : 26) : 59;
      const span = pitch ? (side % 2 ? 43 : 29) : 96;
      for (let level = 0; level < 8; level++) {
        const d = edge + level * 1.1;
        add('block', level % 2 ? 0x31556b : 0x4f8398, s * d, level * 0.45, c * d,
          span, 1, 1.3, a);
        for (let n = 0; n < span; n++) {
          const p = (n - span / 2) * 0.96;
          if (n % 11 < 2 || rng() > 0.8) continue;
          add('block', [0x78c2d1, 0xeeeeed, 0x306693, 0xef773a][n % 4],
            s * d + p * c, level * 0.45 + 0.72, c * d - p * s, 0.68, 0.55, 0.5, a);
        }
      }
      for (const p of [-span * 0.41, span * 0.41]) {
        const x = s * (edge + 6) + p * c, z = c * (edge + 6) - p * s;
        add('drum', 0xe3e7e0, x, 6.6, z, 0.25, 13.2, 0.25);
        add('block', 0xfff7c2, x, 13, z, 3.4, 1.6, 0.5, a, -0.33);
      }
    }
  }
  for (let n = 0; n < (port ? 42 : 420); n++) {
    const x = rng() * 210 - 105, z = rng() * 210 - 105;
    if ((Math.abs(x) < 59 && Math.abs(z) < 62) || (port && x > 0)) continue;
    const h = 4 + rng() * 11;
    add('drum', 0x755b3f, x, h * 0.28, z, 0.47, h * 0.6, 0.47);
    const leaf = [0x2d7858, 0x34734e, 0x469352, 0x70a64b][n % 4];
    add('cone', leaf, x, h * 0.55, z, h * 0.6, h * 0.65, h * 0.6);
    add('cone', leaf, x, h * 0.82, z, h * 0.46, h * 0.57, h * 0.46);
  }
  // Eye-height boundary flags make proximity to the geofence easy to read.
  const bx = pitch ? 12.35 : 52.5, bz = pitch ? 22.35 : 55.5;
  for (const sign of [-1, 1]) for (let k = -4; k <= 4; k++) {
    for (const [x, z] of [[sign * bx, bz * k / 4], [bx * k / 4, sign * bz]]) {
      add('drum', 0xfbfff5, x, 0.63, z, 0.08, 1.26, 0.08);
      add('block', k % 2 ? 0xff8244 : 0x17445f, x, 1.34, z, 0.48, 0.5, 0.08);
    }
  }
  finish();
  return dome;
}

function placard(parent, label, width, y, color) {
  const map = surface((ctx, w, h) => {
    ctx.fillStyle = '#0a2634';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
    ctx.fillRect(0, h - 9, w, 9);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 78px system-ui, sans-serif';
    ctx.fillText(String(label), w / 2, h * 0.45, w * 0.87);
  }, 256, 114);
  const sprite = new T.Sprite(new T.SpriteMaterial({map, depthWrite: false}));
  sprite.position.y = y;
  sprite.scale.set(width, width * 114 / 256, 1);
  parent.add(sprite);
  return sprite;
}

function buildGate(parent, gate, index, pitch) {
  const group = new T.Group(), r = gate.r;
  parent.add(group);
  group.position.set(gate.x, gate.y, gate.z);
  group.rotation.y = -gate.yaw;
  const base = pitch ? gate.z < 0 ? colors.red : colors.blue : colors.inactive;
  const accent = flat(base), dark = flat(0x103041), white = flat(0xfffefa);
  const radius = r + 0.13;
  mesh(group, new T.TorusGeometry(radius, 0.145, 8, 56), accent);
  const bands = new T.InstancedMesh(new T.TorusGeometry(radius, 0.156, 8, 4, TAU / 28), white, 8);
  for (let i = 0; i < 8; i++) {
    bands.setMatrixAt(i, new T.Matrix4().makeRotationZ(i * TAU / 8 - TAU / 56));
    bands.setColorAt(i, i % 2 ? dark.color : white.color);
  }
  group.add(bands);
  if (!pitch) {
    for (const side of [-1, 1]) {
      const x = side * radius;
      mesh(group, new T.CylinderGeometry(0.058, 0.1, gate.y, 6), dark, x, -gate.y / 2);
      mesh(group, new T.CylinderGeometry(0.29, 0.39, 0.23, 8), accent, x, -gate.y + 0.115);
    }
  }
  const label = placard(group, pitch ? gate.z < 0 ? '紅' : '藍' : labelOf(index),
    r * 0.72, r + 0.57, base);
  const halo = mesh(group, new T.RingGeometry(r + 0.35, r + 0.45, 48), flat(colors.active, 0.65));
  return (active, t) => {
    halo.visible = active;
    label.visible = active || pitch;
    accent.color.setHex(active && !pitch ? colors.active : base);
    if (active) halo.scale.setScalar(1 + Math.sin(t * 4) * 0.025);
  };
}

function buildMarker(parent, marker, index) {
  const group = new T.Group(), r = marker.r || 2;
  group.position.set(marker.x, 0, marker.z);
  parent.add(group);
  const line = flat(colors.active), glow = flat(colors.active, 0.15);
  mesh(group, new T.RingGeometry(r * 0.9, r, 44), line, 0, 0.04).rotation.x = -Math.PI / 2;
  mesh(group, new T.CircleGeometry(r, 32), glow, 0, 0.025).rotation.x = -Math.PI / 2;
  const column = mesh(group, new T.CylinderGeometry(r * 0.17, r * 0.58, 1, 18, 1, true), glow);
  const beacon = mesh(group, new T.OctahedronGeometry(0.28), line);
  const label = placard(group, marker.label || labelOf(index), clamp(r * 1.1, 1.9, 4), 0, colors.active);
  return (m, active, t, visible, nearby) => {
    if (!(group.visible = visible)) return;
    const y = Math.max(0.6, m.y || 0);
    const color = m.done ? colors.done : active ? colors.active : colors.inactive;
    line.color.setHex(color);
    glow.color.setHex(color);
    column.position.y = y / 2;
    column.scale.y = y;
    beacon.position.y = y + Math.sin(t * 3 + index) * 0.12;
    beacon.rotation.y = t * 2;
    label.position.y = y + 0.95;
    label.visible = !m.done && active && !nearby;
    column.visible = beacon.visible = !m.done && !nearby;
  };
}

function airframe(parent, craft, alpha = 1) {
  const root = new T.Group(), {add, finish} = batch(root, alpha);
  parent.add(root);
  const dark = 0x1f303b, accent = alpha < 1 ? colors.inactive : 0x15d8cd;
  if (craft === 'wing') {
    add('orb', 0xeeeeef, 0, 0, 0, 0.23, 0.22, 1.2);
    for (const side of [-1, 1]) {
      add('block', 0xf2f2e6, side * 0.39, 0, -0.03, 0.87, 0.07, 0.32, -side * 0.24);
      add('block', 0xf07236, side * 0.77, 0.04, 0.06, 0.08, 0.13, 0.32, -side * 0.24);
    }
    add('block', accent, 0, 0.03, 0.42, 0.56, 0.04, 0.17);
    add('block', dark, 0, 0.15, 0.42, 0.042, 0.26, 0.20);
    add('orb', 0x39667e, 0, 0.083, -0.24, 0.14, 0.16, 0.33);
  } else {
    const count = craft === 'hexa' ? 6 : 4;
    const body = craft === 'camera' ? 0xe9f5f6 : dark;
    add('block', body, 0, 0, 0, 0.26, 0.13, 0.4);
    add('block', accent, 0, 0.09, 0.02, 0.19, 0.07, 0.27);
    add('block', 0xff6b35, 0, 0.012, 0.21, 0.18, 0.05, 0.03);
    add('orb', dark, 0, -0.08, -0.21, 0.17, 0.19, 0.18);
    for (let i = 0; i < count; i++) {
      const a = (i + 0.5) * TAU / count, x = 0.36 * Math.sin(a), z = 0.36 * Math.cos(a);
      add('block', body, x / 2, 0, z / 2, 0.067, 0.067, 0.40, a);
      add('drum', accent, x, 0.012, z, 0.089, 0.13, 0.089);
      add('drum', dark, x, 0.08, z, 0.31, 0.012, 0.31);
      add('ring', 0xc4d8dd, x, 0.08, z, 0.31, 0.31, 0.31, 0, Math.PI / 2);
    }
    if (craft === 'ball') {
      for (let n = 0; n < 5; n++) add('ring', 0x27abff, 0, 0, 0, 1.15, 1.15, 1.15, n * Math.PI / 5);
      add('ring', 0xe9fcff, 0, 0, 0, 1.15, 1.15, 1.15, 0, Math.PI / 2);
    }
    if (craft === 'hexa' || craft === 'camera') {
      for (const side of [-1, 1]) {
        add('block', dark, side * 0.18, -0.145, 0, 0.032, 0.29, 0.034);
        add('block', dark, side * 0.18, -0.28, 0, 0.04, 0.04, 0.36);
      }
    }
  }
  finish();
  root.scale.setScalar(craft === 'micro' ? 0.68 : craft === 'hexa' ? 1.32 : 1);
  return root;
}

function pose(obj, p) {
  obj.position.set(p.x, p.y, p.z);
  obj.rotation.set(-(p.pitch || 0), -(p.yaw || 0), -(p.roll || 0), 'YXZ');
}

// Separate instancing keeps the number of draws constant as LAN participants join.
function traffic(parent) {
  const body = new T.InstancedMesh(new T.OctahedronGeometry(0.5), flat(colors.blue), 64);
  const cage = new T.InstancedMesh(new T.TorusGeometry(0.51, 0.034, 5, 22), flat(0xffffff), 64 * 3);
  const shadow = new T.InstancedMesh(new T.CircleGeometry(0.5, 16), flat(0x0e2537, 0.32), 64);
  const dummy = new T.Object3D(), color = new T.Color();
  body.material.color.setHex(0xffffff);
  for (const m of [body, cage, shadow]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    parent.add(m);
  }
  return (bots, pitch) => {
    body.count = shadow.count = Math.min(64, bots.length);
    cage.count = 0;
    for (let i = 0; i < body.count; i++) {
      const b = bots[i];
      pose(dummy, b);
      dummy.scale.set(b.craft === 'wing' ? 1.8 : 0.93, 0.42, 0.85);
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);
      color.setHex(b.team === 'red' ? colors.red : colors.blue);
      body.setColorAt(i, color);
      if (pitch || b.craft === 'ball') {
        dummy.scale.setScalar(1);
        for (let k = 0; k < 3; k++) {
          dummy.rotation.set(k === 2 ? Math.PI / 2 : 0, k * Math.PI / 2 - (b.yaw || 0), 0);
          dummy.updateMatrix();
          cage.setMatrixAt(cage.count, dummy.matrix);
          cage.setColorAt(cage.count++, color);
        }
      }
      dummy.position.y = 0.04;
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      shadow.setMatrixAt(i, dummy.matrix);
    }
    for (const m of [body, cage, shadow]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  };
}

function rainCloud() {
  const rng = randomSource(54);
  const streaks = [];
  for (let i = 0; i < 3200; i++) {
    const x = rng() * 78 - 39, y = rng() * 68 - 26, z = rng() * 78 - 39;
    streaks.push(x, y, z, x + 0.09, y - 0.53, z);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(streaks, 3));
  return new T.LineSegments(geometry, new T.LineBasicMaterial({color: 0xcceaff,
    transparent: true, opacity: 0.42, depthWrite: false}));
}

function positionCamera(camera, w, mode, aspect) {
  const p = w.player, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  const fov = clamp(Number(w.fov) || 85, 45, 135);
  camera.aspect = aspect;
  camera.fov = mode === 'top' ? 64 : mode === 'chase' ? 65 :
    clamp(2 * Math.atan(Math.tan(fov * Math.PI / 360) / Math.sqrt(Math.max(0.6, aspect))) * 180 / Math.PI, 38, 130);
  camera.updateProjectionMatrix();
  if (mode === 'top') {
    camera.position.set(p.x, p.y + (soccer(w) ? 21 : 33), p.z);
    camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
  } else if (mode === 'chase') {
    camera.position.set(p.x - 3.9 * s, p.y + 1.65, p.z + 3.9 * c);
    camera.lookAt(p.x + 3.1 * s, p.y + 0.48, p.z - 3.1 * c);
  } else {
    pose(camera, p);
    camera.position.y += 0.24;
    camera.rotateX((Number(w.tilt) || 0) * Math.PI / 180);
  }
  camera.updateMatrixWorld();
}

function buildRange(scene, w) {
  const land = new T.Group();
  scene.add(land);
  const dome = buildLand(land, w);
  const gates = w.gates.map((g, i) => buildGate(land, g, i, soccer(w)));
  const markers = w.markers.map((m, i) => buildMarker(land, m, i));
  const player = airframe(land, w.craft), ghost = airframe(land, w.craft, 0.38);
  const showTraffic = traffic(land);
  const shadow = mesh(land, new T.CircleGeometry(0.56, 24), flat(0x0f2030, 0.43));
  shadow.rotation.x = -Math.PI / 2;
  return {
    update(state, mode, t, camera) {
      const p = state.player, active = state.target;
      dome.position.copy(camera.position);
      pose(player, p);
      player.position.y = Math.max(p.y, state.craft === 'ball' ? 0.57 : 0.32);
      player.visible = mode === 'chase' || mode === 'top';
      ghost.visible = !!state.ghost;
      if (ghost.visible) pose(ghost, state.ghost);
      shadow.position.set(p.x, 0.06, p.z);
      shadow.material.opacity = 0.48 - Math.min(p.y * 0.02, 0.35);
      shadow.scale.setScalar(1 + p.y * 0.027);
      showTraffic(state.bots || [], soccer(state));
      gates.forEach((draw, i) => draw(i === active, t));
      // Multiple exam stages may use precisely the same pad.
      markers.forEach((draw, i) => {
        const m = state.markers[i];
        let visible = i >= active;
        for (let n = active; visible && n < i; n++) {
          const prev = state.markers[n];
          if (prev.x === m.x && prev.z === m.z) visible = false;
        }
        draw(m, i === active, t, visible, Math.hypot(p.x-m.x,p.z-m.z) < m.r + 1.2);
      });
    },
    dispose() { scene.remove(land); release(land); }
  };
}

export function createScene(canvas) {
  const camera = new T.PerspectiveCamera(65, 1, 0.045, 600);
  const options = {alpha: false, antialias: true, powerPreference: 'high-performance'};
  const context = canvas.getContext('webgl2', options);
  if (!context) return createCanvasView(canvas, camera, positionCamera);
  const renderer = new T.WebGLRenderer({canvas, context, ...options});
  const scene = new T.Scene(), stereo = new T.StereoCamera();
  stereo.aspect = 0.5;
  scene.background = new T.Color(skyColor);
  scene.fog = new T.Fog(skyColor, 55, 220);
  const sky = new T.HemisphereLight(0xe2f5ff, 0xa7ac9e, 2.15);
  const sun = new T.DirectionalLight(0xfff2d6, 1.98);
  sun.position.set(-37, 65, 25);
  const rain = rainCloud();
  scene.add(sky, sun, rain);
  let range, signature, custom, width, height;
  function render(w, mode = 'fpv', t = 0) {
    const dpr = w.quality === 'low' ? 0.82 : Math.min(window.devicePixelRatio || 1, 1.65);
    const x = Math.max(2, Math.round(canvas.clientWidth * dpr));
    const y = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (x !== width || y !== height) {
      width = x;
      height = y;
      renderer.setSize(width, height, false);
    }
    // Keep external teacher-supplied geometry out of range cleanup.
    if (custom !== (w.scenery || null)) {
      if (custom) scene.remove(custom);
      custom = w.scenery?.isObject3D ? w.scenery : null;
      if (custom) scene.add(custom);
    }
    const key = [w.map, w.mode, w.craft, w.difficulty, w.subject, w.route, w.gates.length, w.markers.length].join('|');
    if (key !== signature) {
      range?.dispose();
      range = buildRange(scene, w);
      signature = key;
    }
    positionCamera(camera, w, mode, width / height);
    range.update(w, mode, t, camera);
    const mist = w.weather === 'mist', rains = w.weather === 'rain';
    scene.fog.near = mist ? 6 : rains ? 19 : 55;
    scene.fog.far = mist ? 74 : rains ? 115 : 240;
    scene.fog.color.setHex(rains ? 0x95afbf : mist ? 0xdce7eb : skyColor);
    sun.intensity = rains ? 0.7 : 1.98;
    rain.visible = rains;
    if (rains) rain.position.set(camera.position.x, camera.position.y - (t * 16) % 13, camera.position.z);
    if (mode === 'stereo') {
      stereo.update(camera);
      renderer.setScissorTest(true);
      const half = Math.floor(width / 2);
      for (const [eye, left] of [[stereo.cameraL, 0], [stereo.cameraR, half]]) {
        const span = left ? width - half : half;
        renderer.setViewport(left, 0, span, height);
        renderer.setScissor(left, 0, span, height);
        renderer.render(scene, eye);
      }
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
    } else renderer.render(scene, camera);
  }
  function dispose() {
    if (custom) scene.remove(custom);
    range?.dispose();
    release(scene);
    renderer.dispose();
  }
  return {webgl: true, render, dispose};
}
