// Require a matching voice. Letting the OS pick its default can read Mandarin as English.
function findVoice(voices, lang) {
  function rank(voice) {
    const tag = String(voice.lang || '').toLowerCase().replaceAll('_','-');
    if (lang === 'en') {
      if (!/^en(?:-|$)/.test(tag)) return Infinity;
      return tag === 'en-us' ? 0 : 1;
    }
    if (!/^(?:zh|cmn)(?:-|$)/.test(tag) || /-(?:yue|hk|mo|nan|hak)(?:-|$)/.test(tag)) return Infinity;
    if (tag.endsWith('-tw')) return 0;
    return tag.includes('hant') ? 1 : 2;
  }
  let best, score = Infinity;
  for (const voice of voices) {
    const n = rank(voice) + (voice.localService === false ? 0.25 : 0);
    if (n < score) { score = n; best = voice; }
  }
  return best;
}

// Keep each native utterance short even when a slide has a long caption.
function parts(line, lang) {
  const width = lang === 'zh' ? 46 : 115, chars = Array.from(line), chunks = [];
  let pos = 0;
  while (pos < chars.length) {
    let end = Math.min(chars.length,pos+width);
    if (end < chars.length) {
      for (let j=end; j>pos+width/2; j--) {
        if (/[\s。？！、，；.,!?;:]/u.test(chars[j-1])) { end=j; break; }
      }
    }
    const chunk = chars.slice(pos,end).join('').trim();
    if (chunk) chunks.push(chunk);
    pos=end;
  }
  return chunks;
}
function captionTime(text, rate) {
  const han = text.match(/\p{Script=Han}/gu)?.length || 0;
  const other = text.match(/[a-z0-9]+/gi)?.length || 0;
  return Math.max(1800, (han*230 + other*410 + 550)/rate);
}

export function createNarrator(statusCallback) {
  let current = null;
  function status(run, active) {
    statusCallback({active, offline:!run.voice, index:active ? run.index : -1,
      text:active ? run.lines[run.index] : '', lang:run.lang});
  }
  function release(run, cancel = false) {
    clearTimeout(run.timer);
    if (run.wait) {
      run.synth?.removeEventListener?.('voiceschanged',run.wait);
      run.wait=null;
    }
    if (run.utterance) {
      run.utterance.onstart = run.utterance.onend = run.utterance.onerror = null;
      run.utterance = null;
      if (cancel) {
        try { run.synth.cancel(); } catch { /* The speech service may already have stopped. */ }
      }
    }
  }
  function stop() {
    const run = current;
    if (!run) return;
    current = null;
    globalThis.removeEventListener?.('pagehide',stop);
    release(run,true);
    status(run,false);
  }
  function advance(run) {
    if (current !== run) return;
    if (++run.index === run.lines.length) { stop(); return; }
    const text = run.lines[run.index];
    status(run,true);
    if (current !== run) return;
    if (!run.voice) {
      run.timer = setTimeout(() => advance(run),captionTime(text,run.rate));
      return;
    }
    const queue = parts(text,run.lang);
    function speakNext() {
      if (current !== run) return;
      if (!queue.length) { advance(run); return; }
      const part = queue.shift();
      let utterance;
      const started = Date.now();
      function fallback() {
        if (current !== run || (utterance && run.utterance !== utterance)) return;
        release(run,true);
        run.voice=null;
        status(run,true);
        if (current === run) run.timer=setTimeout(() => advance(run), captionTime([part,...queue].join(' '),run.rate));
      }
      try {
        utterance = run.utterance = new SpeechSynthesisUtterance(part);
        utterance.voice = run.voice;
        utterance.lang = run.voice.lang.replaceAll('_','-');
        utterance.rate = run.rate;
        utterance.onerror = fallback;
        utterance.onstart = () => {
          if (current !== run || run.utterance !== utterance) return;
          clearTimeout(run.timer);
          run.timer = setTimeout(fallback, 4000 + 2.4*captionTime(part,run.rate));
        };
        utterance.onend = event => {
          if (current !== run || run.utterance !== utterance) return;
          if (Date.now()-started < 80 && !event?.elapsedTime) { fallback(); return; }
          release(run);
          run.timer=setTimeout(speakNext,50);
        };
        // Some devices never emit an error when muted or missing a speech service.
        run.timer=setTimeout(fallback,4500);
        run.synth.speak(utterance);
      } catch { fallback(); }
    }
    speakNext();
  }
  function play(lines,lang,rate = 1) {
    stop();
    const text = Array.isArray(lines) ? lines.filter(x => typeof x === 'string' && x.trim()) : [];
    const run = current = {
      lines:text, index:-1, lang:lang==='en' ? 'en' : 'zh',
      rate:Math.min(1.2,Math.max(0.8,Number(rate) || 1))
    };
    if (!text.length) { stop(); return; }
    globalThis.addEventListener?.('pagehide',stop,{once:true});
    try {
      run.synth = globalThis.speechSynthesis;
      if (run.synth && typeof globalThis.SpeechSynthesisUtterance === 'function') {
        const voices = run.synth.getVoices();
        run.voice = findVoice(voices,run.lang);
        if (!run.voice && typeof run.synth.addEventListener === 'function') {
          // Browser voice lists may be populated asynchronously after the first request.
          run.wait = () => {
            if (current !== run || !run.wait) return;
            try { run.voice = findVoice(run.synth.getVoices(),run.lang); } catch { /* Use captions. */ }
            if (!run.voice) return;
            release(run);
            advance(run);
          };
          run.timer = setTimeout(() => {
            if (current !== run || !run.wait) return;
            release(run);
            advance(run);
          },850);
          run.synth.addEventListener('voiceschanged',run.wait);
          return;
        }
      }
    } catch { release(run); run.voice=null; }
    advance(run);
  }
  return {play,stop};
}
