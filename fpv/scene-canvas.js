// Software projection for devices without WebGL 2. Navigation uses the same camera,
// target planes and physical coordinates as the GPU view.
import { StereoCamera } from 'three';

const tau = Math.PI * 2;
const {cos, sin, max, min} = Math;
const circle = (cx, cy, cz, r, yaw = null) => Array.from({length: 41}, (_, i) => {
  const u = r * cos(i * tau / 40), v = r * sin(i * tau / 40);
  return yaw === null ? [cx + u, cy, cz + v] : [cx + u * cos(yaw), cy + v, cz + u * sin(yaw)];
});

export function createCanvasView(canvas, camera, positionCamera) {
  const ctx = canvas.getContext('2d');
  const stereo = new StereoCamera();
  stereo.aspect = 0.5;
  let width, height, view, lens, focal;
  function transform([x, y, z]) {
    return [
      x * view[0] + y * view[4] + z * view[8] + view[12],
      x * view[1] + y * view[5] + z * view[9] + view[13],
      -(x * view[2] + y * view[6] + z * view[10] + view[14])
    ];
  }
  function plot([x, y, d]) {
    return [(1 - lens[8]) * width / 2 + focal * x / d, height / 2 - focal * y / d, d];
  }
  function point(p) {
    const cameraPoint = transform([p.x, p.y, p.z]);
    if (cameraPoint[2] > 0.045) return plot(cameraPoint);
    return null;
  }
  // Clip segments on the near plane so hoops remain open when flying through.
  function path(points, color, lineWidth = 0) {
    const near = 0.045;
    ctx.beginPath();
    let a = transform(points[lineWidth ? 0 : points.length - 1]);
    if (a[2] >= near) {
      const [x, y] = plot(a);
      ctx.moveTo(x, y);
    }
    for (const world of points) {
      const b = transform(world);
      if ((a[2] < near) !== (b[2] < near)) {
        const t = (near - a[2]) / (b[2] - a[2]);
        const [x, y] = plot([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), near]);
        if (lineWidth && a[2] < near) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      if (b[2] >= near) {
        const [x, y] = plot(b);
        ctx.lineTo(x, y);
      }
      a = b;
    }
    if (lineWidth) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  function title(p, text) {
    const xy = point(p);
    if (!xy || xy[2] < 0.2) return;
    const [x, y] = xy;
    ctx.font = 'bold ' + Math.round(max(12, min(18, height / 34))) + 'px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = ctx.measureText(text).width;
    ctx.fillStyle = '#0b2539dc';
    ctx.fillRect(x - size / 2 - 7, y - 12, size + 14, 24);
    ctx.fillStyle = '#ffdd60';
    ctx.fillText(text, x, y);
  }
  function drone(p, color, craft) {
    const xy = point(p);
    if (!xy) return;
    const [x, y, depth] = xy, r = max(3, min(140, 0.55 * focal / depth));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.roll || 0);
    ctx.fillStyle = '#142936';
    ctx.fillRect(-r * 0.87, -r * 0.09, r * 1.74, r * 0.18);
    ctx.fillStyle = color;
    ctx.fillRect(-r * 0.27, -r * 0.25, r * 0.54, r * 0.5);
    if (craft === 'ball') {
      ctx.strokeStyle = color;
      ctx.lineWidth = max(1.5, r / 12);
      for (const n of [1, 0.46]) {
        ctx.beginPath();
        ctx.ellipse(0, 0, r * n, r, 0, 0, tau);
        ctx.stroke();
      }
    } else if (craft === 'wing') {
      ctx.fillRect(-r * 1.45, -r * 0.16, r * 2.9, r * 0.32);
      ctx.fillRect(-r * 0.06, -r * 0.46, r * 0.12, r * 0.55);
    } else for (const side of [-1, 1]) {
      ctx.fillRect(side * r * 0.73 - r * 0.22, -r * 0.19, r * 0.44, r * 0.13);
    }
    ctx.restore();
  }
  function draw(w, mode, t, cam, size) {
    width = size;
    height = canvas.height;
    view = cam.matrixWorldInverse.elements;
    lens = cam.projectionMatrix.elements;
    focal = height * lens[5] / 2;
    const pitch = w.mode === 'soccer', flood = w.mode === 'rescue';
    const rain = w.weather === 'rain', mist = w.weather === 'mist';
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, rain ? '#7395a7' : '#67b3e3');
    sky.addColorStop(0.53, '#d7eeef');
    sky.addColorStop(1, '#b2e5f6');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    const apron = ['harbor', 'factory'].includes(w.map);
    path([[-500,0,-500],[500,0,-500],[500,0,500],[-500,0,500]],
      flood ? '#3f8c9b' : pitch ? '#297c55' : apron ? '#828e90' : '#78a364');
    for (let i = -16; i < 16; i += 2) {
      path([[-64,0,i*4],[64,0,i*4],[64,0,i*4+4],[-64,0,i*4+4]], '#ffffff0d');
    }
    const bx = pitch ? 12 : 52, bz = pitch ? 22 : 55;
    for (let i = -50; i <= 50; i += 10) {
      if (!pitch) {
        path([[-bx,0,i],[bx,0,i]], '#e8ffff45', 1);
        path([[i,0,-bz],[i,0,bz]], '#e8ffff45', 1);
      }
    }
    path([[-bx,0,-bz],[bx,0,-bz],[bx,0,bz],[-bx,0,bz],[-bx,0,-bz]], '#f9ffdcbc', 2);
    if (pitch) {
      path([[-bx,0,0],[bx,0,0]], '#e0f9ea', 2);
      path(circle(0,0,0,4.3), '#e0f9ea', 2);
      for (const side of [-1, 1]) path([[-6,0,22*side],[-6,0,14*side],[6,0,14*side],[6,0,22*side]], '#e0f9ea', 2);
    } else path(circle(0, 0, 30, 2.5), '#fbecab', 3);
    // Ridges, buildings or a tree line give each practice venue a horizon.
    for (let i = 0; i < 38; i++) {
      const a = i * tau / 38, x = sin(a) * 154, z = cos(a) * 154;
      const dx = cos(a) * 38, dz = -sin(a) * 38;
      path([[x-dx,0,z-dz],[x,28+sin(7*i)*17,z],[x+dx,0,z+dz]], i%2 ? '#799c98' : '#689592');
    }
    for (let i = 0; i < 72; i++) {
      const a = i * tau / 72, x = sin(a) * 85, z = cos(a) * 85;
      const dx = cos(a) * 4, dz = -sin(a) * 4, h = 8 + sin(17*i) * 3;
      const tree = w.map === 'forest' && !flood && !pitch;
      if (tree) path([[x-dx,0,z-dz],[x,h,z],[x+dx,0,z+dz]], i%2 ? '#367750' : '#427d4e');
      else {
        path([[x-dx,0,z-dz],[x-dx,h,z-dz],[x+dx,h,z+dz],[x+dx,0,z+dz]], pitch ? '#31596b' : '#d3d7cd');
        path([[x-dx,h,z-dz],[x+dx,h,z+dz]], i%3 ? '#40728c' : '#df734d', 4);
      }
    }
    if (mist || rain) {
      ctx.fillStyle = mist ? '#e9f6fc68' : '#7995af44';
      ctx.fillRect(0,0,width,height);
    }
    for (let i = w.markers.length - 1; i >= w.target; i--) {
      const m = w.markers[i], selected = i === w.target;
      const color = selected ? '#ffdb40' : '#97e8ef';
      path(circle(m.x,0,m.z,m.r), color, selected ? 4 : 2);
      if (selected && Math.hypot(w.player.x-m.x,w.player.z-m.z) >= m.r + 1.2) {
        path([[m.x,0,m.z],[m.x,m.y,m.z]], color, 3);
        title({...m, y:m.y + 1}, m.label);
      }
    }
    const drawGate = (g, i) => {
      const depth = transform([g.x,g.y,g.z])[2];
      const line = clampLine(0.24 * focal / max(0.1, depth));
      const outline = circle(g.x,g.y,g.z,g.r,g.yaw);
      if (!pitch) for (const side of [-1,1]) {
        const x = g.x + cos(g.yaw)*side*g.r, z = g.z + sin(g.yaw)*side*g.r;
        path([[x,0,z],[x,g.y,z]], '#153045', max(1,line/2));
      }
      path(outline, '#153045', line + 3);
      path(outline, pitch ? (g.z < 0 ? '#ff5943' : '#1485ff') : i === w.target ? '#ffdc45' : '#83e7f1', line);
      if (i === w.target) title({...g,y:g.y+g.r+0.6}, pitch ? '紅' : String(i+1));
    };
    const clampLine = v => max(2, min(v, 48));
    w.gates.forEach((g,i) => { if (i !== w.target) drawGate(g,i); });
    if (w.gates[w.target]) drawGate(w.gates[w.target], w.target);
    for (const bot of w.bots || []) drone(bot, bot.team === 'red' ? '#ff5541' : '#298aff', pitch ? 'ball' : bot.craft);
    if (w.ghost) drone(w.ghost, '#a2eff7', w.craft);
    if (mode === 'chase' || mode === 'top') {
      const p = w.player;
      path(circle(p.x,0,p.z,0.52), '#0b253b72');
      drone({...p,y:max(0.3,p.y)}, pitch ? '#298aff' : '#30ffe4', w.craft);
    }
    if (rain) for (let i = 0; i < 120; i++) {
      ctx.fillStyle = '#e4f4ff90';
      ctx.fillRect((i*83.6)%width,(i*49.1+t*330)%height,1,8);
    }
  }
  function render(w, mode = 'fpv', t = 0) {
    const ratio = w.quality === 'low' ? 0.85 : min(1.4, window.devicePixelRatio || 1);
    const x = max(2, Math.round(canvas.clientWidth * ratio));
    const y = max(2, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== x) canvas.width = x;
    if (canvas.height !== y) canvas.height = y;
    positionCamera(camera, w, mode, x/y);
    if (mode === 'stereo') {
      stereo.update(camera);
      for (const [eye, left] of [[stereo.cameraL, 0], [stereo.cameraR, x/2]]) {
        eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
        ctx.save();
        ctx.translate(left,0);
        ctx.beginPath();
        ctx.rect(0,0,x/2,y);
        ctx.clip();
        draw(w, mode, t, eye, x/2);
        ctx.restore();
      }
    } else draw(w, mode, t, camera, x);
  }
  return {webgl:false, render, dispose() { ctx.clearRect(0,0,canvas.width,canvas.height); }};
}
