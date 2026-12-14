#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AERO Studio — record the guided tours of AERO Explorer v7 as video files on this computer.

It serves this folder's site on 127.0.0.1, opens it in Chrome (its own window and profile), lets the page fly each
five-minute tour over the real terrain and satellite imagery, and saves the recordings to  ../tours_out/ .
Each tour takes about 6-7 minutes (pre-loading the scenery, then 5 minutes in real time). Leave the window visible.

  python3 studio.py                       every researched tour (40 at the 10 featured places), captions in 繁體中文
  python3 studio.py --langs zh-Hant,en    also an English edition
  python3 studio.py --only suantou        one place (part of its id or name)        --tour t1   one tour
  python3 studio.py --list                show what would be recorded and stop
  python3 studio.py --serve               only serve the site (http://127.0.0.1:8777/), no recording
  python3 studio.py --size 1920x1080 --mbps 8 --quality high

Run it again at any time: finished tours are skipped. Python 3.8+, standard library only; nothing is uploaded.
The map tiles come from the internet (Esri, AWS, OpenFreeMap), so the computer must stay online while recording."""
import argparse, json, os, re, shutil, subprocess, sys, threading, time, unicodedata, urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__)); V7 = os.path.dirname(HERE)
OUT = os.path.join(V7, 'tours_out'); WORK = os.path.join(HERE, 'work')
# 2026-12-13 (the user: a contest copy of 〈淡江大橋：穿過塔心的光〉): AERO_STUDIO_CONTEST=<folder> records into that folder instead of tours_out,
# with the page's clean picture (no instruments, insets, captions or author credits), and touches nothing of the film package or the site's
# media lists: no package reads or moves, no rollback notes, no web copies, no media-local.json.
CONTEST = os.path.abspath(os.environ['AERO_STUDIO_CONTEST']) if os.environ.get('AERO_STUDIO_CONTEST') else ''
if CONTEST: OUT = CONTEST; WORK = os.path.join(CONTEST, 'work')
STATE = {'jobs': [], 'opts': {}, 'done': threading.Event(), 'results': [], 'last': time.time(), 'log': None, 'skip': set(), 'total': 0, 'attempted': set(), 'lost': None, 'stuttered': set()}
GATE = (12, 0.8)   # a recording is made again once when it has this many seconds below 20 frames a second, or a jump this long (seconds) (the user, 2026-11-29)


def jkey(j):
    """a job's key: the film's name, or the name and '#music' for the job that adds the music to a fixed-step recording"""
    return j['name'] + ('#music' if j.get('fresh') else '')


def next_jobs():
    """The films the page should record now. Normally one: every film gets a browser window of its own, so a graphics failure in one
    film (a lost WebGL context, which Chrome does not give back to that window) cannot freeze the films after it (--same-window: all)."""
    left = [j for j in STATE['jobs'] if jkey(j) not in STATE['attempted'] and j['name'] not in STATE['skip']]
    return left if STATE['opts'].get('same_window') else left[:1]
HANG = int(os.environ.get('AERO_STUDIO_HANG') or 300)   # seconds of silence from the page before the browser is restarted


def say(*a):
    line = ' '.join(str(x) for x in a); print(line, flush=True)
    try:
        if STATE['log']: STATE['log'].write(time.strftime('%H:%M:%S ') + line + '\n'); STATE['log'].flush()
    except Exception: pass


def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode(); return re.sub(r'[^A-Za-z0-9]+', '_', s).strip('_')[:40] or 'place'


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm',
                      '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.webm': 'video/webm', '.svg': 'image/svg+xml'}
    def __init__(self, *a, **k): super().__init__(*a, directory=V7, **k)
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def _json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8'); self.send_response(code); self.send_header('Content-Type', 'application/json; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == '/studio/jobs': return self._json({'jobs': next_jobs(), 'pos': len(STATE['attempted'] & {jkey(j) for j in STATE['jobs']}) + 1, 'of': len(STATE['jobs']), **STATE['opts']})
        if path == '/studio/status': return self._json({'results': STATE['results'], 'jobs': len(STATE['jobs'])})
        rng = self.headers.get('Range'); fs = self.translate_path(self.path)
        if rng and os.path.isfile(fs):                       # byte ranges, so recorded videos can be scrubbed when played from this server
            m = re.match(r'bytes=(\d*)-(\d*)$', rng.strip()); size = os.path.getsize(fs)
            if m and (m.group(1) or m.group(2)):
                a = int(m.group(1)) if m.group(1) else max(0, size - int(m.group(2))); b = min(size - 1, int(m.group(2))) if m.group(1) and m.group(2) else size - 1
                if a <= b < size:
                    self.send_response(206); self.send_header('Content-Type', self.guess_type(fs)); self.send_header('Accept-Ranges', 'bytes')
                    self.send_header('Content-Range', f'bytes {a}-{b}/{size}'); self.send_header('Content-Length', str(b - a + 1)); self.end_headers()
                    with open(fs, 'rb') as f:
                        f.seek(a); left = b - a + 1
                        while left > 0:
                            chunk = f.read(min(1 << 16, left))
                            if not chunk: break
                            try: self.wfile.write(chunk)
                            except Exception: return
                            left -= len(chunk)
                    return
        return super().do_GET()
    def do_POST(self):
        u = urllib.parse.urlparse(self.path); n = int(self.headers.get('Content-Length') or 0); STATE['last'] = time.time()
        if u.path == '/studio/put':
            name = os.path.basename(urllib.parse.parse_qs(u.query).get('name', ['tour.bin'])[0]); name = re.sub(r'[^\w.\-+()一-鿿]', '_', name)
            score = name.endswith(('.wav', '.score.json'))             # --rescore: the pieces of a film's new music, not a film
            q = urllib.parse.parse_qs(u.query); fixed = q.get('fixed', [''])[0] == '1'; h264 = q.get('h264', [''])[0] == '1'
            if q.get('append', [''])[0] == '1':  # frame by frame with the page's video encoder (WebCodecs): the encoded stream, piece by piece
                seq = int(q.get('seq', ['0'])[0] or 0); es = os.path.join(WORK, 'rec', os.path.splitext(name)[0] + '.h264'); os.makedirs(os.path.dirname(es), exist_ok=True)
                if seq != (0 if seq == 0 else STATE.setdefault('appends', {}).get(es, -1) + 1): return self._json({'ok': False, 'error': f'piece {seq} out of order'}, 409)
                left = n
                with open(es, 'wb' if seq == 0 else 'ab') as f:
                    while left > 0:
                        chunk = self.rfile.read(min(1 << 20, left))
                        if not chunk: break
                        f.write(chunk); left -= len(chunk)
                if left: return self._json({'ok': False, 'error': 'incomplete upload'}, 400)
                STATE.setdefault('appends', {})[es] = seq; return self._json({'ok': True, 'seq': seq})
            D = os.path.join(WORK, 'score') if name.endswith('.wav') else os.path.join(OUT, '_score') if score else OUT
            os.makedirs(D, exist_ok=True)
            if not h264:
                tmp = os.path.join(D, name + '.part'); left = n
                with open(tmp, 'wb') as f:
                    while left > 0:
                        chunk = self.rfile.read(min(1 << 20, left))
                        if not chunk: break
                        f.write(chunk); left -= len(chunk)
                if left: return self._json({'ok': False, 'error': 'incomplete upload'}, 400)
                os.replace(tmp, os.path.join(D, name))
            if score: return self._json({'ok': True, 'name': name, 'bytes': n})
            if fixed:                             # a fixed-step recording: its frames get even times; a frame lost on the way would be a jump
                fps = int(q.get('fps', ['30'])[0] or 30); want = int(float(q.get('frames', ['0'])[0] or 0)); got = None
                if h264:                          # the page's encoder: every frame is in the stream, in order; it only needs its .mp4 box
                    es = os.path.join(WORK, 'rec', os.path.splitext(name)[0] + '.h264'); STATE.setdefault('appends', {}).pop(es, None)
                    try: got = box_h264(es, os.path.join(OUT, name), fps); n = os.path.getsize(os.path.join(OUT, name))
                    except Exception as e:
                        say(f'  ✗ {name}: the encoded video could not be put in an .mp4 ({e})'); STATE.setdefault('retry', []).append(os.path.splitext(name)[0])
                        return self._json({'ok': False, 'error': f'mp4: {e}'}, 500)
                else:
                    try: got = retime(os.path.join(OUT, name), fps)
                    except Exception as e: say(f'  ！{name}: the frames could not be given even times ({e}); the recording is checked as it is')
                if got is not None and want and got < want - max(3, want * 0.005):
                    base = os.path.splitext(name)[0]; first = base not in STATE['stuttered']; STATE['stuttered'].add(base)
                    set_aside(os.path.join(OUT, name), f'{want - got} of its {want} frames were lost while saving (the picture would jump)')
                    if first: STATE.setdefault('retry', []).append(base)
                    return self._json({'ok': False, 'error': f'{want - got} of {want} frames lost; it will be recorded again'}, 500)
            bad = picture_stops(os.path.join(OUT, name))
            if bad:                               # checked at once: a film whose picture stopped early is set aside and recorded again at the end
                set_aside(os.path.join(OUT, name), f'the picture stops at {bad[0]:.0f} s of {bad[1]:.0f} s' if bad[2] == 'stops' else 'the picture is frozen (the 3D view stopped updating)'); STATE.setdefault('retry', []).append(os.path.splitext(name)[0])
                return self._json({'ok': False, 'error': 'the picture ' + (f'stopped at {bad[0]:.0f} s of {bad[1]:.0f} s' if bad[2] == 'stops' else 'froze') + ' (it will be recorded again)'}, 500)
            st = stutter(os.path.join(OUT, name)); base = os.path.splitext(name)[0]
            if st and (st[0] >= GATE[0] or st[1] >= GATE[1]):    # the picture stuttered (below 20 frames a second too long, or a long jump): once more, in a fresh window
                if base not in STATE['stuttered']:
                    STATE['stuttered'].add(base); set_aside(os.path.join(OUT, name), f'the picture stutters ({st[0]} s below 20 frames a second, longest jump {st[1]:.1f} s)'); STATE.setdefault('retry', []).append(base)
                    return self._json({'ok': False, 'error': f'the picture stutters ({st[0]} s below 20 fps, jump {st[1]:.1f} s); it will be recorded again'}, 500)
                say(f'  ！{name}: still stutters on the second try ({st[0]} s below 20 frames a second, longest jump {st[1]:.1f} s); kept, listed in tours_out/stutter.json')
                try: k = json.load(open(os.path.join(OUT, 'stutter.json'), encoding='utf-8'))
                except Exception: k = {}
                k[base] = dict(k.get(base) or {}, low20=st[0], gap=st[1], avg=st[2], mtime=os.path.getmtime(os.path.join(OUT, name)), at=time.strftime('%Y-%m-%d %H:%M'), by='second try'); json.dump(k, open(os.path.join(OUT, 'stutter.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            if fixed: mark_music(name, True)      # no sound yet: its music is added next (a music job), and until then the film is not narrated or uploaded
            return self._json({'ok': True, 'name': name, 'bytes': n, 'music': fixed})
        body = self.rfile.read(n) if n else b'{}'
        try: data = json.loads(body.decode('utf-8') or '{}')
        except ValueError: data = {}
        if u.path == '/studio/log':
            msg = str(data.get('msg', '')); say('  ·', msg)
            STATE['phase'] = 'save' if 'saving the video' in msg else 'rec' if '] recording ' in msg else 'prep' if ('preparing scenery' in msg or '] loading' in msg or '] waiting' in msg) else STATE.get('phase')
            return self._json({'ok': True})
        if u.path == '/studio/lost':          # the page lost its graphics (WebGL) context: this film is spoiled; start a fresh browser window on it at once
            say(f"  ✗ {data.get('name') or '?'}: the graphics context was lost; recording this film again in a fresh browser window"); STATE['lost'] = data.get('name') or '?'; return self._json({'ok': True})
        if u.path == '/studio/done':
            if data.get('all'): STATE['done'].set(); return self._json({'ok': True})
            job, res = data.get('job') or {}, data.get('result') or {}; STATE['results'].append({'job': job, 'result': res})
            if job.get('name'): STATE['attempted'].add(jkey(job))
            if job.get('fresh'):                  # the music of a fixed-step recording: rendered offline by the page, put into the recording here
                if res.get('rescored') and not res.get('error'):
                    try: add_music(job); say(f"  ✓ {job['name']}: music added ({res.get('scene')}, {res.get('mood')})")
                    except Exception as e: res['error'] = f'music not added: {e}'
                else: res['error'] = res.get('error') or 'no music made'
                if res.get('error'): say(f"  ✗ {job['name']}: {res['error']} — the film waits (tours_out/need_music.json) and gets its music in the next run")
            elif res.get('rescored') and not res.get('error'):
                try: remux(job); say(f"  ✓ {job['name']}: new music ({res.get('scene')}, {res.get('mood')})  ({sum(1 for r in STATE['results'] if r['result'].get('rescored'))}/{STATE['total']})")
                except Exception as e: res['error'] = f'new music not put in: {e}'; say(f"  ✗ {job['name']}: {res['error']}")
            elif res.get('error') or not res.get('name'): say(f"  ✗ {job.get('name')}: {res.get('error') or 'nothing recorded'}")
            else:
                say(f"  ✓ {res['name']}  {res.get('bytes', 0) / 1e6:.0f} MB   ({sum(1 for r in STATE['results'] if r['result'].get('name') and not r['result'].get('error') and not r['result'].get('rescored') and not r['job'].get('fresh'))}/{STATE['total']})")
                if job.get('name') in need_music() and not MUSIC_LATER:   # a fixed-step recording: its music next, before the next film
                    i = next((k for k, j in enumerate(STATE['jobs']) if j['name'] == job['name'] and not j.get('fresh')), -1)
                    STATE['jobs'].insert(i + 1 if i >= 0 else 0, dict(job, rescore=True, fresh=True))
            json.dump(STATE['results'], open(os.path.join(OUT, 'studio-status.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            return self._json({'ok': True})
        return self._json({'ok': False}, 404)


def find_chrome():
    c = []
    if sys.platform == 'darwin':
        for app in ('Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium', 'Google Chrome Beta'):
            n = {'Google Chrome Beta': 'Google Chrome Beta'}.get(app, app)
            c += [f'/Applications/{app}.app/Contents/MacOS/{n}', os.path.expanduser(f'~/Applications/{app}.app/Contents/MacOS/{n}')]
    elif os.name == 'nt':
        for base in (os.environ.get('PROGRAMFILES', ''), os.environ.get('PROGRAMFILES(X86)', ''), os.environ.get('LOCALAPPDATA', '')):
            if base: c += [os.path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'), os.path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe')]
    else: c += [shutil.which(x) or '' for x in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge')]
    return next((p for p in c if p and os.path.exists(p)), None)


def no_record():
    """Kinds of film left out of the recording for now: "no_record" in the film package's _tools/upload_hold.json (for example films whose
    scenes the simulator on this computer cannot draw yet). A kind named with --tour is recorded all the same."""
    try: return {str(x) for x in (json.load(open(os.path.join(os.path.dirname(V7), 'AERO導覽影片_20景點80部', '_tools', 'upload_hold.json'), encoding='utf-8')).get('no_record') or [])}
    except Exception: return set()


def make_jobs(args):
    idx = json.load(open(os.path.join(V7, 'data', 'tours', 'index.json'), encoding='utf-8')); jobs = []; langs = [l.strip() for l in args.langs.split(',') if l.strip()]
    off = no_record(); left_out = {}
    for k, (pid, e) in enumerate(idx.get('places', {}).items(), 1):
        if e.get('long_only'): continue                        # a place with only a long film (2026-12-06): recorded by --long, into tours_out/long
        try: d = json.load(open(os.path.join(V7, 'data', 'tours', e['file']), encoding='utf-8')); name = d.get('name', {})
        except Exception: name = {}
        label = f"{name.get('zh-Hant', '')} {name.get('en', '')} {pid}"
        if args.only and args.only.lower() not in label.lower() and args.only != str(k): continue
        for t in e['tours']:
            if args.tour and args.tour != t['id']: continue
            kind = t.get('theme') or t['id']
            if kind in off and args.tour != t['id']: left_out[kind] = left_out.get(kind, 0) + len(langs); continue
            for lang in langs:
                base = f"{k:02d}_{slug(name.get('en') or pid)}__{t['id']}__{lang}"
                jobs.append({'place': pid, 'tour': t['id'], 'lang': lang, 'name': base, 'title': (t['title'].get('zh-Hant') or t['title'].get('en') or ''), 'k': k, 'kind': kind})
    if left_out: say('(not recorded for now, _tools/upload_hold.json "no_record": ' + ', '.join(f'{n} {k}' for k, n in sorted(left_out.items())) + ' film(s))')
    # route films (data/routes): two views each, R01_<name>__window__zh-Hant …
    ridx = os.path.join(V7, 'data', 'routes', 'index.json')
    if not args.no_routes and os.path.exists(ridx):
        for rid, e in sorted(json.load(open(ridx, encoding='utf-8')).get('routes', {}).items(), key=lambda kv: kv[1]['num']):
            name = e.get('name', {}); label = f"{name.get('zh-Hant', '')} {name.get('en', '')} route {rid} R{e['num']:02d}"
            if args.only and args.only.lower() not in label.lower(): continue
            for view in ('window', 'chase'):
                if args.tour and args.tour != view: continue
                for lang in langs:
                    base = f"R{e['num']:02d}_{slug(name.get('en') or rid)}__{view}__{lang}"
                    jobs.append({'route': rid, 'view': view, 'place': 'route-' + rid, 'tour': view, 'lang': lang, 'name': base, 'title': name.get('zh-Hant') or name.get('en') or '', 'k': 100 + e['num'], 'kind': 'route'})
    return jobs


def long_jobs(args):
    """the long editions (data/tours_long, YouTube only; 93_long.js): --long <place id, its name, its number, "all" or "daily">.
    They are recorded into tours_out/long/. "daily" (the daily run, the user's plan of 2026-11-27): the next long film in Taiwan and the next
    one abroad that are not recorded yet, in the order of data/tours_long/index.json."""
    try: lidx = json.load(open(os.path.join(V7, 'data', 'tours_long', 'index.json'), encoding='utf-8')).get('places', {})
    except Exception: return []
    idx = json.load(open(os.path.join(V7, 'data', 'tours', 'index.json'), encoding='utf-8')).get('places', {}); num = {pid: k for k, pid in enumerate(idx, 1)}
    langs = [l.strip() for l in args.langs.split(',') if l.strip()]; jobs = []
    for pid, e in lidx.items():
        try: name = json.load(open(os.path.join(V7, 'data', 'tours_long', e['file']), encoding='utf-8')).get('name', {})
        except Exception: name = {}
        label = f"{name.get('zh-Hant', '')} {name.get('en', '')} {pid} {num.get(pid, '')}"
        k = (e.get('num') if e.get('long_only') else None) or num.get(pid) or e.get('num') or 0   # a place with only a long film has no 5-minute number: its own (115, 116 …), also when places before it are not installed yet (2026-12-09)
        label = f"{label} {k}"
        if args.long not in ('all', 'daily', 'evening') and args.long.lower() not in label.lower() and args.long != str(k): continue
        for t in e['tours']:
            for lang in langs:
                base = f"{k:02d}_{slug(name.get('en') or pid)}__{t['id']}__{lang}"
                jobs.append({'place': pid, 'tour': t['id'], 'lang': lang, 'name': base, 'title': t['title'].get('zh-Hant') or t['title'].get('en') or '', 'k': k, 'kind': 'long', 'long': e['file'], 'dur': t.get('dur'),
                             'long_only': bool(e.get('long_only')), 'cc': e.get('cc') or '', 'region': e.get('region') or '', 'slot': e.get('slot') or '', 'order': e.get('order', 10**6)})
    return jobs


# places with only a long film (the user 2026-12-06 17:56: 「全部新景點都只做一部長片」, 「看內容決定，約 10～30 分鐘」; from the 00:00 run of 2026-12-11
# 「每晚高雄4組」 + one place in mainland China or East Asia + one film of another kind): studio.py --long evening
LONG_ONLY = {'tw': int(os.environ.get('AERO_LONGONLY_TW') or 4), 'ea': int(os.environ.get('AERO_LONGONLY_EA') or 1), 'other': int(os.environ.get('AERO_LONGONLY_OTHER') or 1)}
EAST_ASIA = ('CN', 'JP', 'KR', 'HK', 'MO', 'MN', 'TW-X')
REC_FACTOR = float(os.environ.get('AERO_LONG_REC_FACTOR') or 1.5)    # minutes of recording per minute of film (2026-12-07: Green Island 30 min → 41 min, 大隆田 4×5 min → 31 min)


def long_minutes(j): return ((j.get('dur') or 900) * REC_FACTOR + 120) / 60


def long_evening(todo):
    """One evening of long-only films, in the agreed order (data/tours_long/index.json 'order', from tools/tw_districts.json and world_plan.json):
    up to four in Taiwan (Kaohsiung first), one in mainland China or East Asia, one film of another kind. When the night is short (AERO_REC_UNTIL),
    fewer: a Taiwan film and the East Asia film first, then the other film and the other Taiwan films, as long as the minutes fit."""
    lo = sorted((j for j in todo if j.get('long_only')), key=lambda j: (j.get('order', 10**6), j['k']))
    other = [j for j in lo if j.get('slot') == 'other']; rest = [j for j in lo if j.get('slot') != 'other']
    tw = [j for j in rest if j.get('cc') == 'TW'][:LONG_ONLY['tw']]; ea = [j for j in rest if j.get('cc') in EAST_ASIA][:LONG_ONLY['ea']]; other = other[:LONG_ONLY['other']]
    pri = tw[:1] + ea + tw[1:2] + other + tw[2:]
    left = (REC_UNTIL - time.time()) / 60 if REC_UNTIL else 5.75 * 60; take = []
    for j in pri:
        if sum(long_minutes(x) for x in take) + long_minutes(j) <= left: take.append(j)
    if len(take) < len(pri): say(f'long films tonight: {len(take)} of {len(pri)} fit before {time.strftime("%H:%M", time.localtime(REC_UNTIL)) if REC_UNTIL else "the end of the night"} (about {sum(long_minutes(x) for x in take):.0f} min of recording)')
    return [j for j in tw + ea + other if j in take]                # recorded in the order they go public: Taiwan, East Asia, the other film


SCENIC = ('history', 'culture', 'nature', 'geography')
# each evening (the user, 2026-11-27): one place in Taiwan and one abroad (their four films each), one other film, and two long films (one each)
REC_UNTIL = float(os.environ.get('AERO_REC_UNTIL') or 0)      # night repair window (_tools/fix_night.sh, the user 2026-11-29 19:36): no new film is started after this time
# record only while nobody uses the computer (the user, 2026-11-30 11:48: 「半夜當電腦沒再用時才自動錄製，不一定時間」): a film starts after this many
# seconds without keyboard or mouse, and a film is stopped (and recorded again later) when someone starts using the computer — a busy
# computer cannot draw 30 frames a second, so the picture stutters (every film recorded in the morning of 2026-11-30 did). 0 = off.
REC_IDLE = float(os.environ.get('AERO_REC_IDLE') or 0)
# fixed-step recording (2026-12-01): every frame the page draws is exactly 1/fps s of the film, however long the computer took to draw it, so a
# heavy scene makes the recording take longer instead of making the picture stutter (the night of 2026-11-30: all 50 films of the heavy places
# stuttered at 21-26 frames a second). The frames are given even times here (retime) and the film's music, rendered offline, is added right
# after it (a music job, tours_out/need_music.json until it is in). 0 = record in real time with live music, as before.
FIXED = os.environ.get('AERO_REC_FIXED', '1') != '0'
# 2026-12-05: in the night repair run (_tools/fix_night.sh) the night's music is made after all its recordings. A music job takes about 2.4 of
# every 10 minutes, and music may be made while the computer is in use (the user, 2026-11-30 11:48: 「白天電腦忙時可錄音樂加旁白與上傳」), so the
# hours nobody uses the computer all go to recording. Until then the films wait in tours_out/need_music.json (not narrated, not uploaded).
MUSIC_LATER = os.environ.get('AERO_MUSIC_LATER') == '1'


def hid_idle():
    """seconds since the last keyboard or mouse input on this Mac (IOHIDSystem HIDIdleTime); None when it cannot be read"""
    if sys.platform != 'darwin': return None
    try:
        out = subprocess.run(['ioreg', '-c', 'IOHIDSystem'], capture_output=True, text=True, timeout=15).stdout
        m = re.search(r'"HIDIdleTime"\s*=\s*(\d+)', out); return int(m.group(1)) / 1e9 if m else None
    except Exception: return None


def wait_idle():
    """REC_IDLE: wait until nobody has used the keyboard or mouse for REC_IDLE seconds. False when the recording window (REC_UNTIL) ends first."""
    if not REC_IDLE: return True
    said = 0
    while True:
        if REC_UNTIL and time.time() > REC_UNTIL: return False
        i = hid_idle()
        if i is None or i >= REC_IDLE: return True
        if time.time() - said > 1800:
            say(f'  {time.strftime("%H:%M")} the computer is in use (keyboard or mouse {i / 60:.0f} min ago): recording starts after {REC_IDLE / 60:.0f} minutes without them'); said = time.time()
        time.sleep(max(10, min(60, REC_IDLE - i)))
PER_EVENING = {'tw': int(os.environ.get('AERO_TW_PER_EVENING') or 1), 'world': int(os.environ.get('AERO_WORLD_PER_EVENING') or 1), 'other': int(os.environ.get('AERO_OTHER_PER_EVENING') or 1)}
LONG_PER_EVENING = {'tw': int(os.environ.get('AERO_LONG_TW_PER_EVENING') or 1), 'world': int(os.environ.get('AERO_LONG_WORLD_PER_EVENING') or 1)}
def is_tw(place): return str(place).startswith('tw-')
PKG = os.path.join(os.path.dirname(V7), 'AERO導覽影片_20景點80部')
if CONTEST: PKG = os.path.join(CONTEST, '_no_package')      # a folder that does not exist: every package read finds nothing, nothing is moved there


def look():
    """The film look in force: the film package's _tools/look.json, {"since": "<UTC time the look last changed>", "redo_per_day": 5}.
    Films recorded before `since` have the old look: they are not uploaded any more, and those already on YouTube are recorded again,
    a few a day, and replaced there (youtube_upload.py --replace new-look)."""
    try: d = json.load(open(os.path.join(PKG, '_tools', 'look.json'), encoding='utf-8'))
    except Exception: d = {}
    try:
        import datetime
        since = datetime.datetime.fromisoformat(str(d.get('since')).replace('Z', '+00:00')).timestamp()
    except Exception: since = 0
    return since, int(os.environ.get('AERO_REDO_PER_DAY') or d.get('redo_per_day') or 5)


def silent_window():
    """(from, to) as timestamps: recordings made in this window have no sound (look.json "silent"; 2026-11-26 to 2026-11-27 21:37 Taiwan
    time a code comment had swallowed the music of the tours). They are recorded again before any other film (the user, 2026-11-27)."""
    try:
        import datetime
        d = json.load(open(os.path.join(PKG, '_tools', 'look.json'), encoding='utf-8')).get('silent') or {}
        f = lambda t: datetime.datetime.fromisoformat(str(t).replace('Z', '+00:00')).timestamp()
        return (f(d['from']), f(d['to'])) if d.get('from') and d.get('to') else None
    except Exception: return None


def is_silent(name, win=None):
    win = win or silent_window(); t = rec_time(name)
    return bool(win and t and win[0] <= t < win[1])


def complete_places():
    """places whose four 5-minute films are all on YouTube in a current recording (the package's _tools/film_look.py): their 30-minute film
    may be recorded (the user, 2026-11-27 22:33); None when it cannot be told (then nothing is held back)"""
    try:
        sys.path.insert(0, os.path.join(PKG, '_tools')); import film_look
        return film_look.complete_places(PKG, os.path.join(V7, 'tours_out'))
    except Exception: return None


def on_youtube():
    try: up = json.load(open(os.path.join(PKG, '_tools', 'youtube_uploaded.json'), encoding='utf-8'))
    except Exception: up = {}
    return {f for f, e in up.items() if e.get('id') and not e.get('gone')}


def rec_time(name):
    p = os.path.join(OUT, name + '.mp4')
    return os.path.getmtime(p) if os.path.exists(p) else None


def short_sources():
    """Films that a YouTube Short is cut from (the package's _tools/promo/spec.json) and whose Short is up (youtube_shorts.json): recorded
    again first, so each Short is remade with the new look and its 「相關影片」 points at the new film (2026-11-26)"""
    try:
        spec = json.load(open(os.path.join(PKG, '_tools', 'promo', 'spec.json'), encoding='utf-8')).get('shorts', [])
        up = json.load(open(os.path.join(PKG, '_tools', 'youtube_shorts.json'), encoding='utf-8'))
    except Exception: return set()
    return {s['source'] for s in spec if (up.get(s['file']) or {}).get('id')}


def bare_on_youtube():
    """Films whose version on YouTube has no dashboard and no satellite and flight-path insets (recorded before 2026-11-25, the package's
    _tools/film_look.py): recorded again before the films that already have them; their description changes with the film (the user, 2026-11-27)"""
    try:
        sys.path.insert(0, os.path.join(PKG, '_tools')); import film_look
        up = json.load(open(os.path.join(PKG, '_tools', 'youtube_uploaded.json'), encoding='utf-8'))
        try: folders = {m['file']: m.get('folder') for m in json.load(open(os.path.join(PKG, 'youtube_metadata.json'), encoding='utf-8')).get('videos', [])}
        except Exception: folders = {}
        since = film_look.hud_since(PKG)
        return {f for f, e in up.items() if e.get('id') and not e.get('gone') and film_look.bare_on_youtube(f, e, OUT, PKG, folders.get(f), since)}
    except Exception: return set()


def one_run(allj, todo, limit):
    """What one daily run records: one evening's new films (a place in Taiwan and one abroad, their four films together, + 1 other film; in the order
    youtube_upload.py --schedule evening publishes them), then up to redo_per_day films that are on YouTube but have the old look
    (or are missing here), to be replaced: those without the dashboard on YouTube (recorded before 2026-11-25) first, among them those a
    Short is cut from first. Films recorded with an old look that never went up are new
    films again."""
    since, redo = look(); yt = on_youtube(); want = {j['name'] for j in todo}
    old = {j['name'] for j in allj if j['name'] not in want and since and (rec_time(j['name']) or since) < since}
    groups, other, again = [], [], []
    for j in allj:
        if j['name'] not in want and j['name'] not in old: continue
        if j['name'] in yt: again.append(j); continue
        if str(j.get('kind')) in SCENIC:
            if groups and groups[-1][0]['place'] == j['place']: groups[-1].append(j)
            else: groups.append([j])
        else: other.append(j)
    pick = [g for g in groups if is_tw(g[0]['place'])][:PER_EVENING['tw']] + [g for g in groups if not is_tw(g[0]['place'])][:PER_EVENING['world']]
    ev = [j for g in sorted(pick, key=groups.index) for j in g] + other[:PER_EVENING['other']]
    rq = STATE.get('requeued') or set(); ev = [j for j in allj if j['name'] in rq and j['name'] not in yt and j not in ev] + ev   # recordings set aside for stuttering go first
    src = short_sources()                     # films a Short is cut from first (the user, 2026-11-26), then the ones already set aside here
    bare = bare_on_youtube()                  # but films without the dashboard on YouTube before all others (the user, 2026-11-27)
    win = silent_window()                     # and films recorded without sound (2026-11-26/27) before everything else (the user, 2026-11-27)
    try: stut = set(json.load(open(os.path.join(OUT, 'stutter.json'), encoding='utf-8')))   # films whose picture stutters on YouTube (the user, 2026-11-29)
    except Exception: stut = set()
    try: qah = set(json.load(open(os.path.join(PKG, '_tools', 'qa_hold.json'), encoding='utf-8')))   # films taken off YouTube until they are fixed (2026-11-29): first of all
    except Exception: qah = set()
    # the user, 2026-11-30 18:50: 「已能組成playlist優先；之前錄不好重錄的優先」 — films recorded badly before (taken down, or stuttering) first; among
    # them the places that need the fewest films to have all of their films new (their playlist is complete first), one place after another
    bad = qah | stut; left = {}
    for j in again: left[j['place']] = left.get(j['place'], 0) + 1
    again.sort(key=lambda j: (j['name'] not in bad, not is_silent(j['name'], win), left.get(j['place'], 0), str(j['place']), j['name'] not in qah, j['name'] not in stut,
                              j['name'] not in bare, j['name'] not in src, j['name'] in old))
    run = ev[:limit] + again[:redo]
    for j in run:
        if j['name'] in old: set_aside_old(j['name'], since)
    return run


try:
    sys.path.insert(0, os.path.join(PKG, '_tools')); import rollback_partial as _rb    # 2026-12-03: an interrupted re-recording is undone next time
except Exception: _rb = None
if CONTEST: _rb = None


def set_aside_old(name, since):
    """Move an old-look recording (and its subtitled and web copies, and the package's copy) to _old_look/<date>/, so it is recorded
    again; nothing is deleted."""
    stamp = time.strftime('%Y%m%d', time.localtime(since)); moved = []; pairs = []
    for sub in ('', 'web', 'bilingual'):
        p = os.path.join(OUT, sub, name + '.mp4')
        if os.path.exists(p):
            d = os.path.join(OUT, '_old_look', stamp, sub or 'raw'); os.makedirs(d, exist_ok=True); t = os.path.join(d, name + '.mp4')
            if os.path.exists(t): t = os.path.join(d, name + time.strftime('.%H%M%S', time.localtime()) + '.mp4')
            os.replace(p, t); moved.append(sub or 'raw'); pairs.append([p, t])
    try:
        folder = next((m['folder'] for m in json.load(open(os.path.join(PKG, 'youtube_metadata.json'), encoding='utf-8'))['videos'] if m['file'] == name), None)
        p = folder and os.path.join(PKG, folder, name + '.mp4')
        if p and os.path.exists(p):
            d = os.path.join(PKG, '_old_look', stamp, folder); os.makedirs(d, exist_ok=True); t = os.path.join(d, name + '.mp4')
            if os.path.exists(t): t = os.path.join(d, name + time.strftime('.%H%M%S', time.localtime()) + '.mp4')
            os.replace(p, t); moved.append('package'); pairs.append([p, t])
    except Exception as e: say(f'  (package copy of {name} not moved: {e})')
    if _rb and pairs:
        try: _rb.note('aside', name, {'moved': pairs})
        except Exception: pass
    say(f'  old look, recorded again: {name} (earlier version kept in _old_look/{stamp}: {", ".join(moved)})')


PROBE = shutil.which('ffprobe') or next((p for p in ('/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe') if os.path.exists(p)), None)
_CK = {}


def picture_stops(p):
    """(seconds of picture, seconds in all) when the recording's picture stops early — the browser stopped delivering frames while the sound
    went on (it has happened on long sessions with a hidden window); None when the file is whole or cannot be checked (no ffprobe).
    Each file version is checked once (tours_out/video_check.json)."""
    if not PROBE or STATE.get('min', 2_000_000) < 2_000_000: return None
    ck = os.path.join(OUT, 'video_check.json')
    if not _CK:
        try: _CK.update(json.load(open(ck, encoding='utf-8')))
        except (OSError, ValueError): _CK['_'] = 1
    st = os.stat(p); sig = f'{st.st_size}:{int(st.st_mtime)}'; e = _CK.get(os.path.basename(p))
    if not (e and e.get('sig') == sig):
        try:
            j = json.loads(subprocess.run([PROBE, '-v', 'error', '-show_entries', 'stream=codec_type,duration:format=duration', '-of', 'json', p], capture_output=True, text=True, timeout=90).stdout or '{}')
            fd = float((j.get('format') or {}).get('duration') or 0); vd = max([float(x.get('duration') or 0) for x in j.get('streams', []) if x.get('codec_type') == 'video'] or [0])
        except Exception: return None
        e = _CK[os.path.basename(p)] = {'sig': sig, 'video': round(vd, 1), 'all': round(fd, 1)}
        try: t = ck + '.tmp'; json.dump(_CK, open(t, 'w', encoding='utf-8')); os.replace(t, ck)
        except OSError: pass
    if e['all'] > 30 and e['video'] < 0.95 * e['all']: return (e['video'], e['all'], 'stops')
    if 'still' not in e:                     # the picture runs to the end but never changes: the 3D view froze (lost graphics context) while captions went on
        e['still'] = frozen(p, e['video']); _CK[os.path.basename(p)] = e
        try: t = ck + '.tmp'; json.dump(_CK, open(t, 'w', encoding='utf-8')); os.replace(t, ck)
        except OSError: pass
    return (e['video'], e['all'], 'frozen') if e.get('still') else None


def frozen(p, dur):
    """True when five frames spread over the film are practically the same picture in the middle of the frame (captions and badges excluded)"""
    ff = shutil.which('ffmpeg') or next((x for x in ('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg') if os.path.exists(x)), None)
    if not ff or dur < 60: return False
    W, H = 64, 36; frames = []
    for k in (0.15, 0.35, 0.55, 0.75, 0.92):
        try: b = subprocess.run([ff, '-v', 'error', '-ss', f'{dur * k:.1f}', '-i', p, '-frames:v', '1', '-vf', f'scale={W}:{H},format=gray', '-f', 'rawvideo', '-'], capture_output=True, timeout=60).stdout
        except Exception: return False
        if len(b) < W * H: return False
        frames.append(b)
    def diff(a, b):
        n = 0; s = 0
        for y in range(8, 26):
            for x in range(6, 58): s += abs(a[y * W + x] - b[y * W + x]); n += 1
        return s / n
    return max(diff(frames[i], frames[i + 1]) for i in range(len(frames) - 1)) < 2.0


def set_aside(p, why):
    """move a broken recording to tours_out/_bad/ (kept, not deleted), so the film is recorded again"""
    d = os.path.join(OUT, '_bad'); os.makedirs(d, exist_ok=True); b, x = os.path.splitext(os.path.basename(p))
    q = os.path.join(d, f"{b}.{time.strftime('%Y%m%d-%H%M%S')}{x}")
    try: os.replace(p, q); say(f'  ！{os.path.basename(p)}: {why}; moved to tours_out/_bad/ and it will be recorded again')
    except OSError as e: say(f'  ！{os.path.basename(p)}: {why}; could not move it aside ({e})')


def stutter(p):
    """(seconds below 20 frames a second, longest jump between two frames in seconds, average frames a second) of a recording, from the
    times of its frames; None when it cannot be read"""
    if not PROBE: return None
    try: r = subprocess.run([PROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', p], capture_output=True, text=True, timeout=300)
    except Exception: return None
    ts = []
    for x in r.stdout.split():
        try: ts.append(float(x.strip(',')))
        except ValueError: pass
    if len(ts) < 300: return None
    ts.sort(); t0, t1 = ts[0], ts[-1]; per = {}
    for t in ts: per[int(t - t0)] = per.get(int(t - t0), 0) + 1
    whole = int(t1 - t0); low = sum(1 for k in range(whole) if per.get(k, 0) < 20)
    gap = max(b - a for a, b in zip(ts, ts[1:]))
    return low, round(gap, 2), round(len(ts) / max(1e-6, t1 - t0), 1)


def utc(t):
    try:
        import datetime
        return datetime.datetime.fromisoformat(str(t).replace('Z', '+00:00')).timestamp()
    except Exception: return 0


def score_cfg():
    """look.json "score" (the user, 2026-11-29): every film gets music of its own. {"from": <UTC>, "since": <UTC>}: recordings made between
    them carry the old music and are given the new one without recording the picture again (--rescore); "since" is also the look's "since",
    so until then they count as old. "stutter": recordings in that window whose picture stutters this badly are recorded again instead."""
    try: d = json.load(open(os.path.join(PKG, '_tools', 'look.json'), encoding='utf-8')).get('score') or {}
    except Exception: d = {}
    st = d.get('stutter') or {}
    return utc(d.get('from')), utc(d.get('since')), (st.get('low20', 20), st.get('gap', 1.0))


def rescore_list(allj):
    """the films to give their new music: recorded in the window of look.json "score", picture smooth enough (the others are recorded again,
    first of all: tours_out/stutter.json)"""
    a, b, lim = score_cfg()
    if not (a and b): return []
    todo, bad = [], {}
    for j in allj:
        t = rec_time(j['name'])
        if not t or not (a <= t < b): continue
        st = stutter(os.path.join(OUT, j['name'] + '.mp4'))
        if st and (st[0] >= lim[0] or st[1] >= lim[1]): bad[j['name']] = {'low20': st[0], 'gap': st[1], 'avg': st[2], 'mtime': t, 'at': time.strftime('%Y-%m-%d %H:%M'), 'by': 'rescore'}; continue
        todo.append(dict(j, rescore=True))
    if bad:
        try: k = json.load(open(os.path.join(OUT, 'stutter.json'), encoding='utf-8'))
        except Exception: k = {}
        k.update(bad); json.dump(k, open(os.path.join(OUT, 'stutter.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        say(f'{len(bad)} film(s) of that time stutter: they are recorded again (first) instead: ' + ', '.join(sorted(bad)))
    return todo


FF = shutil.which('ffmpeg') or next((x for x in ('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg') if os.path.exists(x)), None)


def packets(p):
    """the times (s) of the video packets of a file, in order"""
    r = subprocess.run([PROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', p], capture_output=True, text=True, timeout=300)
    ts = []
    for x in r.stdout.split():
        try: ts.append(float(x.strip(',')))
        except ValueError: pass
    return sorted(ts)


def retime(p, fps=30):
    """a fixed-step recording: frame n of the film is n/fps s into it, but the recorder stamped each frame with the time it was drawn. The
    frames are given their film times (copied, not encoded again; encoded again only for a stream with reordered frames). The number of
    frames in the file."""
    if not FF or not PROBE: raise RuntimeError('ffmpeg not found')
    info = json.loads(subprocess.run([PROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,has_b_frames', '-of', 'json', p], capture_output=True, text=True, timeout=60).stdout or '{}')
    st = (info.get('streams') or [{}])[0]; codec = st.get('codec_name') or ''; n = len(packets(p))
    if n < 2: raise RuntimeError('no frames')
    mp4 = p.lower().endswith('.mp4'); tmp = p + '.even' + ('.mp4' if mp4 else '.webm'); box = ['-video_track_timescale', str(fps * 1000), '-movflags', '+faststart'] if mp4 else []
    tries = []
    if int(st.get('has_b_frames') or 0): tries.append([FF, '-v', 'error', '-y', '-i', p, '-map', '0:v:0', '-vf', f'setpts=N/({fps}*TB)', '-r', str(fps)] + (['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p'] if mp4 else ['-c:v', 'libvpx-vp9', '-b:v', '6M']) + box + [tmp])
    else:
        tries.append([FF, '-v', 'error', '-y', '-i', p, '-map', '0:v:0', '-c', 'copy', '-bsf:v', f'setts=ts=N/({fps}*TB)'] + box + [tmp])     # FFmpeg 4.4 and later
        if codec == 'h264' and mp4: tries.append('annexb')                                                                                  # older FFmpeg
    for cmd in tries:
        if cmd == 'annexb':
            es = p + '.even.h264'
            ok = subprocess.run([FF, '-v', 'error', '-y', '-i', p, '-map', '0:v:0', '-c', 'copy', '-bsf:v', 'h264_mp4toannexb', '-f', 'h264', es]).returncode == 0 and \
                 subprocess.run([FF, '-v', 'error', '-y', '-fflags', '+genpts', '-framerate', str(fps), '-i', es, '-c', 'copy'] + box + [tmp]).returncode == 0
            try: os.remove(es)
            except OSError: pass
        else: ok = subprocess.run(cmd, capture_output=True, text=True, timeout=1800).returncode == 0
        if not ok or not os.path.exists(tmp): continue
        ts = packets(tmp); d = [b - a for a, b in zip(ts, ts[1:])]
        if len(ts) == n and d and max(d) < 1.5 / fps and min(d) > 0.5 / fps:
            os.replace(tmp, p); return n
    try: os.remove(tmp)
    except OSError: pass
    raise RuntimeError('ffmpeg could not set the frame times')


def box_h264(es, dst, fps=30):
    """frame by frame with the page's video encoder: the H.264 stream (Annex B, one frame after another, film frame n = n/fps s) into an .mp4
    (copied, not encoded again); the number of frames"""
    if not FF or not PROBE: raise RuntimeError('ffmpeg not found')
    if not os.path.exists(es) or os.path.getsize(es) < 10000: raise RuntimeError('no encoded video')
    tmp = dst + '.box.mp4'; box = ['-c', 'copy', '-video_track_timescale', str(fps * 1000), '-movflags', '+faststart', tmp]; why = 'ffmpeg failed'
    for cmd in ([FF, '-v', 'error', '-y', '-r', str(fps), '-i', es] + box,                                                        # input frame rate: frame n at n/fps
                [FF, '-v', 'error', '-y', '-framerate', str(fps), '-i', es, '-bsf:v', f'setts=ts=N/({fps}*TB)'] + box):           # (the stream's own timing ignored)
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
        if r.returncode or not os.path.exists(tmp): why = (r.stderr or 'ffmpeg failed').strip()[-200:]; continue
        ts = packets(tmp); d = [b - a for a, b in zip(ts, ts[1:])]
        if len(ts) >= 2 and max(d) < 1.5 / fps and min(d) > 0.5 / fps:
            os.replace(tmp, dst)
            try: os.remove(es)
            except OSError: pass
            return len(ts)
        why = 'frame times not even'
    try: os.remove(tmp)
    except OSError: pass
    raise RuntimeError(why)


def need_music():
    """fixed-step recordings still without their music (tours_out/need_music.json): {film name: {"file", "mtime", "at"}}; an entry whose
    recording has gone or changed since is dropped"""
    try: d = json.load(open(os.path.join(OUT, 'need_music.json'), encoding='utf-8'))
    except Exception: return {}
    return {k: v for k, v in d.items() if os.path.exists(os.path.join(OUT, v.get('file', ''))) and abs(os.path.getmtime(os.path.join(OUT, v['file'])) - v.get('mtime', 0)) < 2}


def mark_music(file, waiting):
    d = need_music(); base = os.path.splitext(os.path.basename(file))[0]
    if waiting: d[base] = {'file': os.path.basename(file), 'mtime': os.path.getmtime(os.path.join(OUT, os.path.basename(file))), 'at': time.strftime('%Y-%m-%d %H:%M')}
    else: d.pop(base, None)
    t = os.path.join(OUT, 'need_music.json.tmp'); json.dump(d, open(t, 'w', encoding='utf-8'), ensure_ascii=False, indent=1); os.replace(t, os.path.join(OUT, 'need_music.json'))


def add_music(job):
    """the music of a fixed-step recording (it was recorded without sound): the pieces the page rendered offline, joined, put into the
    recording (the picture is copied, not encoded again)"""
    if not FF or not PROBE: raise RuntimeError('ffmpeg not found')
    name = job['name']; e = need_music().get(name)
    if not e: raise RuntimeError('the recording is not waiting for music (tours_out/need_music.json)')
    sd, wd = os.path.join(OUT, '_score'), os.path.join(WORK, 'score'); meta = json.load(open(os.path.join(sd, name + '.score.json'), encoding='utf-8'))
    parts = [os.path.join(wd, f'{name}.score{k:03d}.wav') for k in range(meta['pieces'])]
    if not all(os.path.exists(x) for x in parts): raise RuntimeError('pieces of the music missing')
    wav = os.path.join(wd, name + '.score.wav'); join_wavs(parts, wav, meta.get('overlap', 0.2))
    raw = os.path.join(OUT, e['file']); mp4 = raw.lower().endswith('.mp4')
    dur = lambda x: float(subprocess.run([PROBE, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', x], capture_output=True, text=True).stdout.strip() or 0)
    V = dur(raw); D = float(meta.get('dur') or V)
    af = f'atrim=start={D - V:.3f},asetpts=PTS-STARTPTS' if V and V < 0.97 * D else 'anull'   # a test recording of the end of a film (--from): the end of its music
    snd = os.path.join(sd, name + ('.m4a' if mp4 else '.opus.webm'))
    if subprocess.run([FF, '-v', 'error', '-y', '-i', wav, '-af', af] + (['-c:a', 'aac', '-b:a', '160k'] if mp4 else ['-c:a', 'libopus', '-b:a', '160k']) + [snd]).returncode: raise RuntimeError('the music could not be encoded')
    for x in parts + [wav]:
        try: os.remove(x)
        except OSError: pass
    tmp = raw + '.music' + ('.mp4' if mp4 else '.webm')
    r = subprocess.run([FF, '-v', 'error', '-y', '-i', raw, '-i', snd, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-t', f'{V:.3f}', '-metadata', 'comment='] + (['-movflags', '+faststart'] if mp4 else []) + [tmp])
    if r.returncode or not os.path.exists(tmp) or os.path.getsize(tmp) < 0.9 * os.path.getsize(raw):
        try: os.remove(tmp)
        except OSError: pass
        raise RuntimeError('the music could not be put into the recording')
    os.replace(tmp, raw); mark_music(e['file'], False)


def join_wavs(parts, dst, overlap):
    """join the pieces of a score, cross-fading the `overlap` seconds by which each piece runs into the next"""
    import wave, array
    out = None; data = array.array('h')
    for i, p in enumerate(parts):
        with wave.open(p, 'rb') as w:
            if out is None: out = w.getparams()
            a = array.array('h'); a.frombytes(w.readframes(w.getnframes()))
        n = int(overlap * out.framerate) * out.nchannels
        if i and n and len(data) >= n and len(a) >= n:
            base = len(data) - n
            for k in range(n): f = (k // out.nchannels) / (n // out.nchannels); data[base + k] = int(data[base + k] * (1 - f) + a[k] * f)
            a = a[n:]
        data.extend(a)
    with wave.open(dst, 'wb') as w: w.setparams(out); w.writeframes(data.tobytes())


def remux(job):
    """give a recording its new music (--rescore): the pieces the page rendered joined into one track, and every copy of the film (raw, web,
    the subtitled one, the package's) made again with the same picture (copied, not encoded again) and the new track. The earlier copies go to
    _old_look/<date>/ like any replaced recording (nothing is deleted); the new ones are newer than look.json "since", so YouTube gets them."""
    ff = shutil.which('ffmpeg') or next((x for x in ('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg') if os.path.exists(x)), None)
    if not ff or not PROBE: raise RuntimeError('ffmpeg not found')
    name = job['name']; sd, wd = os.path.join(OUT, '_score'), os.path.join(WORK, 'score'); meta = json.load(open(os.path.join(sd, name + '.score.json'), encoding='utf-8'))
    parts = [os.path.join(wd, f'{name}.score{k:03d}.wav') for k in range(meta['pieces'])]
    if not all(os.path.exists(p) for p in parts): raise RuntimeError('pieces of the music missing')
    wav = os.path.join(wd, name + '.score.wav'); join_wavs(parts, wav, meta.get('overlap', 0.2))
    dur = lambda p: float(subprocess.run([PROBE, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout.strip() or 0)
    raw = os.path.join(OUT, name + '.mp4'); V = dur(raw); D = float(meta.get('dur') or V)
    af = f'atempo={max(0.5, min(2.0, D / V)):.5f}' if V and abs(V / D - 1) > 0.005 else 'anull'   # a recording that ran longer than the film (the picture could not keep up): the music is stretched to fit
    m4a = os.path.join(sd, name + '.m4a')
    if subprocess.run([ff, '-v', 'error', '-y', '-i', wav, '-af', af, '-c:a', 'aac', '-b:a', '160k', m4a]).returncode: raise RuntimeError('the music could not be encoded')
    for p in parts + [wav]:
        try: os.remove(p)                        # the work files of this step (the .m4a is kept in tours_out/_score)
        except OSError: pass
    since, _ = look(); stamp = time.strftime('%Y%m%d', time.localtime(since)); copies = []
    for sub in ('', 'web', 'bilingual'):
        p = os.path.join(OUT, sub, name + '.mp4')
        if os.path.exists(p): copies.append((p, os.path.join(OUT, '_old_look', stamp, sub or 'raw')))
    try:
        folder = next((m['folder'] for m in json.load(open(os.path.join(PKG, 'youtube_metadata.json'), encoding='utf-8'))['videos'] if m['file'] == name), None)
        p = folder and os.path.join(PKG, folder, name + '.mp4')
        if p and os.path.exists(p): copies.append((p, os.path.join(PKG, '_old_look', stamp, folder)))
    except Exception: pass
    for p, d in copies:                          # raw first, so each later copy is newer than the one it is made from
        os.makedirs(d, exist_ok=True); old = os.path.join(d, name + '.mp4')
        if os.path.exists(old): old = os.path.join(d, name + time.strftime('.%H%M%S', time.localtime()) + '.mp4')
        os.replace(p, old); tmp = p + '.score.part.mp4'
        r = subprocess.run([ff, '-v', 'error', '-y', '-i', old, '-i', m4a, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-t', f'{dur(old):.3f}',
                            '-metadata', 'comment=', '-movflags', '+faststart', tmp])   # the new track has no narration yet: the copy must not keep the aero-voice tag of the one before
        if r.returncode or not os.path.exists(tmp) or os.path.getsize(tmp) < 0.5 * os.path.getsize(old):
            try: os.remove(tmp)
            except OSError: pass
            os.replace(old, p); raise RuntimeError(f'{os.path.basename(os.path.dirname(p)) or "raw"} copy could not be made; the earlier one is back in place')
        os.replace(tmp, p); time.sleep(1.1)


HEAVY = ('ffmpeg ', 'narrate.py', 'add_english_subs.py', 'youtube_upload.py', 'make_shorts.py', 'collect_videos.py', 'studio.py')


def wait_quiet(limit=1800):
    """a recording only starts when no other heavy job of this computer's AERO work runs (subtitles being burnt in, uploads, another
    recording): two at once made the picture stutter (2026-11-29). Waits up to `limit` seconds, then goes on."""
    me = os.getpid(); t0 = time.time(); said = 0
    while time.time() - t0 < limit:
        try: ps = subprocess.run(['ps', '-axo', 'pid=,ppid=,command='], capture_output=True, text=True, timeout=20).stdout.splitlines()
        except Exception: return
        busy = []
        for l in ps:
            f = l.split(None, 2)
            if len(f) < 3 or int(f[0]) == me or int(f[1]) == me: continue
            c = f[2]
            if 'ffprobe' in c or 'caffeinate' in c: continue
            if any(h in c for h in HEAVY) and ('python' in c or c.startswith('ffmpeg') or '/ffmpeg ' in c): busy.append(c[:80])
        if not busy: return
        if time.time() - said > 120: say('  waiting for other work to finish before recording: ' + ' | '.join(busy[:3])); said = time.time()
        time.sleep(15)


def requeue_stutter(allj):
    """films whose current recording stutters (tours_out/stutter.json, written by --rescore, by the upload check and by this recorder) are
    set aside to tours_out/_bad/ and recorded again in this run, before the others; three tries at most per film, then it waits (and is
    not uploaded) until it can be made another way"""
    try: k = json.load(open(os.path.join(OUT, 'stutter.json'), encoding='utf-8'))
    except Exception: return set()
    again = set()
    for j in allj:
        e = k.get(j['name']); t = rec_time(j['name'])
        if not e or not t or not e.get('mtime') or abs(t - e['mtime']) > 2: continue
        if e.get('tries', 0) >= 3: continue
        e['tries'] = e.get('tries', 0) + 1; set_aside(os.path.join(OUT, j['name'] + '.mp4'), f"the picture stutters ({e.get('low20')} s below 20 frames a second, longest jump {e.get('gap')} s); try {e['tries']} of 3")
        again.add(j['name'])
    if again: json.dump(k, open(os.path.join(OUT, 'stutter.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return again


def recorded(base):
    for ext in ('.mp4', '.webm'):
        p = os.path.join(OUT, base + ext)
        if os.path.exists(p) and os.path.getsize(p) > STATE.get('min', 2_000_000):
            bad = picture_stops(p)
            if bad: set_aside(p, f'the picture stops at {bad[0]:.0f} s of {bad[1]:.0f} s' if bad[2] == 'stops' else 'the picture is frozen (the 3D view stopped updating)'); return None
            return p
    return None


def finish(args, all_jobs):
    """media list for the local site, and web-ready copies when ffmpeg is installed"""
    items, ff = {}, shutil.which('ffmpeg'); web = os.path.join(OUT, 'web'); n = 0; mpath = os.path.join(V7, 'data', 'tours', 'media-local.json')
    try:                                                     # keep what is already listed and still on disk (for example a film cut from real footage)
        for k, v in (json.load(open(mpath, encoding='utf-8')).get('items') or {}).items():
            keep = {l: f for l, f in v.items() if os.path.exists(os.path.join(OUT, f))}
            if keep: items[k] = keep
    except Exception: pass
    for j in all_jobs:
        src = recorded(j['name'])
        if not src: continue
        rel = os.path.basename(src)
        if ff:
            os.makedirs(web, exist_ok=True); dst = os.path.join(web, j['name'] + '.mp4')
            if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
                codec = ''
                if shutil.which('ffprobe'): codec = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout.strip()
                copy = src.endswith('.mp4') and codec in ('h264', '')
                cmd = [ff, '-y', '-v', 'error', '-i', src] + (['-c', 'copy'] if copy else ['-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k']) + ['-movflags', '+faststart', dst + '.tmp.mp4']
                if subprocess.run(cmd).returncode == 0: os.replace(dst + '.tmp.mp4', dst)
                elif os.path.exists(dst + '.tmp.mp4'): os.remove(dst + '.tmp.mp4')
            if os.path.exists(dst): rel = 'web/' + os.path.basename(dst)
        items.setdefault(j['place'] + '/' + j['tour'], {})[j['lang']] = rel; n += 1
    json.dump({'base': 'tours_out/', 'items': items}, open(mpath, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    say(f'\n{n} video(s) in {OUT}' + ('' if ff else '  (ffmpeg not found: files are kept exactly as recorded)'))
    say('They now play inside the story card when the site is opened from this computer (start.command).')


def main():
    global OUT
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--langs', default='zh-Hant'); ap.add_argument('--only', default=''); ap.add_argument('--tour', default=''); ap.add_argument('--list', action='store_true')
    ap.add_argument('--serve', action='store_true'); ap.add_argument('--force', action='store_true'); ap.add_argument('--port', type=int, default=8777)
    ap.add_argument('--size', default='1280x720'); ap.add_argument('--mbps', type=float, default=5.0); ap.add_argument('--fps', type=int, default=30)
    ap.add_argument('--quality', default='high', choices=['low', 'mid', 'high']); ap.add_argument('--from', dest='start', type=float, default=0, help=argparse.SUPPRESS)
    ap.add_argument('--chrome', default=''); ap.add_argument('--no-browser', action='store_true'); ap.add_argument('--no-prewarm', action='store_true', help=argparse.SUPPRESS)
    ap.add_argument('--limit', type=int, default=0, help='record at most this many tours in this run (0 = all that are left)')
    ap.add_argument('--no-routes', action='store_true', help='leave out the route films (data/routes)')
    ap.add_argument('--same-window', action='store_true', help='record every film in one browser window (by default each film gets a fresh window)')
    ap.add_argument('--rescore', action='store_true', help='give the films recorded in look.json "score" (from … since) their new music, without recording the picture again; with --long, the long editions')
    ap.add_argument('--silent', action='store_true', help='record again every film recorded without sound (_tools/look.json "silent"); with --long, the long editions')
    ap.add_argument('--long', default='', help='record a long edition (data/tours_long, YouTube only) into tours_out/long/: a place id, name or number, "all", "daily" (one long film in Taiwan and one abroad) or "evening" (one evening of places with only a long film: 4 in Taiwan, 1 in East Asia, 1 other)')
    args = ap.parse_args()
    if _rb and not getattr(args, 'list', False):          # 2026-12-03: a re-recording or save that an interruption left half done is undone first
        try: _rb.aside(say); _rb.files(say)
        except Exception as e: say(f'（撤回中斷的工作沒有完成：{e}）')
    if not os.path.exists(os.path.join(V7, 'index.html')): sys.exit('✗ run this from the studio/ folder inside the AERO Explorer v7 package')
    os.makedirs(OUT, exist_ok=True); os.makedirs(WORK, exist_ok=True); STATE['log'] = open(os.path.join(OUT, 'studio-log.txt'), 'a', encoding='utf-8')
    w, h = (int(x) for x in args.size.lower().split('x'))
    if args.start: STATE['min'] = 50_000                      # partial test recordings are small
    if args.long:                                             # long editions: their own folder, never mixed with the daily films
        OUT = os.path.join(CONTEST or os.path.join(V7, 'tours_out'), 'long'); os.makedirs(OUT, exist_ok=True); allj = long_jobs(args)
        if not allj:
            if args.long == 'daily': say('no long edition to record (data/tours_long/index.json)'); return
            sys.exit(f'✗ no long edition matches "{args.long}" (data/tours_long/index.json)')
    else: allj = [] if args.serve else make_jobs(args)
    RS = rescore_list(allj) if args.rescore and args.long != 'evening' else [] if args.rescore else None       # the films that get their new music (92_score.js), without recording the picture again; --long evening --rescore: only the night's long films waiting for theirs
    if args.rescore:                                        # fixed-step recordings whose music was not added in their own run: first
        nm = need_music(); pend = [dict(j, rescore=True, fresh=True) for j in allj if j['name'] in nm]
        if pend: say(f'{len(pend)} recording(s) still without their music (tours_out/need_music.json): their music first'); RS = pend + [j for j in RS if j['name'] not in nm]
    if args.rescore and not RS: say('no film is waiting for its new music' + (' (long editions)' if args.long else '')); return
    if args.silent and RS is None:                                           # films recorded without sound: set aside (nothing deleted) and record again
        win = silent_window(); since, _ = look()
        todo = [j for j in allj if win and is_silent(j['name'], win)]
        if args.long and todo:                                # a long film again only once its place's four new 5-minute films are up
            ok = complete_places()
            if ok is not None:
                wait = [j for j in todo if j['place'] not in ok]; todo = [j for j in todo if j['place'] in ok]
                if wait: say(f'{len(wait)} long film(s) without sound wait for their place\'s four new 5-minute films: ' + ', '.join(j['place'] for j in wait))
        if not todo: say('no film recorded without sound is left' + (' (long editions)' if args.long else '')); return
        say(f'{len(todo)} film(s) recorded without sound: recording them again')
        for j in todo: set_aside_old(j['name'], since)
    if RS is None and not args.silent and not args.list and not args.serve: STATE['requeued'] = requeue_stutter(allj)   # stuttering recordings: again, first
    todo = RS if RS is not None else [j for j in allj if args.force or not recorded(j['name'])] if not args.silent else todo
    left = len(todo)
    if args.long == 'daily' and not args.silent and RS is None:              # one long film in Taiwan and one abroad each evening
        todo = [j for j in todo if not j.get('long_only')]                     # places with only a long film: --long evening
        since, _ = look(); ok = complete_places()
        old = [j for j in allj if recorded(j['name']) and since and (rec_time(j['name']) or since) < since]     # an old look or no sound: recorded again
        todo = todo + [j for j in old if j not in todo]
        if ok is not None:                                    # only places whose four new 5-minute films are on YouTube (2026-11-27 22:33)
            wait = sorted({j['place'] for j in todo if j['place'] not in ok}); todo = [j for j in todo if j['place'] in ok]
            if wait: say('long films waiting for their place\'s four new 5-minute films on YouTube: ' + ', '.join(wait))
        todo = [j for j in todo if is_tw(j['place'])][:LONG_PER_EVENING['tw']] + [j for j in todo if not is_tw(j['place'])][:LONG_PER_EVENING['world']]
        for j in todo:
            if recorded(j['name']): set_aside_old(j['name'], since)
        if not todo: say('no long film to record tonight (tours_out/long)'); return
    if args.long == 'evening' and not args.silent and RS is None:            # places with only a long film: one evening's worth (2026-12-11 on)
        todo = long_evening(todo)
        if not todo: say('no long-only film to record tonight (data/tours_long/index.json)'); return
    if args.limit > 0 and not args.silent and RS is None and not args.long: todo = one_run(allj, todo, args.limit)       # one evening's new films + a few old-look films to replace
    if args.list or (not args.serve and not todo):
        for j in allj: say(('  done ' if recorded(j['name']) else '  todo '), j['name'], '·', j['title'])
        say(f'{len(allj)} tour(s), {len(todo)} to record (about {len(todo) * 6.5 / 60:.1f} h)');
        if not args.list and allj and not args.long and not CONTEST: finish(args, allj)
        return
    STATE['jobs'] = todo; STATE['all_jobs'] = list(todo); STATE['total'] = len(todo); STATE['opts'] = {'w': w, 'h': h, 'bps': int(args.mbps * 1e6), 'fps': args.fps, 'quality': args.quality, 'from': args.start, 'prewarm': not args.no_prewarm, 'same_window': bool(args.same_window), 'fixed': FIXED, 've': os.environ.get('AERO_REC_VE', '1') != '0', 'clean': bool(CONTEST)}
    try: srv = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    except OSError as e: sys.exit(f'✗ port {args.port} is busy ({e}); try --port 8778')
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{args.port}/index.html'
    if args.serve:
        say(f'AERO Explorer v7 is served at {url}\nPress Ctrl+C to stop.')
        try:
            while True: time.sleep(3600)
        except KeyboardInterrupt: return
    hours = sum((j.get('dur') or 300) * 1.3 + 90 for j in todo) / 3600 if RS is None else len(todo) * 1.2 / 60
    if RS is not None: say(f'AERO Studio: {len(todo)} film(s) get their new music (the picture is not recorded again) — about {hours:.1f} hours')
    else:
        say(f'AERO Studio: {len(todo)} tour(s) to record, {w}x{h} at {args.mbps:g} Mbit/s — about {hours:.1f} hours. Output: {OUT}')
        if FIXED: say(f'Frame by frame: every frame is 1/{args.fps} s of the film however long it takes to draw (a heavy scene takes longer to record, it does not stutter); ' + ('the music of all of them comes after the last recording (AERO_MUSIC_LATER).' if MUSIC_LATER else 'each film gets its music right after it.'))
    if len(todo) < left: say(f'(--limit {args.limit}: {left - len(todo)} more tour(s) are left for the next run)')
    url += '?studio=1&lang='; chrome = args.chrome or find_chrome(); proc = None
    if not chrome or args.no_browser: STATE['opts']['same_window'] = True     # a window opened by hand records the whole list
    prof = os.path.join(WORK, 'chrome-profile')
    def launch(lang, music=False):
        if RS is None and not music:
            wait_quiet()                                       # no recording while subtitles are burnt in or videos go up
            if not wait_idle(): return None                    # nobody at the keyboard (AERO_REC_IDLE), or the recording window has ended
            STATE['phase'] = None; STATE['touch'] = 0; STATE['last'] = time.time()     # the page's silence is counted from here, not from before the wait
        os.makedirs(prof, exist_ok=True)
        cmd = [chrome, f'--app={url}{urllib.parse.quote(lang)}', f'--user-data-dir={prof}', f'--window-size={w},{h + 40}', '--window-position=40,40', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
               '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion,MacWebContentsOcclusion,IntensiveWakeUpThrottling',
               '--disable-background-media-suspend', '--force-device-scale-factor=1', '--no-first-run',
               '--no-default-browser-check', '--disable-session-crashed-bubble', '--hide-crash-restore-bubble']
        pr = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if sys.platform == 'darwin' and shutil.which('caffeinate'):          # keep the display and the computer awake while the window is open
            try: subprocess.Popen(['caffeinate', '-dims', '-w', str(pr.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except Exception: pass
        return pr
    def close(pr):
        if pr and pr.poll() is None:
            try:
                pr.terminate(); pr.wait(15)
            except Exception:
                try: pr.kill()
                except Exception: pass
    if chrome and not args.no_browser:
        if REC_IDLE and RS is None:
            i = hid_idle(); say(f'Recording only while the computer is not in use: a film starts after {REC_IDLE / 60:.0f} minutes without keyboard or mouse (now: ' + ('cannot be read; recording as before' if i is None else f'{i / 60:.0f} min') + ')' + (f'; no new film after {time.strftime("%H:%M", time.localtime(REC_UNTIL))}' if REC_UNTIL else ''))
        say('Opening', os.path.basename(chrome), '— keep that window open and visible; do not minimise it.')
        proc = launch(todo[0]['lang'], todo[0].get('fresh'))
        say('A line of progress appears here every 15 seconds. The first video is ready after about 7 minutes.')
    else: say(f'Chrome was not found. Open this address in Chrome or Edge and click once inside the page:\n  {url}{urllib.parse.quote(todo[0]["lang"])}')
    tries = {}
    try:
      while True:
        while not STATE['done'].wait(5):
              if proc is None and chrome and not args.no_browser:     # launch() found the recording window over while it waited for the computer to be free
                  say(f'No new recording after {time.strftime("%H:%M", time.localtime(REC_UNTIL))}: the computer was in use until then' if REC_UNTIL and time.time() > REC_UNTIL else 'No recording.'); STATE['stopped'] = True; break
              if proc and proc.poll() is not None: say('The browser window was closed; stopping.'); STATE['stopped'] = True; break
              if proc and REC_IDLE and RS is None and STATE.get('phase') != 'save' and next_jobs() and not next_jobs()[0].get('fresh'):      # someone is using the computer: this film is stopped (not a music job)
                  i = hid_idle(); STATE['touch'] = STATE.get('touch', 0) + 1 if i is not None and i < 6 else STATE.get('touch', 0)
                  if STATE['touch'] >= 3:
                      say(f'  {time.strftime("%H:%M")} someone is using the computer: this film is stopped (its picture would stutter) and recorded again after {REC_IDLE / 60:.0f} minutes without keyboard or mouse')
                      close(proc); proc = launch(next_jobs()[0]['lang'], next_jobs()[0].get('fresh')) if next_jobs() else None; STATE['last'] = time.time(); continue
              if STATE['lost'] and proc:          # graphics lost in the page: the same film again, in a fresh window (twice at most)
                  n = STATE['lost']; STATE['lost'] = None; tries[n] = tries.get(n, 0) + 1
                  if tries[n] >= 2: STATE['skip'].add(n); STATE['attempted'].add(n); say(f'  ✗ {n}: the graphics were lost twice on this film; it is left for the next run')
                  if not next_jobs(): break
                  close(proc); STATE['last'] = time.time(); proc = launch(next_jobs()[0]['lang'], next_jobs()[0].get('fresh')); continue
              quiet = time.time() - STATE['last']
              if proc and quiet > HANG:   # the page reports every 15 s: this long a silence means it has stopped (crashed tab, stuck graphics); start the browser again
                  nm = need_music(); left = [j for j in STATE['jobs'] if (j['name'] in nm and jkey(j) not in STATE['attempted']) if j.get('fresh')] + [j for j in STATE['jobs'] if not j.get('fresh') and not recorded(j['name']) and j['name'] not in STATE['skip']]
                  if left:
                      n = left[0]['name']; tries[n] = tries.get(n, 0) + 1
                      if tries[n] >= 2: STATE['skip'].add(n); say(f'  ✗ {n}: the page stopped twice on this film; it is left for the next run'); left = left[1:]
                  if not left: break
                  say(f'The page has said nothing for {quiet / 60:.0f} minutes; restarting the browser and going on with {left[0]["name"]}')
                  close(proc); STATE['jobs'] = left; STATE['attempted'] -= {jkey(j) for j in left}; STATE['last'] = time.time(); proc = launch(left[0]['lang'], left[0].get('fresh')); continue
              if quiet > 600: say('No sign of life from the page for 10 minutes; stopping. Run the same command again to continue.'); STATE['stopped'] = True; break
        nj = next_jobs()
        if REC_UNTIL and nj and not nj[0].get('fresh') and nj[0].get('long_only') and time.time() + long_minutes(nj[0]) * 60 > REC_UNTIL + 1800:   # it would run far past the window
            say(f'{nj[0]["name"]}: about {long_minutes(nj[0]):.0f} min of recording would end after {time.strftime("%H:%M", time.localtime(REC_UNTIL + 1800))}: left for the next night ({len(nj)} film(s))'); break
        if REC_UNTIL and time.time() > REC_UNTIL and next_jobs() and not next_jobs()[0].get('fresh'):     # the night repair window: what is left waits for the next night (a film's music is still added)
            say(f'No new recording after {time.strftime("%H:%M", time.localtime(REC_UNTIL))} (night repair window): {len(next_jobs())} film(s) left for the next night'); break
        # one film per window: the page has finished its film; the next one starts in a fresh window
        if proc and not STATE.get('stopped') and next_jobs() and not STATE['opts'].get('same_window'):
            STATE['done'].clear(); close(proc); STATE['last'] = time.time(); proc = launch(next_jobs()[0]['lang'], next_jobs()[0].get('fresh')); continue
        # films whose picture stopped early were set aside: record them once more, in a fresh browser window
        again = [j for j in STATE.get('all_jobs', []) if j['name'] in set(STATE.get('retry', []))] if not STATE.get('retried') and not (REC_UNTIL and time.time() > REC_UNTIL) else []
        if not again or not proc or STATE.get('stopped'): break
        STATE['retried'] = True; STATE['retry'] = []; say(f'Recording {len(again)} film(s) again whose picture stopped early or stuttered: ' + ', '.join(j['name'] for j in again))
        if any(j['name'] in STATE['stuttered'] for j in again) and STATE['opts'].get('quality') == 'high': STATE['opts']['quality'] = 'mid'; say('  (a lighter scene this time: quality mid)')
        close(proc); STATE['jobs'] = again; STATE['attempted'] -= {j['name'] for j in again}; STATE['total'] += len(again); STATE['done'].clear(); STATE['last'] = time.time(); proc = launch(again[0]['lang'])
    except KeyboardInterrupt: say('\nStopped. Run the same command again to continue with the remaining tours.')
    close(proc)
    srv.shutdown()
    if not args.long and not CONTEST: finish(args, allj)
    bad = [r for r in STATE['results'] if r['result'].get('error') or not r['result'].get('name')]
    if bad: say(f'{len(bad)} tour(s) failed; run the command again to retry them.')
    if STATE['skip']: say(f"{len(STATE['skip'])} film(s) were left out after the page stopped twice on them; run the command again to retry them.")


if __name__ == '__main__': main()
