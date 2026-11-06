// Procedural backdrop: night sky, stars, aurora, mountains, sea and the ice floe. Flat two-tone + highlight lines.
export const W = 1920, H = 1080
export const HORIZON = 520
export const FLOE = { cx: 880, cy: 735, rx: 800, ry: 262 }

const hash = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x) }
const stars = Array.from({ length: 220 }, (_, i) => ({ x: hash(i, 1), y: hash(i, 2) * 0.46, r: 0.7 + hash(i, 3) * 1.8, p: hash(i, 4) * 6.28 }))

function disc(ctx, x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill() }

function floePath(ctx, dx, dy, k = 1) {
  const { cx, cy, rx, ry } = FLOE
  ctx.beginPath()
  const n = 64
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2
    const wob = 1 + (hash(i % n, 7) - 0.5) * 0.07 + Math.sin(a * 3) * 0.025
    ctx.lineTo(cx + dx + Math.cos(a) * rx * wob * k, cy + dy + Math.sin(a) * ry * wob * k)
  }
  ctx.closePath()
}

let staticLayer = null
function buildStatic() {
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  // mountains (two ranges)
  const ranges = [
    { n: 11, base: HORIZON, h: 230, lit: '#22407a', shade: '#18305f', snow: '#b8cdee', snowS: '#8ea8d4', seed: 11 },
    { n: 8, base: HORIZON + 6, h: 150, lit: '#2b5291', shade: '#1f3f78', snow: '#dceaff', snowS: '#a9c3e8', seed: 29 },
  ]
  for (const L of ranges) {
    const span = W / (L.n - 2)
    for (let i = -1; i <= L.n; i++) {
      const x = i * span + hash(i, L.seed) * span * 0.4
      const hh = (0.5 + hash(i, L.seed + 1) * 0.55) * L.h
      const w = span * (0.7 + hash(i, L.seed + 2) * 0.5)
      const top = L.base - hh
      ctx.fillStyle = L.lit
      ctx.beginPath(); ctx.moveTo(x - w, L.base); ctx.lineTo(x, top); ctx.lineTo(x, L.base); ctx.fill()
      ctx.fillStyle = L.shade
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + w, L.base); ctx.lineTo(x, L.base); ctx.fill()
      const k = 0.3, sy = top + hh * k
      ctx.fillStyle = L.snow
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x - w * k, sy); ctx.lineTo(x - w * k * 0.6, sy - hh * 0.05); ctx.lineTo(x - w * k * 0.3, sy + hh * 0.04); ctx.lineTo(x, sy - hh * 0.03); ctx.fill()
      ctx.fillStyle = L.snowS
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, sy - hh * 0.03); ctx.lineTo(x + w * k * 0.4, sy + hh * 0.05); ctx.lineTo(x + w * k, sy); ctx.fill()
    }
  }
  // sea
  const g = ctx.createLinearGradient(0, HORIZON, 0, H)
  g.addColorStop(0, '#13306a'); g.addColorStop(1, '#071430')
  ctx.fillStyle = g
  ctx.fillRect(0, HORIZON, W, H - HORIZON)
  // floe: shadow in water, side, top, inner shade band, highlight lines
  ctx.globalAlpha = 0.35
  floePath(ctx, 10, 60, 1.03); ctx.fillStyle = '#030a1c'; ctx.fill()
  ctx.globalAlpha = 1
  floePath(ctx, 0, 40); ctx.fillStyle = '#4f93c4'; ctx.fill()
  floePath(ctx, 0, 22); ctx.fillStyle = '#79bde3'; ctx.fill()
  floePath(ctx, 0, 0); ctx.fillStyle = '#d7ecfb'; ctx.fill()
  ctx.save()
  floePath(ctx, 0, 0); ctx.clip()
  ctx.fillStyle = '#eef8ff'
  floePath(ctx, -40, -26, 0.86); ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4; ctx.lineCap = 'round'
  for (let i = 0; i < 9; i++) {
    const x = FLOE.cx - FLOE.rx * 0.7 + hash(i, 3) * FLOE.rx * 1.3
    const y = FLOE.cy - FLOE.ry * 0.7 + hash(i, 5) * FLOE.ry * 1.2
    const l = 60 + hash(i, 9) * 120
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y - l * 0.08); ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(120,170,215,0.5)'; ctx.lineWidth = 3
  for (let i = 0; i < 6; i++) {
    const x = FLOE.cx - FLOE.rx * 0.6 + hash(i, 13) * FLOE.rx * 1.2
    const y = FLOE.cy - FLOE.ry * 0.3 + hash(i, 15) * FLOE.ry * 0.9
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 30, y + 14); ctx.lineTo(x + 70, y + 8); ctx.stroke()
  }
  ctx.restore()
  // little icebergs
  for (const [x, y, s] of [[1720, 600, 1], [1840, 700, 0.7], [90, 640, 0.8], [1600, 980, 1.2], [170, 1010, 0.9]]) {
    ctx.fillStyle = '#d7ecfb'
    ctx.beginPath(); ctx.moveTo(x - 50 * s, y); ctx.lineTo(x - 18 * s, y - 40 * s); ctx.lineTo(x + 12 * s, y - 30 * s); ctx.lineTo(x + 50 * s, y); ctx.fill()
    ctx.fillStyle = '#9fcbe9'
    ctx.beginPath(); ctx.moveTo(x - 18 * s, y - 40 * s); ctx.lineTo(x + 12 * s, y - 30 * s); ctx.lineTo(x + 50 * s, y); ctx.lineTo(x + 4 * s, y); ctx.fill()
    ctx.fillStyle = 'rgba(3,10,28,.35)'
    ctx.beginPath(); ctx.ellipse(x, y + 6 * s, 56 * s, 8 * s, 0, 0, Math.PI * 2); ctx.fill()
  }
  return c
}

function aurora(ctx, t, k) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const bands = [
    { c: '92,242,176', y: 0.2, a: 1, sp: 0.22 },
    { c: '167,123,255', y: 0.28, a: 0.85, sp: -0.16 },
    { c: '92,242,176', y: 0.34, a: 0.5, sp: 0.1 },
  ]
  bands.forEach((b, i) => {
    const base = H * b.y
    const yAt = (x) => base + Math.sin(x * 0.0035 + t * b.sp + i * 2) * 40 + Math.sin(x * 0.009 - t * 0.4 * b.sp) * 14
    const hgt = (x) => (80 + 60 * Math.sin(x * 0.006 + t * 0.3 + i)) * k
    const alpha = 0.32 * b.a * Math.min(1.4, k)
    const g = ctx.createLinearGradient(0, base - 190, 0, base + 40)
    g.addColorStop(0, `rgba(${b.c},0)`)
    g.addColorStop(0.75, `rgba(${b.c},${alpha})`)
    g.addColorStop(1, `rgba(${b.c},0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    for (let x = -40; x <= W + 40; x += 30) ctx.lineTo(x, yAt(x) - hgt(x))
    for (let x = W + 40; x >= -40; x -= 30) ctx.lineTo(x, yAt(x) + 16)
    ctx.fill()
    ctx.strokeStyle = `rgba(${b.c},${alpha * 0.45})`
    ctx.lineWidth = 2.5
    ctx.beginPath()
    for (let x = 0; x < W; x += 20) {
      const q = 0.5 + 0.5 * Math.sin(x * 0.05 + t * 0.7 + i)
      if (q < 0.55) continue
      const y = yAt(x)
      ctx.moveTo(x, y); ctx.lineTo(x, y - hgt(x) * q * 1.2)
    }
    ctx.stroke()
  })
  ctx.restore()
}

export function drawBackground(ctx, t, auroraK = 1) {
  if (!staticLayer) staticLayer = buildStatic()
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON)
  g.addColorStop(0, '#050c22'); g.addColorStop(0.7, '#122658'); g.addColorStop(1, '#1d3a72')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, HORIZON + 2)
  for (const st of stars) {
    ctx.globalAlpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 0.9 + st.p))
    disc(ctx, st.x * W, st.y * H, st.r, '#e9f3ff')
  }
  ctx.globalAlpha = 1
  // moon
  const mx = 1500, my = 120, mr = 38
  ctx.globalAlpha = 0.08; disc(ctx, mx, my, mr * 2.8, '#cfe3ff'); ctx.globalAlpha = 1
  disc(ctx, mx, my, mr, '#d6def5'); disc(ctx, mx - mr * 0.12, my - mr * 0.1, mr * 0.9, '#f4f7ff')
  aurora(ctx, t, auroraK)
  ctx.drawImage(staticLayer, 0, 0)
  // water shimmer
  ctx.strokeStyle = 'rgba(160,210,255,0.22)'; ctx.lineWidth = 3; ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < 26; i++) {
    const y = HORIZON + 20 + hash(i, 21) * (H - HORIZON - 30)
    const x = ((hash(i, 22) * W + t * (8 + hash(i, 23) * 14)) % (W + 200)) - 100
    const l = 30 + hash(i, 24) * 60 * (0.6 + 0.4 * Math.sin(t + i))
    ctx.moveTo(x, y); ctx.lineTo(x + l, y)
  }
  ctx.stroke()
}

export function insideWalk(x, y, margin = 0.86) {
  const dx = (x - FLOE.cx) / (FLOE.rx * margin), dy = (y - (FLOE.cy + 10)) / (FLOE.ry * margin * 0.94)
  return dx * dx + dy * dy <= 1
}
export function randomWalkPoint(rand = Math.random, xmax = Infinity) {
  for (let i = 0; i < 50; i++) {
    const x = FLOE.cx + (rand() * 2 - 1) * FLOE.rx, y = FLOE.cy + (rand() * 2 - 1) * FLOE.ry
    if (insideWalk(x, y) && x < xmax) return { x, y }
  }
  return { x: FLOE.cx, y: FLOE.cy }
}
export function clampWalk(p) {
  if (insideWalk(p.x, p.y)) return p
  const cx = FLOE.cx, cy = FLOE.cy + 10
  const dx = p.x - cx, dy = p.y - cy
  const rx = FLOE.rx * 0.86, ry = FLOE.ry * 0.86 * 0.94
  const k = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry))
  p.x = cx + dx * k; p.y = cy + dy * k
  return p
}
