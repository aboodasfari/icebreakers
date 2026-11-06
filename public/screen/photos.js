// Polaroid pop-ups, the photo wall (quests) and the memory mosaic (finale).
const $ = (s) => document.querySelector(s)
const rand = (a, b) => a + Math.random() * (b - a)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const MAX_POPS = 3
const HOLD = 2500
// x/y are element origins; cards scale about their centre (300x360), so the visual top-left is +75/+90
const WALL = { x: -39, y: 38, cols: 2, rows: 4, cw: 168, ch: 150 }   // left-side collage
const THUMB = 0.5                                                      // wall scale vs pop-up card

const pops = $('#pops'), wall = $('#wall'), mosaic = $('#mosaic')
const seen = new Set()       // photo urls already handled
const photos = []            // { url, caption, names } in arrival order
let queue = [], live = 0, wallN = 0, gen = 0, liveX = []

function card(p) {
  const el = document.createElement('div')
  el.className = 'polaroid'
  el.innerHTML = `<div class="ph"><img alt=""></div><div class="cap"></div><div class="who"></div>`
  el.querySelector('img').src = p.url
  el.querySelector('.cap').textContent = p.caption || ''
  el.querySelector('.who').textContent = p.names || ''
  return el
}

function preload(url) {
  return new Promise((res) => {
    const im = new Image()
    im.onload = () => res(im.naturalWidth > 0)
    im.onerror = () => res(false)
    im.src = url
  })
}

function wallSlot(i) {
  const k = i % (WALL.cols * WALL.rows), layer = Math.floor(i / (WALL.cols * WALL.rows))
  const c = k % WALL.cols, r = Math.floor(k / WALL.cols)
  return {
    x: WALL.x + c * WALL.cw + (r % 2 ? 14 : 0) + rand(-8, 8) + layer * 6,
    y: WALL.y + r * WALL.ch + rand(-8, 8) + layer * 4,
    rot: rand(-9, 9),
  }
}

function toWall(el, p) {
  const s = wallSlot(wallN++)
  el.classList.add('on-wall')
  el.style.left = s.x + 'px'; el.style.top = s.y + 'px'
  el.style.transform = `rotate(${s.rot}deg) scale(${THUMB})`
  el.style.zIndex = String(wallN)
  wall.appendChild(el)
  const kids = wall.children
  if (kids.length > 24) kids[0].remove()
  return s
}

// p: { url, caption, names, x, y } — x/y = stage coords of the pair (optional)
export function addPhoto(p, animate) {
  if (!p.url || seen.has(p.url)) return
  seen.add(p.url)
  const g = gen
  preload(p.url).then((ok) => {
    if (!ok || g !== gen) return
    photos.push(p)
    if (!animate || reduced) { toWall(card(p), p); return }
    queue.push(p); pump()
  })
}

function pump() {
  while (live < MAX_POPS && queue.length) {
    // if a backlog builds up, file older photos straight onto the wall
    while (queue.length > 4) toWall(card(queue.shift()))
    showPop(queue.shift())
  }
}

function showPop(p) {
  live++
  const g = gen
  const el = card(p)
  const rot = rand(-7, 7)
  let x = Math.max(440, Math.min(1220, (p.x ?? rand(700, 1300)) - 150))
  const y = Math.max(140, Math.min(480, (p.y ?? 700) - 470))
  // keep simultaneous pop-ups side by side instead of stacked
  for (let tries = 0; tries < 6 && liveX.some(o => Math.abs(o - x) < 330); tries++) x = x + 340 > 1220 ? 440 + tries * 60 : x + 340
  liveX.push(x)
  el.style.left = x + 'px'; el.style.top = y + 'px'
  el.style.zIndex = String(100 + live)
  pops.appendChild(el)
  const pop = el.animate([
    { transform: `translateY(160px) rotate(${rot - 25}deg) scale(.15)`, opacity: 0 },
    { transform: `translateY(-14px) rotate(${rot + 3}deg) scale(1.08)`, opacity: 1, offset: 0.6 },
    { transform: `rotate(${rot}deg) scale(1)`, opacity: 1 },
  ], { duration: 650, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'forwards' })
  pop.finished.then(() => new Promise(r => setTimeout(r, HOLD))).then(() => {
    if (g !== gen) return
    const s = wallSlot(wallN)
    const fly = el.animate([
      { left: x + 'px', top: y + 'px', transform: `rotate(${rot}deg) scale(1)` },
      { left: s.x + 'px', top: s.y + 'px', transform: `rotate(${s.rot}deg) scale(${THUMB})` },
    ], { duration: 800, easing: 'cubic-bezier(.6,-0.2,.3,1.1)', fill: 'forwards' })
    return fly.finished.then(() => {
      if (g !== gen) return
      wallN++
      el.getAnimations().forEach(a => a.cancel())
      el.classList.add('on-wall')
      el.style.left = s.x + 'px'; el.style.top = s.y + 'px'
      el.style.transform = `rotate(${s.rot}deg) scale(${THUMB})`
      el.style.zIndex = String(wallN)
      wall.appendChild(el)
      if (wall.children.length > 24) wall.children[0].remove()
    })
  }).catch(() => {}).finally(() => { if (g === gen) { live--; liveX = liveX.filter(o => o !== x); pump() } })
}

export function photoCount() { return photos.length }

export function clearPhotos() {
  gen++
  seen.clear(); photos.length = 0; queue = []; live = 0; wallN = 0; liveX = []
  pops.replaceChildren(); wall.replaceChildren(); mosaic.replaceChildren()
  mosaic.className = ''
}

// Finale: tile every photo into a grid (staggered pop), returns ms until the grid is fully shown.
export function showMosaic() {
  mosaic.replaceChildren()
  pops.replaceChildren(); queue = []
  const list = photos.slice(-48)
  if (!list.length) return 0
  const n = list.length
  const aw = 1760, ah = 760
  let cols = 1
  while (cols < n && Math.ceil(n / cols) * (aw / cols) * 1.18 > ah) cols++
  const rows = Math.ceil(n / cols)
  const cw = aw / cols, ch = ah / rows
  const sc = Math.min(1.1, (cw * 0.92) / 300, (ch * 0.92) / 360)
  const step = Math.min(160, 1400 / n)
  list.forEach((p, i) => {
    const el = card(p)
    const c = i % cols, r = Math.floor(i / cols)
    const inRow = r === rows - 1 ? n - r * cols : cols
    const ox = (aw - inRow * cw) / 2
    const cx = 80 + ox + c * cw + cw / 2, cy = 250 + r * ch + ch / 2
    const rot = rand(-6, 6)
    el.style.left = (cx - 150) + 'px'; el.style.top = (cy - 180) + 'px'
    el.style.transform = `rotate(${rot}deg) scale(${sc})`
    el.animate([
      { transform: `rotate(${rot - 30}deg) scale(0)`, opacity: 0 },
      { transform: `rotate(${rot}deg) scale(${sc * 1.12})`, opacity: 1, offset: 0.65 },
      { transform: `rotate(${rot}deg) scale(${sc})`, opacity: 1 },
    ], { duration: 600, delay: i * step, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'backwards' })
    mosaic.appendChild(el)
  })
  mosaic.className = 'front'
  wall.classList.add('gone')
  return n * step + 600
}

// After the reveal, the mosaic settles behind the huddle as a memory wall.
export function settleMosaic() {
  if (mosaic.children.length) mosaic.className = 'back'
}

export function resetWallVisibility() { wall.classList.remove('gone') }
