// Values are pilot commands, not PWM or flight-controller configuration.
const axes = [
  ['yaw', '轉向', 'ArrowRight', 'ArrowLeft', '→ / ←'],
  ['throttle', '升降', 'ArrowUp', 'ArrowDown', '↑ / ↓'],
  ['roll', '側移', 'KeyD', 'KeyA', 'D / A'],
  ['pitch', '前後', 'KeyW', 'KeyS', 'W / S']
];
const flightKeys = new Set(axes.flatMap(a => a.slice(2, 4)));
const neutral = () => ({yaw:0, throttle:0, roll:0, pitch:0});
const clamp = n => Math.max(-1, Math.min(1, n));
const key = 'aero.fpv.input.v1';
function load(name) {
  try { return JSON.parse(localStorage.getItem(name)) || {}; } catch { return {}; }
}
function save(name, data) {
  try { localStorage.setItem(name, JSON.stringify(data)); } catch { /* Session only. */ }
}
function scaled(x, zone) {
  return Math.sign(x) * Math.max(0, (Math.abs(clamp(x)) - zone) / (1 - zone));
}
const defaultAxes = mode => mode === 1 ? [0,3,2,1] : [0,1,2,3];
const standard = () => [-1,0,1];
function validRange(t) {
  return Array.isArray(t) && t.length === 3 && t.every(Number.isFinite) &&
    t[1] - t[0] >= 0.12 && t[2] - t[1] >= 0.12;
}
function padProfile(id, count, mode) {
  const p = load(id);
  const valid = Array.isArray(p.map) && p.map.length === 4 && new Set(p.map).size === 4 &&
    p.map.every(v => Number.isInteger(v) && v >= 0 && v < count);
  return {
    enabled: valid && p.enabled === true,
    map: valid ? p.map : defaultAxes(mode),
    reverse: axes.map((_, i) => typeof p.reverse?.[i] === 'boolean' ? p.reverse[i] : !!(i % 2)),
    ranges: Array.from({length:count}, (_, i) => validRange(p.ranges?.[i]) ? p.ranges[i] : standard())
  };
}

export function createControls(sticksRoot, settingsRoot) {
  const abort = new AbortController();
  const on = (node, type, fn) => node.addEventListener(type, fn, {signal:abort.signal});
  const saved = load(key);
  const config = {
    mode: saved.mode === 1 ? 1 : 2,
    zone: saved.zone >= 0 && saved.zone <= 0.3 ? Number(saved.zone) : 0.08
  };
  let active = false, visible = false, wing = false, previewFrame = 0, lastPreview = -Infinity;
  let id = '', index = null, profile, capture = null, unlocked = false, blocked = false;
  const keys = new Set();
  const $ = selector => settingsRoot.querySelector(selector);
  settingsRoot.classList.add('fc-panel');
  settingsRoot.innerHTML = `
    <div class="fc-head"><h3>操控與校正</h3>
      <label>雙搖桿 <select class="fc-mode"><option value="2">Mode 2 · 左手油門</option><option value="1">Mode 1 · 右手油門</option></select></label>
    </div>
    <p>搖桿回中時停止下達指令。鍵盤配置固定，每組第一個按鍵為正方向。</p>
    <div class="fc-sliders">
      <label>中心死區 <output></output><input type="range" min="0" max="30" step="1" aria-label="中心死區" data-prop="zone"></label>
    </div>
    <p>死區可消除手把微小漂移。下方顯示套用死區後、套用搖桿曲線前的輸入。</p>
    <div class="fc-head"><h4>即時輸入測試</h4><span class="fc-source"></span></div>
    <div class="fc-rows">${axes.map(([, name, , , labels]) => `
      <div class="fc-axis">
        <div><b>${name}</b> <kbd>${labels}</kbd></div>
        <div class="fc-meter"><i></i></div><output>0%</output>
        <label class="fc-mapping"><select aria-label="${name}軸編號"></select></label>
        <label class="fc-mapping"><input type="checkbox" aria-label="${name}反向">反向</label>
      </div>`).join('')}
    </div>
    <div class="fc-head"><h4>USB 手把／遙控器</h4>
      <label class="fc-mapping"><input type="checkbox" class="fc-enable">飛行時啟用</label>
    </div>
    <select class="fc-device" aria-label="選擇 USB 控制器" hidden></select>
    <p class="fc-status" role="status">接上控制器並按任一手把按鍵，待瀏覽器偵測。</p>
    <div class="fc-mapping fc-setup">
      <p class="fc-help"></p>
      <div class="fc-buttons">
        <button class="fc-start" type="button">記錄中點</button>
        <button class="fc-save" type="button" hidden>儲存行程</button>
        <button class="fc-cancel" type="button" hidden>取消</button>
        <button class="fc-default" type="button">恢復手把預設</button>
      </div>
    </div>`;
  const rows = [...settingsRoot.querySelectorAll('.fc-axis')].map(row => ({
    title:row.querySelector('b'), axis:row.querySelector('select'), invert:row.querySelector('input'),
    out:row.querySelector('output'), bar:row.querySelector('i')
  }));
  const mode = $('.fc-mode'), device = $('.fc-device'), enable = $('.fc-enable');
  const status = $('.fc-status'), source = $('.fc-source'), help = $('.fc-help');
  const start = $('.fc-start'), commit = $('.fc-save'), cancel = $('.fc-cancel'), restore = $('.fc-default');
  const instructions = '測試時也會顯示未啟用的手把。請先選對軸向，再將兩桿置中，包含不會自動回中的升降桿。';
  settingsRoot.classList.add('fc-offline');
  mode.value = String(config.mode);
  for (const input of settingsRoot.querySelectorAll('[data-prop]')) {
    const field = input.dataset.prop;
    const label = input.parentElement.querySelector('output');
    input.value = String(Math.round(config[field] * 100));
    label.textContent = input.value + '%';
    on(input, 'input', () => {
      label.textContent = input.value + '%';
      config[field] = Number(input.value) / 100;
      save(key, config);
    });
  }

  sticksRoot.classList.add('fc-surface');
  sticksRoot.innerHTML = `<div class="fc-wait" hidden>USB 請回中</div>` +
    ['left','right'].map((side, i) => `
      <div class="fc-gimbal fc-${side}" role="group">
        <span class="fc-up"></span><span class="fc-down"></span>
        <span class="fc-west">${i ? '左移' : '左轉'}</span><span class="fc-east">${i ? '右移' : '右轉'}</span>
        <i></i>
      </div>`).join('');
  const wait = sticksRoot.querySelector('.fc-wait');
  const sticks = [...sticksRoot.querySelectorAll('.fc-gimbal')].map(el => {
    const stick = {el, knob:el.querySelector('i'), x:0, y:0, owner:null, cx:0, cy:0, radius:1};
    function move(e) {
      if (!active || stick.owner !== e.pointerId) return;
      stick.x = clamp((e.clientX - stick.cx) / stick.radius);
      stick.y = clamp((stick.cy - e.clientY) / stick.radius);
      const length = Math.max(1, Math.hypot(stick.x, stick.y));
      stick.knob.style.transform = `translate(${stick.x * stick.radius / length}px,${-stick.y * stick.radius / length}px)`;
    }
    on(el, 'pointerdown', e => {
      if (!active || stick.owner !== null || e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const rect = el.getBoundingClientRect();
      Object.assign(stick, {owner:e.pointerId, cx:rect.left + rect.width/2, cy:rect.top + rect.height/2,
        radius:Math.max(1, rect.width * 0.335)});
      el.classList.add('fc-held');
      move(e);
    });
    on(el, 'pointermove', move);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      on(el, event, e => { if (stick.owner === e.pointerId) release(stick); });
    }
    on(el, 'contextmenu', e => e.preventDefault());
    return stick;
  });
  function release(stick) {
    const pointer = stick.owner;
    stick.x = stick.y = 0;
    stick.owner = null;
    stick.knob.style.transform = '';
    stick.el.classList.remove('fc-held');
    if (pointer !== null && stick.el.hasPointerCapture(pointer)) stick.el.releasePointerCapture(pointer);
  }
  function stickLabels() {
    sticks.forEach(({el}, i) => {
      const climb = (config.mode === 2) === (i === 0);
      const vertical = wing ? (climb ? ['快','慢'] : ['俯','仰']) : (climb ? ['升','降'] : ['前','後']);
      const direction = i ? (wing ? '傾' : '移') : '轉';
      el.querySelector('.fc-up').textContent = vertical[0];
      el.querySelector('.fc-down').textContent = vertical[1];
      el.querySelector('.fc-west').textContent = '左' + direction;
      el.querySelector('.fc-east').textContent = '右' + direction;
      el.setAttribute('aria-label', (i ? '右桿' : '左桿') + '，左右' + direction + '、' + vertical.join(''));
    });
    rows.forEach(({title,axis,invert}, i) => {
      const name = wing ? ['轉向','油門','傾斜','俯仰'][i] : axes[i][1];
      title.textContent = name;
      axis.setAttribute('aria-label', name + '軸編號');
      invert.setAttribute('aria-label', name + '反向');
    });
  }
  stickLabels();
  function reset() {
    keys.clear();
    sticks.forEach(release);
    unlocked = false;
    wait.hidden = true;
  }
  on(window, 'keydown', e => {
    if ((!active && !visible) || !flightKeys.has(e.code) || e.metaKey || e.ctrlKey || e.altKey ||
        e.isComposing || e.target?.closest?.('input, textarea, select, [contenteditable]')) return;
    if (active || settingsRoot.contains(e.target)) e.preventDefault();
    if (!e.repeat) keys.add(e.code);
  });
  on(window, 'keyup', e => keys.delete(e.code));
  on(window, 'blur', reset);
  on(window, 'pagehide', reset);
  on(window, 'resize', () => sticks.forEach(release));

  function pads() {
    try { return Array.from(navigator.getGamepads?.() || []).filter(p => p && p.connected !== false); }
    catch { blocked = true; return []; }
  }
  function saveProfile() {
    if (id) save(id, profile);
    unlocked = false;
  }
  function syncRows() {
    rows.forEach(({axis, invert}, i) => {
      axis.value = String(profile.map[i]);
      invert.checked = profile.reverse[i];
    });
    enable.checked = profile.enabled;
  }
  function calibrating(next, message = instructions) {
    capture = next;
    start.hidden = restore.hidden = !!capture;
    commit.hidden = cancel.hidden = !capture;
    commit.disabled = true;
    mode.disabled = !!capture;
    for (const row of rows) row.axis.disabled = row.invert.disabled = !!capture;
    help.textContent = message;
  }
  function connect(pad) {
    index = pad?.index ?? null;
    unlocked = false;
    calibrating(null);
    const count = pad?.axes.length || 0;
    id = count >= 4 ? key + ':' + count + ':' + pad.id : '';
    settingsRoot.classList.toggle('fc-offline', !id);
    if (!id) {
      status.textContent = pad ? '此裝置少於四個類比軸，請改用四軸手把或鍵盤。' :
        blocked || !navigator.getGamepads ? '瀏覽器不支援或未允許手把輸入，可使用鍵盤與觸控。' :
        '接上控制器並按任一手把按鍵，待瀏覽器偵測。';
      profile = null;
      return;
    }
    profile = padProfile(id, count, config.mode);
    status.textContent = pad.id + ' · ' + count + ' 軸';
    const options = Array.from({length:count}, (_, i) => `<option value="${i}">軸 ${i+1}</option>`).join('');
    for (const row of rows) row.axis.innerHTML = options;
    syncRows();
  }
  function refreshDevices(preferred = index) {
    const devices = pads();
    device.replaceChildren(...devices.map(p => new Option(p.id, String(p.index))));
    device.hidden = devices.length <= 1;
    const selected = devices.find(p => p.index === preferred) || devices[0];
    if (selected) device.value = String(selected.index);
    connect(selected);
  }
  on(window, 'gamepadconnected', () => refreshDevices());
  on(window, 'gamepaddisconnected', () => refreshDevices());
  on(device, 'change', () => refreshDevices(Number(device.value)));
  on(mode, 'change', () => {
    config.mode = Number(mode.value);
    stickLabels();
    save(key, config);
    if (profile) {
      [profile.map[1], profile.map[3]] = [profile.map[3], profile.map[1]];
      [profile.reverse[1], profile.reverse[3]] = [profile.reverse[3], profile.reverse[1]];
      syncRows();
      saveProfile();
    }
    reset();
  });
  rows.forEach(({axis, invert}, i) => {
    on(axis, 'change', () => {
      const next = Number(axis.value);
      const swap = profile.map.indexOf(next);
      if (swap >= 0) profile.map[swap] = profile.map[i];
      profile.map[i] = next;
      syncRows();
      saveProfile();
    });
    on(invert, 'change', () => { profile.reverse[i] = invert.checked; saveProfile(); });
  });
  on(enable, 'change', () => { profile.enabled = enable.checked; saveProfile(); });
  on(start, 'click', () => {
    const pad = pads().find(p => p.index === index);
    if (!pad || !profile) return;
    calibrating(Array.from(pad.axes, v => [v,v,v]), '請將兩桿各自繞行一圈，推至各方向的最大行程。');
  });
  on(commit, 'click', () => {
    if (!capture || !profile.map.every(a => validRange(capture[a]))) return;
    for (const a of profile.map) profile.ranges[a] = capture[a].slice();
    saveProfile();
    calibrating(null, '已校正四軸。請將兩桿回中，檢查讀值為零並確認各軸方向。');
  });
  on(cancel, 'click', () => calibrating(null));
  on(restore, 'click', () => {
    profile.enabled = false;
    profile.map = defaultAxes(config.mode);
    profile.reverse = [false,true,false,true];
    profile.ranges = profile.ranges.map(standard);
    saveProfile();
    syncRows();
    calibrating(null);
  });
  refreshDevices();
  function sample(preview) {
    const out = neutral(), left = sticks[0], right = sticks[1];
    const touch = [left.x, config.mode === 2 ? left.y : right.y, right.x, config.mode === 2 ? right.y : left.y];
    const pad = profile && (preview || profile.enabled) && pads().find(p => p.index === index);
    let usb = null;
    if (pad && profile.map.every(a => Number.isFinite(pad.axes[a]))) {
      if (preview && capture) {
        for (const a of profile.map) {
          capture[a][0] = Math.min(capture[a][0], pad.axes[a]);
          capture[a][2] = Math.max(capture[a][2], pad.axes[a]);
        }
        const complete = profile.map.filter(a => validRange(capture[a])).length;
        const msg = complete < 4 ? `已測得 ${complete}／4 軸。請將兩桿繞行一圈，推到各方向的最大行程。` : '已測得全部行程，請將兩桿回中後儲存。';
        if (help.textContent !== msg) help.textContent = msg;
        commit.disabled = complete < 4;
      }
      usb = profile.map.map((a, i) => {
        const [min, center, max] = profile.ranges[a], d = pad.axes[a] - center;
        return scaled(d / (d > 0 ? max - center : center - min), config.zone) * (profile.reverse[i] ? -1 : 1);
      });
      if (!preview && !unlocked) {
        unlocked = usb.every(v => Math.abs(v) < 0.015);
        if (!unlocked) usb = null;
      }
    } else unlocked = false;
    const waiting = Boolean(pad && !unlocked);
    if (!preview && wait.hidden === waiting) wait.hidden = !waiting;
    for (let i = 0; i < axes.length; i++) {
      const [name,,pos,neg] = axes[i];
      const analog = scaled(touch[i], config.zone);
      out[name] = Number(keys.has(pos)) - Number(keys.has(neg)) || analog || usb?.[i] || 0;
    }
    return out;
  }
  function monitor(now) {
    previewFrame = 0;
    if (abort.signal.aborted || !visible || active || document.hidden) return;
    if (now - lastPreview > 33) {
      lastPreview = now;
      const values = sample(true);
      const label = keys.size ? '鍵盤' : profile ? 'USB 預覽' : '鍵盤待命';
      if (source.textContent !== label) source.textContent = label;
      rows.forEach(({out, bar}, i) => {
        const v = Math.round(100 * values[axes[i][0]]);
        const text = (v > 0 ? '+' : '') + v + '%';
        if (text === out.textContent) return;
        out.textContent = text;
        bar.style.transform = `scaleX(${v / 100})`;
      });
    }
    previewFrame = requestAnimationFrame(monitor);
  }
  function schedule() {
    if (previewFrame) cancelAnimationFrame(previewFrame);
    previewFrame = 0;
    if (visible && !active && !document.hidden) previewFrame = requestAnimationFrame(monitor);
  }
  const observer = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (!active) keys.clear();
    schedule();
  });
  observer.observe(settingsRoot);
  on(document, 'visibilitychange', () => { reset(); schedule(); });
  return {
    read: () => active && !document.hidden && document.hasFocus() ? sample(false) : neutral(),
    reset,
    setAircraft(craft) {
      if (wing !== (craft === 'wing')) {
        wing = craft === 'wing';
        stickLabels();
      }
    },
    setActive(next) {
      if (active === !!next) return;
      active = !!next;
      reset();
      if (active && capture) calibrating(null);
      sticksRoot.classList.toggle('fc-enabled', active);
      schedule();
    },
    dispose() {
      active = false;
      abort.abort();
      reset();
      observer.disconnect();
      if (previewFrame) cancelAnimationFrame(previewFrame);
      sticksRoot.replaceChildren();
      settingsRoot.replaceChildren();
      sticksRoot.classList.remove('fc-surface', 'fc-enabled');
      settingsRoot.classList.remove('fc-panel', 'fc-offline');
    }
  };
}
