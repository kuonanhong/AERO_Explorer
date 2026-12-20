// 同一瀏覽器使用 BroadcastChannel，區網教室使用同源 HTTP 主機。
const supported = ['race', 'free', 'rescue'];
const allowed = ['mode','subject','route','map','craft','assist','weather','wind','difficulty','network','roomCode'];
const roomPattern = /^[\p{L}\p{N}_-]{1,20}$/u;
const protocol = 'fpv-classroom-v1';
const endpoint = new URL('./__formation-v1', import.meta.url);
const nameOf = value => String(value || '').replace(/[\p{C}<>&"']/gu,'').trim().slice(0,20) || '飛手';
const round = n => Math.round(n * 1000) / 1000;
function identity(w) {
  return [document.body.dataset.site, w.roomCode.trim(), w.mode, w.map, w.weather, w.wind,
    w.mode === 'race' ? w.difficulty : 'all'].join('|');
}
function pose(s, leaving = false) {
  const w = s.world, p = w.player, finished = ['全程完賽', '任務完成'].includes(w.end);
  return {
    room:s.room, id:s.id, joined:s.joined, pilot:nameOf(w.pilot),
    x:round(p.x), y:round(p.y), z:round(p.z), yaw:round(p.yaw), pitch:round(p.pitch), roll:round(p.roll),
    target:w.target, elapsed:round(w.elapsed), time:round(w.elapsed + w.contacts * 2),
    state:finished ? 'finish' : leaving ? 'leave' : 'fly'
  };
}
async function exchange(data, final = false) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2600);
  try {
    const reply = await fetch(endpoint, {
      method:data ? 'POST' : 'GET', credentials:'omit', cache:'no-store', mode:'same-origin',
      redirect:'error', signal:controller.signal, keepalive:final,
      ...(data && {headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)})
    });
    if (reply.status === 409) throw new Error('房間已滿，請更換房號。');
    if (!reply.ok || !reply.headers.get('Content-Type')?.includes('application/json')) throw new Error();
    const body = await reply.json();
    if (body.protocol !== protocol) throw new Error();
    return body;
  } finally { clearTimeout(timer); }
}
function accept(s, p) {
  if (p?.room !== s.room || p.id === s.id || typeof p.id !== 'string' || !/^[a-f0-9]{24}$/.test(p.id)) return;
  if (p.state === 'leave') { s.peers.delete(p.id); return; }
  if (!['finish','fly'].includes(p.state) || !Number.isSafeInteger(p.joined) ||
      ![p.x,p.y,p.z,p.yaw,p.pitch,p.roll,p.elapsed,p.time,p.target].every(Number.isFinite) ||
      Math.abs(p.x)>52 || Math.abs(p.z)>55 || p.y<0 || p.y>28 || !Number.isInteger(p.target) ||
      p.target < 0 || p.target > 50 || typeof p.pilot !== 'string') return;
  const old = s.peers.get(p.id);
  if (old?.finished || (!old && s.peers.size >= 50)) return;
  const peer = old || {x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch,roll:p.roll,team:'blue'};
  const finished = p.state === 'finish';
  Object.assign(peer, {
    id:p.id, joined:p.joined, pilot:nameOf(p.pilot), target:p.target, elapsed:p.elapsed,
    time:p.time, finished, until:performance.now() + (finished ? 30000 : 4500),
    to:{x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch,roll:p.roll}
  });
  s.peers.set(p.id, peer);
}

export function createRoom() {
  let session = null;
  const status = document.getElementById('roomStatus');
  const code = document.getElementById('roomCode');
  const network = document.getElementById('network');
  function notify(message) {
    status.textContent = message;
    const visible = document.getElementById('status');
    if (visible && !status.closest('dialog[open]')) visible.textContent = message;
  }
  function validRoom() {
    if (network.value === 'off' || roomPattern.test(code.value.trim())) return true;
    notify('請輸入 1 至 20 個中文字、英數字、底線或短橫線作為房號。');
    return false;
  }
  async function check() {
    if (!validRoom()) return false;
    if (network.value === 'off') return true;
    if (network.value === 'local') {
      try {
        const test = new BroadcastChannel(protocol + '-check');
        test.close();
        notify('分頁連線可用，請以同一瀏覽器開啟訓練連結。');
        return true;
      } catch { notify('這個瀏覽器無法使用分頁連線。請改為單人或教室區網。'); return false; }
    }
    try {
      await exchange();
      notify('教室主機連線正常，起飛即加入房間。');
      return true;
    } catch {
      notify('找不到教室主機。請從教室電腦提供的網址進入，或改用同瀏覽器分頁。');
      return false;
    }
  }
  async function invite(settings) {
    if (!validRoom()) return;
    const link = new URL('./index.html',location.href);
    for (const name of allowed) {
      const value = name === 'network' ? network.value : name === 'roomCode' ? code.value.trim() : settings[name];
      if (value != null && value !== '') link.searchParams.set(name, value);
    }
    const tip = network.value === 'lan' && location.protocol === 'https:' ?
      ' 跨裝置連線請從教室主機複製連結。' : '';
    try {
      await navigator.clipboard.writeText(link.href);
      notify('已複製訓練連結，不含飛手暱稱。' + tip);
    } catch {
      notify('請選取並複製下方連結。' + tip);
      const field = document.createElement('input');
      field.type = 'text';
      field.readOnly = true;
      field.value = link.href;
      field.setAttribute('aria-label','訓練連結');
      field.style.width = '100%';
      status.append(field);
      field.focus();
      field.select();
    }
    return link.href;
  }
  function disconnected(s, message) {
    if (session !== s) return;
    s.world.lastHint = message;
    s.world.hintUntil = s.world.elapsed + 5;
    notify(message);
  }
  function send(s) {
    const data = pose(s);
    if (s.channel) {
      s.channel.postMessage(data);
      // 同時起飛時以加入時間與隨機 ID 統一決定前 50 位。
      const earlier = [...s.peers.values()].filter(p => p.joined < s.joined ||
        (p.joined === s.joined && p.id < s.id));
      if (earlier.length >= 50) {
        disconnected(s,'分頁房間已滿，這次以單人飛行。');
        stop();
      }
      return;
    }
    if (s.pending) return;
    s.pending = exchange(data).then(body => {
      if (session !== s || !Array.isArray(body.peers)) return;
      const current = new Set(body.peers.map(p => p.id));
      for (const id of s.peers.keys()) if (!current.has(id)) s.peers.delete(id);
      for (const peer of body.peers) accept(s, peer);
      if (s.failures) disconnected(s,'已恢復教室連線。');
      s.failures = 0;
    }).catch(error => {
      if (session !== s) return;
      if (error.message.includes('房間已滿')) {
        disconnected(s, '教室房間已滿，這次以單人飛行。');
        stop();
      } else if (++s.failures === 2) disconnected(s,'教室連線中斷，將自動重試。');
    }).finally(() => { s.pending = null; });
  }
  function stop() {
    const s = session;
    if (!s) return;
    session = null;
    clearInterval(s.timer);
    window.removeEventListener('pagehide', stop);
    const data = pose(s, true);
    if (s.channel) {
      s.channel.postMessage(data);
      s.channel.close();
    } else {
      exchange(data, true).catch(() => {}); // 離線時由主機自動清理。
    }
    s.peers.clear();
  }
  function start(w) {
    stop();
    if (!supported.includes(w.mode) || !['lan','local'].includes(w.network) ||
        typeof w.roomCode !== 'string' || !roomPattern.test(w.roomCode.trim())) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2,'0')).join('');
    const s = session = {world:w, id, room:identity(w), peers:new Map(), joined:Date.now(), last:performance.now(), failures:0};
    if (w.network === 'local') {
      s.channel = new BroadcastChannel(protocol + '/' + s.room);
      s.channel.onmessage = e => accept(s,e.data);
    }
    window.addEventListener('pagehide', stop);
    s.timer = setInterval(() => send(s), s.channel ? 90 : 150);
    send(s);
  }
  function update(w) {
    const s = session;
    if (!s || s.world !== w) return [];
    const now = performance.now(), f = 1 - Math.exp((s.last - now) / 72);
    s.last = now;
    for (const [id,p] of s.peers) {
      if (p.until <= now) { s.peers.delete(id); continue; }
      for (const k of ['x','y','z']) p[k] += f * (p.to[k] - p[k]);
      for (const k of ['pitch','roll','yaw']) {
        const d = p.to[k] - p[k];
        p[k] += f * Math.atan2(Math.sin(d),Math.cos(d));
      }
    }
    return [...s.peers.values()].sort((a,b) => b.target-a.target || a.time-b.time).slice(0,49);
  }
  return {start, update, stop, check, invite};
}
