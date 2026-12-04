// Stage lighting for the finale, drawn in the same flat two-tone style as the backdrop:
// a flat darkness layer, crisp light cones that reveal the scene, and layered floor pools.
import { W, H } from './bg.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const SOURCE_Y = -140, TOP = 0.12, FLAT = 0.3
// Size and lamp position glide to new values; x/y follow the subject exactly.
const EASED = ['pool', 'floor', 'sx']

export function createLights(canvas) {
  const ctx = canvas.getContext('2d')
  const lights = new Map()
  let dark = 0, darkFrom = 0, darkTo = 0, darkAt = 0, darkMs = 1, painted = false

  function setDark(value, ms = 0) {
    darkFrom = dark; darkTo = value; darkAt = performance.now(); darkMs = Math.max(1, ms)
    if (!ms) dark = value
  }

  // x/y: the subject's feet. pool: the radius of the light on the floor. floor: how far below y
  // the cone meets the ground (a block top sits above the floor). sx: where the lamp hangs.
  function set(id, o) {
    let l = lights.get(id)
    if (!l) {
      l = { id, x: o.x, y: o.y, pool: 80, rgb: '255,244,225', floor: 0, sx: 0, level: 0, target: 0, rate: 8, ...o }
      l.sx = o.sx ?? l.x
      lights.set(id, l)
    }
    for (const k of EASED) if (o[k] !== undefined) l['t' + k] = o[k]
    for (const k of ['x', 'y', 'rgb', 'rate']) if (o[k] !== undefined) l[k] = o[k]
    if (o.target !== undefined) l.target = o.target
    return l
  }
  // Switch a light on quickly and steadily (no strobe, which reads as flicker on a big screen).
  function snap(id, o, reduced) {
    const l = set(id, { ...o, target: 1 })
    l.rate = reduced ? 4 : 16
    return l
  }
  function off(id, rate = 10) { const l = lights.get(id); if (l) { l.target = 0; l.rate = rate } }
  function clear() { lights.clear(); dark = darkTo = 0; darkMs = 1 }
  function get(id) { return lights.get(id) }
  // Skip every fade: used when jumping straight to the finished scene.
  function settle() {
    dark = darkFrom = darkTo; darkMs = 1
    for (const l of lights.values()) {
      l.level = l.target
      for (const k of EASED) if (l['t' + k] !== undefined) l[k] = l['t' + k]
      if (!l.target) lights.delete(l.id)
    }
  }

  function step(dt, now) {
    const u = clamp((now - darkAt) / darkMs, 0, 1)
    dark = darkFrom + (darkTo - darkFrom) * u * u * (3 - 2 * u)
    for (const l of lights.values()) {
      l.level += (l.target - l.level) * Math.min(1, dt * l.rate)
      for (const k of EASED) if (l['t' + k] !== undefined) l[k] += (l['t' + k] - l[k]) * Math.min(1, dt * 6)
      if (l.target === 0 && l.level < 0.004) lights.delete(l.id)
    }
  }

  function geometry(l) {
    const fx = l.x, fy = l.y + l.floor, rx = l.pool
    return { fx, fy, rx, ry: rx * FLAT, top: rx * TOP }
  }
  function cone(l, withPool = true) {
    const { fx, fy, rx, ry, top } = geometry(l)
    ctx.beginPath()
    ctx.moveTo(l.sx - top, SOURCE_Y); ctx.lineTo(l.sx + top, SOURCE_Y)
    ctx.lineTo(fx + rx, fy); ctx.lineTo(fx - rx, fy); ctx.closePath()
    if (withPool) ctx.ellipse(fx, fy, rx, ry, 0, 0, Math.PI * 2)
  }
  function pool(l, scale) {
    const { fx, fy, rx, ry } = geometry(l)
    ctx.beginPath(); ctx.ellipse(fx, fy, rx * scale, ry * scale, 0, 0, Math.PI * 2)
  }

  function render(dt, now, pxK) {
    step(dt, now)
    if (dark < 0.002 && !lights.size) {
      if (painted) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); painted = false }
      return
    }
    painted = true
    ctx.setTransform(pxK, 0, 0, pxK, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = `rgba(2, 6, 17, ${dark.toFixed(3)})`
    ctx.fillRect(0, 0, W, H)

    // Reveal the scene: most of the way inside the cone, fully on the floor pool.
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = '#000'
    for (const l of lights.values()) {
      const k = clamp(l.level, 0, 1)
      if (k < 0.01) continue
      ctx.globalAlpha = k * 0.78; cone(l); ctx.fill('nonzero')
      ctx.globalAlpha = k; pool(l, 1); ctx.fill()
    }

    // Tint the light: a faint flat cone and two stepped pools in the lamp's colour.
    ctx.globalCompositeOperation = 'source-over'
    for (const l of lights.values()) {
      const k = clamp(l.level, 0, 1)
      if (k < 0.01) continue
      ctx.fillStyle = `rgb(${l.rgb})`
      ctx.globalAlpha = k * 0.07; cone(l, false); ctx.fill()
      ctx.globalAlpha = k * 0.16; pool(l, 1); ctx.fill()
      ctx.globalAlpha = k * 0.16; pool(l, 0.62); ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // 0..1: whether a point (e.g. a snowflake) sits inside any cone.
  function glow(x, y) {
    let best = 0
    for (const l of lights.values()) {
      if (l.level < 0.05) continue
      const { fx, fy, rx, top } = geometry(l)
      const v = (y - SOURCE_Y) / (fy - SOURCE_Y)
      if (v < 0 || v > 1) continue
      const cx = l.sx + (fx - l.sx) * v, half = top + (rx - top) * v
      if (Math.abs(x - cx) < half) best = Math.max(best, l.level)
    }
    return best
  }

  return { setDark, set, snap, off, clear, get, settle, render, glow, get dark() { return dark } }
}
