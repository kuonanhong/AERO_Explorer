// 零相依套件的臨時教室主機。只提供訓練場需要的靜態檔案。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { parseArgs } from 'node:util';

const {values:{host, port}} = parseArgs({options:{
  host:{type:'string',default:'127.0.0.1'}, port:{type:'string',default:'8787'}
}});
if (!isIPv4(host) || !/^(127\.0\.0\.1$|192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(host))
  throw Error('請指定本機的私人區網 IPv4 位址或 127.0.0.1。');
if (!/^\d+$/.test(port) || Number(port)<1024 || Number(port)>65535) throw Error('請指定 1024 至 65535 的連接埠。');
const address = host + ':' + Number(port), base = 'http://' + address;
const protocol = 'fpv-classroom-v1', endpoint = '/fpv/__formation-v1';
const folder = new URL('./',import.meta.url);
const assets = new Map(['index.html','theory.js','theory.css','lab.css','lab.js','scene.js','scene-canvas.js',
  'controls.js','controls.css','room.js','flight.js','instruments.js','assets.js','records.js','classroom.md']
  .map(file => ['/fpv/'+file,new URL(file,folder)]));
const crew = (await readFile(assets.get('/fpv/index.html'),'utf8')).includes('../sim/vendor/three/');
const three = (crew ? '/sim' : '') + '/vendor/three/build/three.module.js';
assets.set(three, new URL('..'+three,folder));
const mainSite = 'https://kuonanhong.github.io/' + (crew ? 'Resilience_Crew_Lab' : 'AERO_Explorer');
const types = {html:'text/html',js:'text/javascript',css:'text/css',md:'text/plain'};

const rooms = new Map(), left = new Map();
function clean() {
  const now = Date.now();
  for (const [name,room] of rooms) {
    for (const [id,item] of room) if (item.until <= now) room.delete(id);
    if (!room.size) rooms.delete(name);
  }
  for (const [id,until] of left) if (until <= now) left.delete(id);
}
setInterval(clean, 1000).unref();
function valid(p) {
  return p && typeof p.room === 'string' && /^[\p{L}\p{N}._|-]{1,110}$/u.test(p.room) &&
    typeof p.id === 'string' && /^[a-f0-9]{24}$/.test(p.id) &&
    Number.isSafeInteger(p.joined) && p.joined > 0 &&
    typeof p.pilot === 'string' && p.pilot.length <= 20 && !/[\p{C}<>&"']/u.test(p.pilot) &&
    ['fly','finish','leave'].includes(p.state) &&
    [p.x,p.y,p.z,p.yaw,p.pitch,p.roll,p.elapsed,p.time].every(Number.isFinite) &&
    Math.abs(p.x)<=52 && p.y>=0 && p.y<=28 && Math.abs(p.z)<=55 &&
    [p.yaw,p.pitch,p.roll].every(v => Math.abs(v)<=3.15) && Number.isInteger(p.target) &&
    p.target>=0 && p.target<=50 && p.elapsed>=0 && p.elapsed<=604800 && p.time>=0 && p.time<=1209600;
}
function publish(p, reply) {
  const now = Date.now();
  const {id,room:name,state} = p;
  let room = rooms.get(name);
  const slot = name + '/' + id;
  if (state === 'leave') {
    if (room?.has(id) && room.get(id).data.state !== 'finish') room.delete(id);
    if (left.size < 4096) left.set(slot, now+5000); // 忽略離場前尚未抵達的封包。
    return reply(200);
  }
  if (left.has(slot)) return reply(200);
  if (!room) {
    if (rooms.size >= 32) return reply(409);
    rooms.set(name, room = new Map());
  }
  const old = room.get(id);
  if (!old && room.size >= 50) return reply(409);
  if (old && old.data.state === 'finish') return reply(200);
  if (old && now-old.seen<40 && state === 'fly') return reply(429);
  const {joined,pilot,x,y,z,yaw,pitch,roll,target,elapsed,time} = p;
  const data = {id,room:name,state,joined,pilot,x,y,z,yaw,pitch,roll,target,elapsed,time};
  room.set(id, {data,seen:now,until:now+(state==='finish'?30000:4500)});
  return reply(200, [...room.values()].filter(item => item.data.id !== id).map(item => item.data));
}

const server = createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Cache-Control','no-store');
  function reply(status, peers = []) {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify({protocol,peers}));
  }
  try {
    if (req.headers.host !== address || (req.headers.origin && req.headers.origin !== base)) return reply(403);
    const path = req.url.split('?')[0];
    if (path === endpoint) {
      if (req.method === 'GET') return reply(200);
      if (req.method !== 'POST') return reply(405);
      if (req.headers.origin !== base || req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(403);
      if (Number(req.headers['content-length'])>1024) return reply(413);
      let size=0, pieces=[];
      for await (const chunk of req) {
        if ((size += chunk.length) > 1024) return reply(413);
        pieces.push(chunk);
      }
      const p = JSON.parse(Buffer.concat(pieces).toString());
      if (!valid(p)) return reply(400);
      return publish(p,reply);
    }
    if (!['GET','HEAD'].includes(req.method)) return reply(405);
    if (path === '/' || path === '/fpv') {
      res.writeHead(302,{Location:'/fpv/'}); return res.end();
    }
    if (path === '/index.html' || path === '/learning/index.html') {
      res.writeHead(302,{Location:mainSite+path}); return res.end();
    }
    const url = assets.get(path === '/fpv/' ? '/fpv/index.html' : path);
    if (!url) return reply(404);
    const file = await readFile(url).catch(() => null);
    if (!file) return reply(404);
    res.writeHead(200,{'Content-Type':types[url.pathname.split('.').pop()]+'; charset=utf-8','Content-Length':file.length});
    res.end(req.method==='HEAD' ? undefined : file);
  } catch { if (!res.headersSent) reply(400); else res.end(); }
});
server.maxConnections = 400;
server.requestTimeout = 7000;
server.headersTimeout = 6000;
server.listen(Number(port), host, () => console.log('FPV 教室已開啟 ' + base + '/fpv/ （按 Ctrl+C 結束）'));
