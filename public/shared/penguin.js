// Penguin Party — shared procedural penguin art (phone + big screen).
// Flat two-tone SVG built from small helpers. viewBox 0 0 100 100, feet at y≈92.

export const STAGES = ['egg', 'cracked', 'chick', 'fluffy', 'emperor']
export const STAGE_LABEL = { egg: 'Egg', cracked: 'Hatchling', chick: 'Chick', fluffy: 'Fluffball', emperor: 'Emperor' }
export const STAGE_EMOJI = { egg: '🥚', cracked: '🐣', chick: '🐥', fluffy: '☁️', emperor: '👑' }
export const STAGE_XP = { egg: 0, cracked: 1, chick: 2, fluffy: 3, emperor: 5 }
export const EMOJI = ['🐧', '🌮', '🍵', '🧊', '🐟', '⭐', '🎩', '🌈']

export function stageForXp(xp = 0) {
  if (xp >= 5) return 'emperor'
  if (xp >= 3) return 'fluffy'
  if (xp >= 2) return 'chick'
  if (xp >= 1) return 'cracked'
  return 'egg'
}

/** Progress toward the next stage: { stage, next, from, need } (next/need null at emperor). */
export function nextStage(xp = 0) {
  const stage = stageForXp(xp)
  const next = STAGES[STAGES.indexOf(stage) + 1] || null
  return { stage, next, from: STAGE_XP[stage], need: next ? STAGE_XP[next] : null }
}

const C = {
  navy: '#1d2b53', navyShade: '#131d3b', belly: '#f6f9ff', bellyShade: '#dbe5f3',
  beak: '#ff9f1c', beakShade: '#e2780a', eye: '#0b1026', cheek: '#ff8fb1',
  shell: '#f5ecda', shellShade: '#ddcfb3', speck: '#c4ad86',
  chick: '#a9b3c4', chickShade: '#8a95a9', chickBelly: '#cdd5e1',
  fluff: '#8f8379', fluffShade: '#736860', fluffBelly: '#b9ada2',
  gold: '#ffd23f', goldShade: '#e7a90f', patch: '#ffc247',
  hl: 'rgba(255,255,255,0.38)',
}

// ---------------------------------------------------------------- helpers
function hexRgb(h) {
  h = String(h || '#ff6b9a').replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16) || 0
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export function shade(hex, k = 0.78) {
  const [r, g, b] = hexRgb(hex)
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0')
  return `#${f(r)}${f(g)}${f(b)}`
}
const f1 = (n) => +(+n).toFixed(2)
const circle = (cx, cy, r, fill, extra = '') => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="${fill}" ${extra}/>`
const ellipse = (cx, cy, rx, ry, fill, extra = '') =>
  `<ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${fill}" ${extra}/>`
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`
const line = (d, stroke = C.hl, w = 2.2) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`

/** Two-tone fill: shade everywhere, base squeezed toward the left edge → crescent of shade on the right. */
function twoTone(d, base, dark, leftX, k = 0.9, rim = false) {
  return path(d, dark, rim ? 'stroke="rgba(170,200,255,.45)" stroke-width="1.6"' : '') + path(d, base, `transform="translate(${leftX} 0) scale(${k} 1) translate(${-leftX} 0)"`)
}

/** Scalloped "fluffy" outline around an ellipse. */
function fluffPath(cx, cy, rx, ry, n = 14, bump = 3.2) {
  let d = ''
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2
    const x = cx + Math.cos(a) * rx
    const y = cy + Math.sin(a) * ry
    if (i === 0) { d += `M${f1(x)} ${f1(y)}`; continue }
    const am = a - Math.PI / n
    d += ` Q${f1(cx + Math.cos(am) * (rx + bump))} ${f1(cy + Math.sin(am) * (ry + bump))} ${f1(x)} ${f1(y)}`
  }
  return d + 'Z'
}

function eyes(x1, x2, y, r, mood) {
  return [x1, x2]
    .map((x) => {
      if (mood === 'happy') {
        return `<g class="pp-eye">${line(`M${x - r * 0.85} ${y + r * 0.35} Q${x} ${y - r * 1.1} ${x + r * 0.85} ${y + r * 0.35}`, C.eye, r * 0.55)}</g>`
      }
      if (mood === 'sleep') {
        return `<g class="pp-eye">${line(`M${x - r * 0.8} ${y} Q${x} ${y + r * 0.7} ${x + r * 0.8} ${y}`, C.eye, r * 0.5)}</g>`
      }
      return `<g class="pp-eye">${circle(x, y, r, '#fff')}${circle(x + r * 0.15, y + r * 0.08, r * 0.62, C.eye)}${circle(x + r * 0.4, y - r * 0.3, r * 0.24, '#fff')}</g>`
    })
    .join('')
}
const cheeks = (x1, x2, y, r = 3) => ellipse(x1, y, r, r * 0.62, C.cheek, 'opacity=".6"') + ellipse(x2, y, r, r * 0.62, C.cheek, 'opacity=".6"')
function beak(cx, y, w, h, mood) {
  const top = path(`M${cx - w / 2} ${y} Q${cx} ${y - h * 0.35} ${cx + w / 2} ${y} L${cx} ${y + h}Z`, C.beak)
  const low = path(`M${cx - w * 0.28} ${y + h * 0.45} L${cx + w * 0.28} ${y + h * 0.45} L${cx} ${y + h}Z`, C.beakShade)
  return top + low
}
const feet = (y, gap = 10, w = 7.5) => ellipse(50 - gap, y, w, 3.4, C.beak) + ellipse(50 + gap, y, w, 3.4, C.beak) +
  ellipse(50 - gap + 2, y + 0.9, w * 0.6, 1.6, C.beakShade) + ellipse(50 + gap + 2, y + 0.9, w * 0.6, 1.6, C.beakShade)
function wing(side, x, y, len, w, fill) {
  // side -1 = left, 1 = right. Flipper hangs from (x,y).
  const d = `M${x} ${y} C${x + side * w * 1.4} ${y + len * 0.25} ${x + side * w * 1.1} ${y + len * 0.8} ${x + side * w * 0.5} ${y + len} C${x + side * w * 0.1} ${y + len * 0.7} ${x - side} ${y + len * 0.35} ${x} ${y}Z`
  return `<g class="pp-wing pp-wing-${side < 0 ? 'l' : 'r'}" style="transform-box:view-box;transform-origin:${x}px ${y}px">${path(d, fill)}</g>`
}

// ---------------------------------------------------------------- accessories
// anchor: { cx, top, headR, eyeY, eyeX1, eyeX2, neckY, neckW }
function accessory(kind, color, a) {
  const c = color || '#ff6b9a'
  const d = shade(c, 0.72)
  const { cx, top, headR, eyeY, eyeX1, eyeX2, neckY, neckW } = a
  switch (kind) {
    case 'scarf': {
      const h = 7
      const L = cx - neckW / 2
      const R = cx + neckW / 2
      return `<g class="pp-acc">${path(`M${L} ${neckY - h / 2} Q${cx} ${neckY + 3} ${R} ${neckY - h / 2} L${R - 1} ${neckY + h / 2} Q${cx} ${neckY + h + 3} ${L + 1} ${neckY + h / 2}Z`, c)}${path(`M${cx + neckW * 0.16} ${neckY + 3} L${cx + neckW * 0.34} ${neckY + 2} L${cx + neckW * 0.38} ${neckY + 17} L${cx + neckW * 0.2} ${neckY + 16}Z`, d)}${line(`M${L + 3} ${neckY - 1} Q${cx} ${neckY + 4} ${R - 3} ${neckY - 1}`, 'rgba(255,255,255,.35)', 1.4)}</g>`
    }
    case 'beanie': {
      const w = headR * 1.55
      const y = top + headR * 0.42
      return `<g class="pp-acc">${path(`M${cx - w / 2} ${y} C${cx - w / 2} ${top - headR * 0.5} ${cx + w / 2} ${top - headR * 0.5} ${cx + w / 2} ${y}Z`, c)}${path(`M${cx - w / 2 - 1.5} ${y - 4} L${cx + w / 2 + 1.5} ${y - 4} L${cx + w / 2 + 1.5} ${y + 2} Q${cx} ${y + 4} ${cx - w / 2 - 1.5} ${y + 2}Z`, d)}${circle(cx + 2, top - headR * 0.3, 4.6, '#fff')}${circle(cx + 3.2, top - headR * 0.3 + 1.2, 2.6, '#e3eaf6')}</g>`
    }
    case 'bowtie': {
      const y = neckY
      return `<g class="pp-acc">${path(`M${cx} ${y} L${cx - 11} ${y - 6.5} Q${cx - 13} ${y} ${cx - 11} ${y + 6.5}Z`, c)}${path(`M${cx} ${y} L${cx + 11} ${y - 6.5} Q${cx + 13} ${y} ${cx + 11} ${y + 6.5}Z`, d)}${circle(cx, y, 3.2, c)}</g>`
    }
    case 'glasses': {
      const r = Math.max(4.8, (eyeX2 - eyeX1) * 0.38)
      const st = `fill="rgba(255,255,255,.16)" stroke="${c}" stroke-width="2.4"`
      return `<g class="pp-acc"><circle cx="${eyeX1}" cy="${eyeY}" r="${r}" ${st}/><circle cx="${eyeX2}" cy="${eyeY}" r="${r}" ${st}/>${line(`M${eyeX1 + r} ${eyeY} Q${cx} ${eyeY - 3} ${eyeX2 - r} ${eyeY}`, c, 2.2)}</g>`
    }
    case 'flower': {
      const fx = cx + headR * 0.66
      const fy = top + headR * 0.24
      let petals = ''
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 - Math.PI / 2
        petals += ellipse(fx + Math.cos(ang) * 4.3, fy + Math.sin(ang) * 4.3, 3.7, 3.7, i % 2 ? d : c)
      }
      return `<g class="pp-acc">${petals}${circle(fx, fy, 2.9, C.gold)}</g>`
    }
    case 'headphones': {
      const r = headR * 0.95
      const y = top + headR * 0.95
      return `<g class="pp-acc">${line(`M${cx - r} ${y} C${cx - r} ${top - headR * 0.35} ${cx + r} ${top - headR * 0.35} ${cx + r} ${y}`, '#2b2f45', 3.4)}${ellipse(cx - r, y + 1, 4.8, 6.8, c)}${ellipse(cx + r, y + 1, 4.8, 6.8, d)}</g>`
    }
    default:
      return ''
  }
}

// ---------------------------------------------------------------- stages
function stageEgg({ mood }) {
  const d = 'M50 24 C68 24 78 50 78 66 C78 83 66 92 50 92 C34 92 22 83 22 66 C22 50 32 24 50 24Z'
  const specks = [[38, 48, 2.2], [57, 40, 1.6], [42, 78, 2.6], [64, 60, 1.9], [31, 66, 1.4], [55, 85, 1.7], [68, 76, 1.3], [47, 33, 1.3]]
    .map(([x, y, r]) => circle(x, y, r, C.speck)).join('')
  const face = eyes(43, 57, 61, mood === 'happy' ? 2.8 : 2.4, mood === 'happy' ? 'happy' : 'sleep') + cheeks(37, 63, 66, 2.6)
  return {
    art: `${twoTone(d, C.shell, C.shellShade, 22, 0.88)}${specks}${face}${line('M32 48 C34 38 39 31 45 27')}`,
    a: { cx: 50, top: 24, headR: 22, eyeY: 61, eyeX1: 43, eyeX2: 57, neckY: 72, neckW: 54 },
  }
}

function stageCracked({ mood }) {
  const shellTop = 'M30 36 C33 24 43 18 50 18 C57 18 67 24 70 36 L64 32 L57 39 L50 32 L43 39 L36 32Z'
  const shellBot = 'M22 62 L30 56 L36 63 L43 55 L50 63 L57 55 L64 63 L70 56 L78 62 C78 83 66 92 50 92 C34 92 22 83 22 62Z'
  const head = twoTone('M50 31 C62 31 71 40 71 52 C71 64 62 70 50 70 C38 70 29 64 29 52 C29 40 38 31 50 31Z', C.navy, C.navyShade, 29, 0.9, true)
  const specks = [[36, 76, 2.2], [60, 72, 1.6], [50, 86, 1.8], [67, 81, 1.4]].map(([x, y, r]) => circle(x, y, r, C.speck)).join('')
  return {
    art: `${head}${line('M35 44 C37 38 41 35 45 34')}${ellipse(50, 54, 14, 10.5, C.belly)}${eyes(44, 56, 50, 3.3, mood)}${beak(50, 55, 7, 5, mood)}${cheeks(39, 61, 57, 2.4)}<g class="pp-shell" transform="rotate(-15 34 34) translate(-1 -4)">${twoTone(shellTop, C.shell, C.shellShade, 30, 0.88)}</g>${twoTone(shellBot, C.shell, C.shellShade, 22, 0.88)}${specks}${line('M28 70 C28 78 32 84 38 87')}`,
    a: { cx: 50, top: 16, headR: 20, eyeY: 50, eyeX1: 44, eyeX2: 56, neckY: 66, neckW: 52 },
  }
}

function stageChick({ mood }) {
  const body = 'M50 36 C67 36 78 48 78 64 C78 82 66 91 50 91 C34 91 22 82 22 64 C22 48 33 36 50 36Z'
  const cap = 'M23.5 58 C24 44 35 36 50 36 C65 36 76 44 76.5 58 C70 51 60 49 50 53 C40 49 30 51 23.5 58Z'
  return {
    art: `${wing(-1, 25, 62, 18, 7, C.chickShade)}${wing(1, 75, 62, 18, 7, C.chickShade)}${feet(91, 9, 6)}${twoTone(body, C.chick, C.chickShade, 22, 0.9)}${ellipse(50, 79, 15, 9.5, C.chickBelly)}${twoTone(cap, C.navy, C.navyShade, 23.5, 0.92, true)}${ellipse(50, 61, 17, 12.5, C.belly)}${eyes(43, 57, 59, 3.7, mood)}${beak(50, 64, 7, 5.5, mood)}${cheeks(37, 63, 66, 2.6)}${line('M31 48 C34 42 40 39 45 38')}`,
    a: { cx: 50, top: 36, headR: 24, eyeY: 59, eyeX1: 43, eyeX2: 57, neckY: 72, neckW: 50 },
  }
}

function stageFluffy({ mood }) {
  const body = fluffPath(50, 58, 33, 32, 16, 3.4)
  const cap = 'M20 54 C19 36 33 26 50 26 C67 26 81 36 80 54 C72 45 61 43 50 47 C39 43 28 45 20 54Z'
  const tufts = path('M43 29 L45 17 L50 26 L55 15 L57 29Z', C.navy)
  return {
    art: `${wing(-1, 19, 56, 22, 8, C.fluffShade)}${wing(1, 81, 56, 22, 8, C.fluffShade)}${feet(91, 11, 7)}${twoTone(body, C.fluff, C.fluffShade, 17, 0.9)}${path(fluffPath(50, 76, 16, 10, 10, 2), C.fluffBelly)}${tufts}${twoTone(cap, C.navy, C.navyShade, 20, 0.92, true)}${ellipse(50, 55, 19, 14, C.belly)}${eyes(42, 58, 52, 4.1, mood)}${beak(50, 58, 8, 6, mood)}${cheeks(35, 65, 61, 3)}${line('M27 42 C30 35 37 30 44 28')}`,
    a: { cx: 50, top: 26, headR: 26, eyeY: 52, eyeX1: 42, eyeX2: 58, neckY: 69, neckW: 58 },
  }
}

function stageEmperor({ mood }) {
  const body = 'M50 13 C67 13 75 28 75 44 C77 66 76 90 50 90 C24 90 23 66 25 44 C25 28 33 13 50 13Z'
  const belly = 'M50 40 C62 40 67 54 67 66 C67 82 61 88 50 88 C39 88 33 82 33 66 C33 54 38 40 50 40Z'
  const crown = `<g class="pp-crown">${path('M38 14 L36 3 L43.5 9 L50 1 L56.5 9 L64 3 L62 14Z', C.gold)}${path('M38 11 L62 11 L62 14 L38 14Z', C.goldShade)}${circle(50, 6.5, 1.7, '#ff5d7a')}</g>`
  return {
    art: `${wing(-1, 26, 46, 30, 8, C.navyShade)}${wing(1, 74, 46, 30, 8, C.navyShade)}${feet(91, 10, 7.5)}${twoTone(body, C.navy, C.navyShade, 23, 0.9, true)}${twoTone(belly, C.belly, C.bellyShade, 33, 0.9)}${ellipse(32, 36, 2.8, 5.5, C.patch, 'transform="rotate(-14 32 36)"')}${ellipse(68, 36, 2.8, 5.5, C.patch, 'transform="rotate(14 68 36)"')}${ellipse(50, 43, 10, 3.4, C.patch, 'opacity=".85"')}${eyes(42, 58, 25, 4.1, mood)}${beak(50, 30, 8, 8, mood)}${cheeks(36, 64, 32, 2.6)}${line('M33 28 C34 21 39 16 45 15')}`,
    crown,
    a: { cx: 50, top: 15, headR: 23, eyeY: 25, eyeX1: 42, eyeX2: 58, neckY: 43, neckW: 46 },
  }
}

const BUILDERS = { egg: stageEgg, cracked: stageCracked, chick: stageChick, fluffy: stageFluffy, emperor: stageEmperor }

function hash(s) {
  let h = 2166136261
  for (const ch of String(s ?? '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return Math.abs(h)
}

/**
 * Penguin SVG markup string.
 * stage ∈ STAGES, color = accessory tint, accessory ∈ scarf|beanie|bowtie|glasses|flower|headphones,
 * mood: 'idle' | 'happy' | 'sleep'. id seeds the animation phase so a crowd doesn't blink in sync.
 * CSS hooks: .pp (root svg), .pp-body, .pp-eye, .pp-wing, .pp-egg, .pp-shadow, .pp-acc, .pp-crown.
 */
export function penguinSVG({ stage = 'egg', color = '#ff6b9a', accessory: acc, size = 120, mood = 'idle', id } = {}) {
  const build = BUILDERS[stage] || stageEgg
  const { art, a, crown = '' } = build({ mood })
  const delay = id != null ? -((hash(id) % 4000) / 1000) : 0
  const accArt = stage === 'cracked' && (acc === 'beanie' || acc === 'headphones') ? '' : accessory(acc, color, a)
  const shadowW = stage === 'emperor' || stage === 'fluffy' ? 30 : 26
  const crownArt = acc === 'beanie' || acc === 'headphones' ? `<g transform="translate(0 -8)">${crown}</g>` : crown
  // Accessories live inside the same animated group as the art so they bob, wobble and sway with it.
  const inner = `${art}${accArt}${crownArt}`
  const figure = stage === 'egg' ? `<g class="pp-egg">${inner}</g>` : inner
  return `<svg class="pp pp-${stage}" data-mood="${mood}" viewBox="0 0 100 100" width="${size}" height="${size}" style="--pp-d:${delay}s;overflow:visible" aria-hidden="true">${ellipse(50, 93, shadowW, 4.2, 'rgba(6,12,36,.22)', 'class="pp-shadow"')}<g class="pp-body">${figure}</g></svg>`
}

/** Keyframes for blink / bob / wobble / waddle. Inject once: document.head.append(Object.assign(document.createElement('style'), {textContent: penguinCSS})) */
export const penguinCSS = `
.pp .pp-body{transform-box:view-box;transform-origin:50px 92px;animation:pp-bob 2.6s ease-in-out infinite;animation-delay:var(--pp-d,0s)}
.pp .pp-eye{transform-box:fill-box;transform-origin:center;animation:pp-blink 4.4s infinite;animation-delay:var(--pp-d,0s)}
.pp .pp-wing{animation:pp-flap 2.6s ease-in-out infinite;animation-delay:var(--pp-d,0s)}
.pp .pp-wing-r{animation-name:pp-flap-r}
.pp .pp-egg{transform-box:view-box;transform-origin:50px 92px;animation:pp-wobble 2.4s ease-in-out infinite;animation-delay:var(--pp-d,0s)}
.pp .pp-shadow{transform-box:fill-box;transform-origin:center;animation:pp-shadow 2.6s ease-in-out infinite;animation-delay:var(--pp-d,0s)}
.pp[data-mood="happy"] .pp-body{animation:pp-hop .9s ease-in-out infinite}
.pp[data-mood="happy"] .pp-wing{animation-duration:.45s}
.pp-waddle > .pp,.pp.pp-waddle{animation:pp-waddle .7s ease-in-out infinite;transform-origin:50% 92%}
@keyframes pp-bob{0%,100%{transform:scale(1,1)}50%{transform:scale(1.035,.965)}}
@keyframes pp-shadow{0%,100%{transform:scaleX(1)}50%{transform:scaleX(1.05)}}
@keyframes pp-blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.08)}}
@keyframes pp-flap{0%,100%{transform:rotate(0)}50%{transform:rotate(9deg)}}
@keyframes pp-flap-r{0%,100%{transform:rotate(0)}50%{transform:rotate(-9deg)}}
@keyframes pp-wobble{0%,60%,100%{transform:rotate(0)}68%{transform:rotate(-7deg)}76%{transform:rotate(6deg)}84%{transform:rotate(-3deg)}92%{transform:rotate(1.5deg)}}
@keyframes pp-hop{0%,100%{transform:translateY(0) scale(1.06,.94)}15%{transform:translateY(0) scale(.94,1.08)}45%{transform:translateY(-9px) scale(.98,1.03)}75%{transform:translateY(0) scale(1.08,.92)}}
@keyframes pp-waddle{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}
@media (prefers-reduced-motion: reduce){.pp *,.pp-waddle > .pp,.pp.pp-waddle{animation:none!important}}
`
