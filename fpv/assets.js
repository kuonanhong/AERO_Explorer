import * as T from 'three';

const MAX_FILE = 4 * 1024 * 1024;
const MAX_BADGE = 100000;
const $ = id => document.getElementById(id);

// Read geometry only. No MTL, texture, script, network or filesystem references.
// Coordinates remain in the author's world frame so the model can align to gates.
function parseOBJ(source) {
  const positions = [], indices = [];
  for (const line of source.split(/\r\n?|\n/)) {
    const text = line.split('#', 1)[0].trim();
    if (!/^(v|f)\s/.test(text)) continue;
    if (text.length > 16384) throw new Error('OBJ 的單行資料過長，請先簡化模型。');
    const parts = text.split(/\s+/);
    if (parts[0] === 'v') {
      if (positions.length >= 300000) throw new Error('場景超過 10 萬個頂點，請先簡化模型。');
      const vertex = parts.slice(1,4).map(Number);
      if (vertex.length !== 3 || vertex.some(n => !Number.isFinite(n) || Math.abs(n) > 10000))
        throw new Error('OBJ 頂點座標不正確，請使用公尺與本地座標。');
      positions.push(...vertex);
    } else {
      if (parts.length < 4 || parts.length > 257) throw new Error('請先將 OBJ 的面轉成三角形或四邊形。');
      const count = positions.length / 3;
      const face = parts.slice(1).map(field => {
        const token = field.split('/', 1)[0];
        const number = Number(token);
        const index = number < 0 ? count + number : number - 1;
        if (!/^[+-]?\d+$/.test(token) || !Number.isInteger(index) || index < 0 || index >= count)
          throw new Error('OBJ 的面引用了不存在的頂點。');
        return index;
      });
      if (indices.length + (face.length - 2) * 3 > 360000)
        throw new Error('場景超過 12 萬個三角形，請先簡化模型。');
      // Fan triangulation for ordered convex polygons.
      for (let k = 2; k < face.length; k++) indices.push(face[0], face[k-1], face[k]);
    }
  }
  if (!indices.length) throw new Error('找不到可顯示的網格，OBJ 需包含頂點 v 和面 f。');
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new T.MeshLambertMaterial({color:0xe1d5bd, side:T.DoubleSide, flatShading:true});
  const model = new T.Mesh(geometry, material);
  model.name = '本機教學地標';
  return model;
}

// Reject oversized bitmaps before asking the browser to decode them.
function imageSize(view) {
  if (view.byteLength >= 24 && view.getUint32(0) === 0x89504e47 &&
      view.getUint32(4) === 0x0d0a1a0a && view.getUint32(12) === 0x49484452)
    return [view.getUint32(16), view.getUint32(20), 'image/png'];
  if (view.byteLength > 4 && view.getUint16(0) === 0xffd8) {
    let p = 2;
    while (p + 9 < view.byteLength && view.getUint8(p) === 0xff) {
      const tag = view.getUint8(p+1);
      if (tag === 0xff) { p++; continue; }
      if (tag === 0xda || tag === 0xd9) break;
      const size = view.getUint16(p+2);
      if (size < 2 || p + 2 + size > view.byteLength) break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(tag))
        return [view.getUint16(p+7), view.getUint16(p+5), 'image/jpeg'];
      p += 2 + size;
    }
  }
  throw new Error('請選擇有效的 PNG 或 JPEG 圖片。');
}

async function badgeImage(file) {
  if (file.size > MAX_FILE) throw new Error('圖示檔案上限為 4 MB。');
  const bytes = await file.arrayBuffer();
  const [width, height, type] = imageSize(new DataView(bytes));
  if (!width || !height || width * height > 16000000 || Math.max(width, height) > 8192)
    throw new Error('圖示尺寸過大或無效，請縮小到 1,600 萬像素以內。');
  const url = URL.createObjectURL(new Blob([bytes], {type}));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 128 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/png');
    if (data.length > MAX_BADGE) throw new Error('圖示過大，請改用較小的圖片。');
    return data;
  } finally { URL.revokeObjectURL(url); }
}

export function setupAssets(webgl, onSceneChange) {
  const modelInput = $('model'), badgeInput = $('badge'), status = $('importStatus');
  const emblem = document.querySelector('.logo svg'), badge = document.createElement('img');
  const key = 'fpv.badge.' + new URL('.', location.href).pathname;
  let active = null, modelRequest = 0, badgeRequest = 0;
  badge.alt = '';
  function display(data) {
    if (data && data.length <= MAX_BADGE && /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(data)) {
      badge.src = data;
      emblem.before(badge);
      emblem.style.display = 'none';
    } else {
      badge.remove();
      emblem.style.removeProperty('display');
    }
  }
  try { display(localStorage.getItem(key)); } catch { display(null); }
  $('clearBadge').addEventListener('click', () => {
    badgeRequest++;
    badgeInput.value = '';
    display(null);
    try {
      localStorage.removeItem(key);
      status.textContent = '已還原原始圖示。';
    } catch { status.textContent = '本次已還原圖示，瀏覽器未允許清除儲存。'; }
  });
  badgeInput.addEventListener('change', async () => {
    const file = badgeInput.files[0];
    if (!file) return;
    const token = ++badgeRequest;
    badgeInput.value = '';
    try {
      const data = await badgeImage(file);
      if (token !== badgeRequest) return;
      display(data);
      try {
        localStorage.setItem(key, data);
        status.textContent = '已在這個瀏覽器儲存單位圖示。';
      } catch { status.textContent = '圖示已套用，瀏覽器未允許儲存。'; }
    } catch (e) {
      if (token === badgeRequest) status.textContent = '無法載入圖示。' + e.message;
    }
  });

  function replace(model) {
    const old = active;
    active = model;
    $('clearModel').disabled = !model;
    onSceneChange(model);
    old?.removeFromParent();
    old?.geometry.dispose();
    old?.material.dispose();
  }
  modelInput.disabled = !webgl;
  $('clearModel').disabled = true;
  if (!webgl) {
    const note = document.createElement('p');
    note.textContent = '目前使用相容繪圖模式，匯入 OBJ 地標需支援 WebGL 2。';
    modelInput.after(note);
  }
  modelInput.addEventListener('change', async () => {
    const file = modelInput.files[0];
    if (!file || !webgl) return;
    const token = ++modelRequest;
    modelInput.value = '';
    try {
      if (file.size > MAX_FILE || !/\.obj$/i.test(file.name)) throw new Error('請選擇 4 MB 以內的 OBJ 檔案。');
      const source = await file.text();
      if (token !== modelRequest) return;
      const model = parseOBJ(source);
      replace(model);
      status.textContent = '已載入 ' + file.name + '，共 ' +
        (model.geometry.index.count / 3).toLocaleString('zh-TW') + ' 個三角形。僅顯示幾何，保留原始座標。';
    } catch (e) {
      if (token === modelRequest) status.textContent = '無法匯入場景。' + e.message;
    }
  });
  $('clearModel').addEventListener('click', () => {
    modelRequest++;
    replace(null);
    status.textContent = '已移除本機教學地標。';
  });
}
