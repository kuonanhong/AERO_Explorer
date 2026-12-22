// All layout measurements are CSS pixels. The backing store follows screen DPI.
const mono = 'ui-monospace, SFMono-Regular, Consolas, monospace'
const sans = 'system-ui, "PingFang TC", "Microsoft JhengHei", sans-serif'
const clamp = (n, min, max) => Math.max(min, Math.min(n, max))

function interval(span, count) {
  const raw = span / count
  const scale = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 2.5, 5, 10].find(n => n * scale >= raw) * scale
}

function number(n, precision = 2) {
  if (Math.abs(n) >= 1e5 || (n !== 0 && Math.abs(n) < 0.0001)) return n.toExponential(1)
  return String(+n.toFixed(precision))
}

// Input samples are ordered by time. Do not extrapolate past a battery cutoff.
function atTime({x,y}, t) {
  let lo = 0, hi = Math.min(x.length, y.length) - 1
  if (hi < 0 || t < x[0] || t > x[hi]) return NaN
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (x[mid] <= t) lo = mid
    else hi = mid - 1
  }
  if (x[lo] === t) return y[lo]
  return y[lo] + (y[lo+1] - y[lo]) * ((t-x[lo]) / (x[lo+1]-x[lo]))
}

export function plot(canvas, {time=0, series=[], unit='', duration, markers=[], legendNote=''}) {
  const {width:w, height:h} = canvas.getBoundingClientRect()
  if (!(w > 0 && h > 0)) return
  const ratio = globalThis.devicePixelRatio || 1
  const pw = Math.round(w * ratio), ph = Math.round(h * ratio)
  if (canvas.width !== pw) canvas.width = pw
  if (canvas.height !== ph) canvas.height = ph
  const ctx = canvas.getContext('2d')
  ctx.save()
  ctx.setTransform(pw/w, 0, 0, ph/h, 0, 0)
  ctx.fillStyle = '#112c2f'
  ctx.fillRect(0,0,w,h)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  const line = (x1,y1,x2,y2,color,width=1,dashed=false) => {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.setLineDash(dashed ? [5,4] : [])
    ctx.beginPath()
    ctx.moveTo(x1,y1)
    ctx.lineTo(x2,y2)
    ctx.stroke()
  }
  const textWidth = label => ctx.measureText(label).width
  const end = duration > 0 ? duration : 1
  const t = clamp(time,0,end)
  const items = series.map(s => ({...s,value:atTime(s,t)}))
  const events = markers.filter(m => m.x >= 0 && m.x <= end)

  // Bound the legend area on narrow screens. Prefer preserving all series names.
  ctx.font = '600 12px ' + sans
  function layout(showValues) {
    let x = 13, y = 19
    return items.map(s => {
      const label = s.label + (showValues && Number.isFinite(s.value) ? '  ' + number(s.value) : '')
      const width = 26 + textWidth(label)
      if (x > 13 && x + width > w - 12) { x = 13; y += 20 }
      const entry = {x,y,label}
      x += width + 20
      return entry
    })
  }
  let labels = layout(true)
  if (labels.at(-1)?.y > Math.min(h * .21,60)) labels = layout(false)
  labels.forEach(({x,y,label},i) => {
    line(x,y,x+18,y,items[i].color,2.5,items[i].dashed)
    ctx.fillStyle = '#e1f6f1'
    ctx.fillText(label,x+25,y,w-x-37)
  })
  const header = (labels.at(-1)?.y ?? 0) + 22
  const top = header + (events.length ? 19 : 0)
  const bottom = h - 43 - 26

  let min = Infinity, max = -Infinity
  for (const s of items) {
    for (let i=0; i<s.y.length; i++) {
      if (!Number.isFinite(s.y[i]) || s.x[i] < 0 || s.x[i] > end) continue
      min = Math.min(min,s.y[i])
      max = Math.max(max,s.y[i])
    }
  }
  if (min > max) {min=0; max=1}
  const margin = min === max ? Math.max(1, Math.abs(min)*.08) : (max-min)*.06
  min -= margin
  max += margin
  const stepY = interval(max-min, Math.max(3, Math.floor((bottom-top)/36)))
  const ticks = []
  for (let i=Math.ceil(min/stepY); i<=Math.floor(max/stepY) && ticks.length < 30; i++) {
    ticks.push({v:i*stepY, label:number(i*stepY,8)})
  }
  ctx.font = '11px ' + mono
  const left = Math.max(37, textWidth(unit)+18, ...ticks.map(k => textWidth(k.label)+17))
  const right = w - 23 - textWidth(legendNote) - textWidth(number(end))/2
  const X = v => left + (right-left)*v/end
  const Y = v => bottom - (bottom-top)*(v-min)/(max-min)
  const grid = '#29484a'
  ctx.fillStyle = '#a9c8c6'
  ctx.textAlign = 'right'
  ctx.fillText(unit,left-9,top-12)
  for (const k of ticks) {
    line(left,Y(k.v),right,Y(k.v),k.v === 0 ? '#668081' : grid)
    ctx.fillText(k.label,left-9,Y(k.v))
  }
  const stepX = interval(end,Math.max(2, Math.floor((right-left)/52)))
  const xTicks = [0]
  for (let i=1; i*stepX < end && right-X(i*stepX)>41; i++) xTicks.push(i*stepX)
  xTicks.push(end)
  ctx.textAlign = 'center'
  for (const value of xTicks) {
    line(X(value),top,X(value),bottom,grid)
    ctx.fillText(number(value, value === end ? 3 : 7), X(value), bottom+15)
  }
  ctx.textAlign = 'right'
  ctx.fillText(legendNote,w-9,bottom+15)
  line(left,bottom,right,bottom,'#4b686b')

  ctx.font = '11px ' + sans
  ctx.fillStyle = '#ffd48c'
  ctx.textAlign = 'left'
  let nextLabel = left
  for (const m of events.sort((a,b) => a.x-b.x)) {
    const x = X(m.x)
    line(x,top,x,bottom,'#bb9f6b',1,true)
    const size = textWidth(m.label)
    const start = clamp(x-size/2,left,right-size)
    if (start < nextLabel) continue
    ctx.fillText(m.label,start,top-12)
    nextLabel = start + size + 9
  }

  ctx.save()
  ctx.beginPath()
  ctx.rect(left-5,top-5,right-left+10,bottom-top+10)
  ctx.clip()
  ctx.lineJoin = 'round'
  for (let j=items.length-1; j>=0; j--) {
    const s = items[j]
    ctx.strokeStyle = s.color
    ctx.lineWidth = j === 0 ? 2.6 : 1.9
    ctx.setLineDash(s.dashed ? [5,4] : [])
    ctx.beginPath()
    let drawing = false
    for (let i=0; i<s.x.length; i++) {
      const x = X(s.x[i]), y = Y(s.y[i])
      if (!Number.isFinite(x+y)) {drawing=false; continue}
      if (drawing) ctx.lineTo(x,y)
      else ctx.moveTo(x,y)
      drawing = true
    }
    ctx.stroke()
  }
  line(X(t),top,X(t),bottom,'#e6fff6b3')
  for (let j=items.length-1; j>=0; j--) {
    const s = items[j]
    const single = s.x.length === 1
    const v = single ? s.y[0] : s.value
    if (!Number.isFinite(v)) continue
    ctx.fillStyle = s.color
    ctx.strokeStyle = '#112c2f'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(X(single ? s.x[0] : t),Y(v),j===0 ? 4 : 3.4,0,Math.PI*2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
  ctx.restore()
}
