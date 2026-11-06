import { penguinSVG, STAGE_LABEL, penguinCSS } from '/shared/penguin.js'
import { W, H, drawBackground, randomWalkPoint, clampWalk, FLOE } from './bg.js'
import * as S from './audio.js'
import { createMock } from './mock.js'
import * as PH from './photos.js'

const $ = (s) => document.querySelector(s)
const stage = $('#stage'), colony = $('#colony'), linksSvg = $('#links')
const bgCv = $('#bg'), fxCv = $('#fx')
const bg = bgCv.getContext('2d'), fx = fxCv.getContext('2d')
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const params = new URLSearchParams(location.search)
const MOCK = params.get('mock')
const rand = (a, b) => a + Math.random() * (b - a)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const STAGE_SCALE = { egg: 0.62, cracked: 0.7, chick: 0.82, fluffy: 0.94, emperor: 1.1 }

if (penguinCSS) { const st = document.createElement('style'); st.textContent = penguinCSS; document.head.appendChild(st) }

// ---------------------------------------------------------------- scaling
let pxK = 1
function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H)
  stage.style.transform = `translate(${-W * s / 2}px, ${-H * s / 2}px) scale(${s})`
  pxK = clamp(s * (devicePixelRatio || 1), 0.75, 2)
  for (const c of [bgCv, fxCv]) { c.width = Math.round(W * pxK); c.height = Math.round(H * pxK) }
}
addEventListener('resize', fit)
fit()

// ---------------------------------------------------------------- state
let world = null
let phase = null
let skew = 0
const sprites = new Map()
const linkEls = new Map()
const groupsSeen = new Map()   // id -> group (with meeting point), kept after the group finishes
const activeGroups = new Map()
const feedSeen = new Set()
let firstWorld = true
let finaleAt = 0
let top5 = []
let shake = 0

const svgNS = 'http://www.w3.org/2000/svg'
const glowG = document.createElementNS(svgNS, 'g'), coreG = document.createElementNS(svgNS, 'g')
glowG.setAttribute('class', 'glow')
linksSvg.append(glowG, coreG)

// ---------------------------------------------------------------- penguin sprites
function baseSize(n) { return n > 85 ? 62 : n > 60 ? 70 : n > 36 ? 80 : 92 }

function makeSprite(p, drop) {
  const el = document.createElement('div')
  el.className = 'pg'
  el.innerHTML = `<div class="pg-shadow"></div><div class="pg-halo"></div><div class="pg-body"><div class="pg-art"></div></div><div class="pg-emoji"></div><div class="pg-crown">👑</div><div class="pg-name"></div>`
  const s = {
    id: p.id, el, body: el.querySelector('.pg-body'), art: el.querySelector('.pg-art'), shadow: el.querySelector('.pg-shadow'),
    nameEl: el.querySelector('.pg-name'), emojiEl: el.querySelector('.pg-emoji'),
    x: 0, y: 0, tx: 0, ty: 0, face: 1, h: 0, vh: 0, sq: 0, ph: Math.random() * 6, seed: Math.random() * 6,
    nextWander: 0, speed: 0, stage: null, acc: null, color: null, group: null, landed: !drop, named: false, recent: 0,
  }
  const pt = phase === 'lobby' ? randomWalkPoint(Math.random, 1330) : randomWalkPoint()
  s.x = s.tx = pt.x; s.y = s.ty = pt.y
  if (drop) { s.h = rand(650, 900); s.vh = 0; s.recent = performance.now() + 6000 }
  s.nextWander = performance.now() + rand(500, 4000)
  colony.appendChild(el)
  sprites.set(p.id, s)
  return s
}

function renderArt(s, p, pop) {
  s.art.innerHTML = penguinSVG({ stage: p.stage, color: p.color, accessory: p.accessory, size: 100, mood: 'idle', id: p.id })
  s.el.style.setProperty('--s', STAGE_SCALE[p.stage] ?? 0.8)
  s.el.style.setProperty('--pc', p.color)
  s.stage = p.stage; s.acc = p.accessory; s.color = p.color
  if (pop && !reduced) { s.art.classList.remove('pop'); void s.art.offsetWidth; s.art.classList.add('pop') }
}

// ---------------------------------------------------------------- links
function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a }
const PASTEL = ['#5cf2b0', '#a77bff', '#4fc3ff', '#ff8fc7', '#ffd36b', '#7cf0ff']
function addLink(l, animate) {
  const key = pairKey(l.a, l.b)
  if (linkEls.has(key)) return null
  let color = null
  for (const g of groupsSeen.values()) if (g.memberIds.includes(l.a) && g.memberIds.includes(l.b)) color = g.color
  if (!color) color = PASTEL[linkEls.size % PASTEL.length]
  const glow = document.createElementNS(svgNS, 'line'), core = document.createElementNS(svgNS, 'line')
  glow.setAttribute('stroke', color); glow.setAttribute('class', 'lk-glow')
  core.setAttribute('stroke', color); core.setAttribute('class', 'lk-core')
  for (const ln of [glow, core]) {
    ln.setAttribute('pathLength', '1'); ln.setAttribute('stroke-linecap', 'round')
    ln.style.strokeDasharray = '1'
    ln.style.strokeDashoffset = animate && !reduced ? '1' : '0'
  }
  glowG.appendChild(glow); coreG.appendChild(core)
  const rec = { a: l.a, b: l.b, glow, core, color }
  linkEls.set(key, rec)
  if (animate && !reduced) requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const ln of [glow, core]) { ln.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(.22,1,.36,1)'; ln.style.strokeDashoffset = '0' }
  }))
  return rec
}
function clearLinks() { glowG.replaceChildren(); coreG.replaceChildren(); linkEls.clear() }

// ---------------------------------------------------------------- particles
const parts = []
const flakes = Array.from({ length: reduced ? 60 : 170 }, () => ({ x: Math.random() * W, y: Math.random() * H, z: rand(0.25, 1), p: Math.random() * 6.3 }))
function sparkle(x, y, color = '#fff', n = 22, power = 1) {
  if (reduced) n = Math.ceil(n / 3)
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = rand(120, 360) * power
    parts.push({ k: 'star', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120 * power, g: 420, life: 0, max: rand(0.6, 1.1), r: rand(5, 10), col: i % 3 ? color : '#ffffff', rot: Math.random() * 6 })
  }
}
function dust(x, y) {
  for (let i = 0; i < 10; i++) {
    const a = Math.PI + (i / 9) * Math.PI
    parts.push({ k: 'dust', x: x + rand(-10, 10), y, vx: Math.cos(a) * rand(60, 140), vy: Math.sin(a) * rand(10, 50), g: 60, life: 0, max: rand(0.4, 0.7), r: rand(5, 11), col: '#ffffff' })
  }
}
const CONF = ['#5cf2b0', '#a77bff', '#ff9a3c', '#ffd34d', '#ff6fae', '#4fc3ff', '#ffffff']
function confetti(x, y, n = 120, spread = 1) {
  if (reduced) n = Math.ceil(n / 4)
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + rand(-0.9, 0.9) * spread, sp = rand(500, 1100)
    parts.push({ k: 'conf', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 900, drag: 1.6, life: 0, max: rand(2.2, 3.6), r: rand(8, 14), col: CONF[i % CONF.length], rot: Math.random() * 6, vr: rand(-10, 10) })
  }
}
function drawStar(ctx, x, y, r, rot) {
  ctx.beginPath()
  for (let i = 0; i < 8; i++) { const a = rot + (i * Math.PI) / 4, rr = i % 2 ? r * 0.38 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) }
  ctx.closePath(); ctx.fill()
}

// ---------------------------------------------------------------- world handling
function onWorld(w) {
  skew = w.now - Date.now()
  const prevPhase = phase
  if (w.phase !== phase) setPhase(w.phase, prevPhase)
  world = w
  const n = w.players.length
  stage.style.setProperty('--w', baseSize(n) + 'px')
  colony.style.setProperty('--w', baseSize(n) + 'px')

  // players
  const seen = new Set()
  for (const p of w.players) {
    seen.add(p.id)
    let s = sprites.get(p.id)
    if (!s) {
      s = makeSprite(p, !firstWorld || phase === 'lobby')
      renderArt(s, p, false)
    } else if (s.stage !== p.stage || s.acc !== p.accessory || s.color !== p.color) {
      const grew = s.stage !== p.stage && !firstWorld
      renderArt(s, p, grew)
      if (grew && p.xp > 0) {
        s.recent = performance.now() + 5000
        setTimeout(() => sparkle(s.x, s.y - 50, p.stage === 'emperor' ? '#ffd34d' : '#a77bff', p.stage === 'emperor' ? 40 : 24, 1.1), 120)
        S.levelUp(p.stage === 'emperor')
        if (p.stage === 'emperor') shake = 8
      }
    }
    if (s.nameEl.textContent !== p.name) s.nameEl.textContent = p.name
    s.p = p
    s.el.style.opacity = p.online ? '1' : '0.45'
  }
  for (const [id, s] of sprites) if (!seen.has(id)) { s.el.remove(); sprites.delete(id) }

  // groups
  const nowIds = new Set(w.groups.map(g => g.id))
  for (const g of w.groups) {
    if (!activeGroups.has(g.id)) {
      const mem = g.memberIds.map(id => sprites.get(id)).filter(Boolean)
      // meet at a point between the first member and the group centre, so penguins visibly walk to each other
      let mx = 0, my = 0
      mem.forEach(m => { mx += m.x; my += m.y })
      const a0 = mem[0] || { x: FLOE.cx, y: FLOE.cy }
      const pt = clampWalk({ x: a0.x * 0.75 + (mx / (mem.length || 1)) * 0.25, y: a0.y * 0.75 + (my / (mem.length || 1)) * 0.25 })
      keepOut(pt)
      const rec = { ...g, mx: pt.x, my: pt.y }
      activeGroups.set(g.id, rec); groupsSeen.set(g.id, rec)
      mem.forEach((m, i) => {
        m.group = rec; m.gi = i; m.gn = mem.length
        m.el.style.setProperty('--gc', g.color)
        m.emojiEl.textContent = g.emoji
        m.el.classList.toggle('lead', i === 0)
        m.el.classList.add('grouped')
      })
    }
  }
  for (const [id, g] of activeGroups) if (!nowIds.has(id)) {
    activeGroups.delete(id)
    for (const mid of g.memberIds) {
      const m = sprites.get(mid)
      if (m && m.group && m.group.id === id) { m.group = null; m.el.classList.remove('grouped'); m.nextWander = performance.now() + rand(600, 1600); m.roam = true }
    }
  }
  if (groupsSeen.size > 400) { const k = [...groupsSeen.keys()].slice(0, 100); k.forEach(x => { if (!activeGroups.has(x)) groupsSeen.delete(x) }) }

  // links
  if (!w.links.length && linkEls.size) clearLinks()
  let newLinks = 0
  for (const l of w.links) {
    const rec = addLink(l, !firstWorld)
    if (rec && !firstWorld) {
      newLinks++
      const a = sprites.get(l.a), b = sprites.get(l.b)
      if (a && b) setTimeout(() => sparkle((a.x + b.x) / 2, (a.y + b.y) / 2 - 40, rec.color, 18), 250)
    }
  }
  if (newLinks) { S.linkChime(); bumpEl($('#connCount')) }
  $('#connCount').textContent = w.links.length

  updatePhotos(w)
  updateFeed(w.feed)
  updateBoard(w.players)
  updateLobby(w)
  updateQR(w.joinUrl)
  updateNames()
  if (phase === 'finale') layoutFinale()
  firstWorld = false
}

function bumpEl(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump') }

let lastCount = -1
function updateLobby(w) {
  const n = w.players.length
  if (n !== lastCount) {
    $('#lobbyCount').textContent = n
    $('#lobbyLbl').textContent = n === 1 ? 'penguin on the ice' : 'penguins on the ice'
    if (lastCount >= 0) bumpEl($('#lobbyCount'))
    lastCount = n
  }
}

let qrUrl = null
function updateQR(url) {
  if (!url || url === qrUrl) return
  qrUrl = url
  try {
    const q = qrcode(0, 'M'); q.addData(url); q.make()
    const svg = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })
    $('#qrBig').innerHTML = svg; $('#qrSmall').innerHTML = svg
  } catch (e) { console.warn('qr', e) }
  $('#urlBig').textContent = url.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

// "Sam & Priya completed “Tea or coffee?”" -> { names, quest }
function parseComplete(text) {
  const m = /^(.*?) (?:completed|broke the ice|answered)\b[^“"]*[“"](.+?)[”"]/.exec(text || '')
  return m ? { names: m[1], quest: m[2] } : { names: '', quest: '' }
}

function updatePhotos(w) {
  if (!w.links.length && PH.photoCount() && phase !== 'finale') PH.clearPhotos()
  const byPhoto = new Map()
  for (const l of w.links) if (l.photo) {
    const r = byPhoto.get(l.photo) || { ids: new Set(), quest: l.quest }
    r.ids.add(l.a); r.ids.add(l.b); byPhoto.set(l.photo, r)
  }
  const names = (ids) => ids.map(id => w.players.find(p => p.id === id)?.name).filter(Boolean)
  const add = (url, ids, quest, nm) => {
    const ss = ids.map(id => sprites.get(id)).filter(Boolean)
    const x = ss.length ? ss.reduce((a, s) => a + s.x, 0) / ss.length : undefined
    const y = ss.length ? Math.min(...ss.map(s => s.y)) : undefined
    PH.addPhoto({ url, caption: quest, names: nm || names(ids).join(' & '), x, y }, !firstWorld && phase === 'quests')
  }
  for (const it of w.feed) if (it.kind === 'complete' && it.photo) {
    const pc = parseComplete(it.text), r = byPhoto.get(it.photo)
    let ids = r ? [...r.ids] : []
    if (!ids.length && pc.names) {
      const want = pc.names.split(/ & |, /)
      ids = w.players.filter(p => want.includes(p.name)).map(p => p.id)
    }
    add(it.photo, ids, pc.quest || r?.quest || '', pc.names)
  }
  for (const [url, r] of byPhoto) add(url, [...r.ids], r.quest)
}

function updateFeed(items) {
  const box = $('#feed')
  let batch = 0
  for (const it of items) {
    if (feedSeen.has(it.id)) continue
    feedSeen.add(it.id)
    if (it.kind === 'join' && phase !== 'quests') continue
    const d = document.createElement('div')
    d.className = 'feed-item'; d.dataset.kind = it.kind
    const pc = it.kind === 'complete' ? parseComplete(it.text) : null
    const txt = document.createElement('span')
    txt.textContent = pc && pc.names ? `🧊 ${pc.names} broke the ice` : it.text
    if (it.photo) {
      const im = document.createElement('img')
      im.className = 'thumb'; im.alt = ''; im.src = it.photo
      im.onerror = () => im.remove()
      d.appendChild(im)
    }
    d.appendChild(txt)
    d.style.animationDelay = (batch++ * 0.14) + 's'
    box.appendChild(d)
  }
  const kids = [...box.children]
  if (kids.length > 3) kids.slice(0, kids.length - 3).forEach(k => k.remove())
  ;[...box.children].forEach((k, i, a) => { k.style.opacity = String(1 - (a.length - 1 - i) * 0.17) })
}

function ranked(players) {
  return [...players].sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name))
}
function updateBoard(players) {
  const list = ranked(players).filter(p => p.xp > 0).slice(0, 5)
  top5 = list.map(p => p.id)
  const ol = $('#board')
  const before = new Map([...ol.children].map(li => [li.dataset.id, li.getBoundingClientRect().top]))
  const keep = new Map([...ol.children].map(li => [li.dataset.id, li]))
  const frag = []
  list.forEach((p, i) => {
    let li = keep.get(p.id)
    if (!li) {
      li = document.createElement('li'); li.dataset.id = p.id
      li.innerHTML = `<span class="rank"></span><span class="av"></span><span class="who"><div class="nm"></div><div class="st"></div></span><span class="xp"></span>`
    }
    li.querySelector('.rank').textContent = i + 1
    if (li.dataset.stage !== p.stage) { li.querySelector('.av').innerHTML = penguinSVG({ stage: p.stage, color: p.color, accessory: p.accessory, size: 56, id: p.id + '-b' }); li.dataset.stage = p.stage }
    li.querySelector('.nm').textContent = p.name
    li.querySelector('.st').textContent = STAGE_LABEL[p.stage] || p.stage
    const xpEl = li.querySelector('.xp')
    if (xpEl.textContent && xpEl.textContent !== p.xp + ' xp') { li.classList.add('flash'); setTimeout(() => li.classList.remove('flash'), 700) }
    xpEl.textContent = p.xp + ' xp'
    frag.push(li)
  })
  ol.replaceChildren(...frag)
  for (const li of frag) {
    const old = before.get(li.dataset.id)
    const now = li.getBoundingClientRect().top
    const sc = stage.getBoundingClientRect().width / W
    if (old === undefined) {
      li.animate([{ opacity: 0, transform: 'translateX(60px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.34,1.56,.64,1)' })
    } else if (Math.abs(old - now) > 1) {
      li.animate([{ transform: `translateY(${(old - now) / sc}px)` }, { transform: 'none' }], { duration: 550, easing: 'cubic-bezier(.34,1.3,.64,1)' })
    }
  }
}

function updateNames() {
  const n = sprites.size
  const many = n > 36
  const now = performance.now()
  for (const s of sprites.values()) {
    const top = top5.includes(s.id)
    const show = phase === 'finale' ? false : !many || !!s.group || top || s.recent > now
    s.el.classList.toggle('named', show)
    s.el.classList.toggle('top', top && phase === 'quests')
    s.el.classList.toggle('small-names', many)
  }
}

// ---------------------------------------------------------------- phases
function banner(text) {
  const b = $('#banner'); b.textContent = text
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show')
}

function setPhase(p, prev) {
  phase = p
  stage.dataset.phase = p
  renderKeys()
  if (p === 'lobby') {
    clearLinks(); activeGroups.clear(); groupsSeen.clear()
    $('#podium').replaceChildren(); $('#spots').replaceChildren(); $('#feed').replaceChildren(); $('#board').replaceChildren()
    feedSeen.clear(); PH.clearPhotos(); PH.resetWallVisibility(); crownToken++
    for (const s of sprites.values()) { s.el.classList.remove('crowned', 'grouped'); s.group = null; const pt = randomWalkPoint(Math.random, 1330); s.tx = pt.x; s.ty = pt.y }
    if (prev) banner('Fresh ice!')
  }
  if (p === 'quests') {
    $('#podium').replaceChildren(); $('#spots').replaceChildren(); PH.resetWallVisibility(); crownToken++
    for (const s of sprites.values()) s.el.classList.remove('crowned')
    if (prev === 'lobby') { banner('Break the ice!'); S.whoosh(); confetti(960, 1080, 80, 0.6) }
  }
  if (p === 'finale') {
    finaleAt = performance.now()
    if (prev) { banner("Time's up!"); S.whoosh() }
    const tok = ++crownToken
    const ok = () => phase === 'finale' && tok === crownToken
    // memory wall first (if there are photos), then it settles behind the huddle and the podium rises
    setTimeout(() => {
      if (!ok()) return
      const ms = PH.showMosaic()
      if (ms) S.whoosh()
      setTimeout(() => { if (!ok()) return; PH.settleMosaic(); crownTop3() }, ms ? ms + 1600 : 0)
    }, prev ? 2300 : 400)
  }
}

let crownToken = 0
const PODIUM = [{ x: 960, h: 190, col: '#ffd34d', place: '1st' }, { x: 730, h: 150, col: '#dfe8f5', place: '2nd' }, { x: 1190, h: 124, col: '#ffb27a', place: '3rd' }]
let podiumIds = []
function layoutFinale() {
  if (!world) return
  const list = ranked(world.players)
  podiumIds = list.slice(0, 3).map(p => p.id)
  const rest = list.slice(3)
  const n = rest.length
  const sp = baseSize(n) * 0.5
  rest.forEach((p, i) => {
    const s = sprites.get(p.id); if (!s) return
    const r = sp * Math.sqrt(i + 0.6), a = i * 2.39996
    s.tx = 960 + Math.cos(a) * r * 1.25; s.ty = 610 + Math.sin(a) * r * 0.6
  })
  podiumIds.forEach((id, i) => { const s = sprites.get(id); if (s) { s.tx = PODIUM[i].x; s.ty = 1080 - PODIUM[i].h + 4 } })
  const total = world.players.length
  const np = PH.photoCount()
  $('#headline').innerHTML = `<em>${total}</em> penguin${total === 1 ? '' : 's'} · <i>${world.links.length}</i> connection${world.links.length === 1 ? '' : 's'}` + (np ? ` · <b>${np}</b> photo${np === 1 ? "" : "s"}` : '')
}
function crownTop3() {
  if (!world) return
  layoutFinale()
  const pod = $('#podium'), spots = $('#spots')
  pod.replaceChildren(); spots.replaceChildren()
  const players = new Map(world.players.map(p => [p.id, p]))
  podiumIds.forEach((id, i) => {
    const P = PODIUM[i], p = players.get(id)
    const spot = document.createElement('div'); spot.className = 'spot'; spot.style.left = P.x + 'px'; spot.style.top = (1080 - P.h - 1000 + 40) + 'px'
    spots.appendChild(spot)
    const d = document.createElement('div'); d.className = 'pod'
    d.style.left = P.x + 'px'; d.style.top = (1080 - P.h) + 'px'; d.style.height = P.h + 'px'; d.style.background = P.col
    d.innerHTML = `<div class="place">${P.place}</div><div class="pname"></div><div class="pxp">${p ? p.xp : 0} xp</div>`
    d.querySelector('.pname').textContent = p ? p.name : ''
    pod.appendChild(d)
    setTimeout(() => {
      spot.classList.add('on'); d.classList.add('on')
      const s = sprites.get(id); if (s) s.el.classList.add('crowned')
      sparkle(P.x, 1080 - P.h - 80, '#ffd34d', 36, 1.2)
    }, 300 + (2 - i) * 450)
  })
  setTimeout(() => {
    S.fanfare(); shake = 10
    confetti(160, 1080, 140); confetti(1760, 1080, 140); confetti(960, 1080, 100, 0.5)
  }, 300 + 3 * 450)
}

// ---------------------------------------------------------------- simulation + render loop
let last = performance.now()
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now
  const t = now / 1000
  step(dt, now, t)
  drawBg(t)
  drawFx(dt, t)
  drawLinks()
  updateTimer()
  requestAnimationFrame(frame)
}

function step(dt, now, t) {
  const arr = [...sprites.values()]
  const n = arr.length
  const bs = baseSize(n)
  const fin = phase === 'finale'
  for (const s of arr) {
    // choose target
    if (fin) { /* targets set by layoutFinale */ }
    else if (s.group) {
      const a = (s.gi / s.gn) * Math.PI * 2 + 0.3
      const r = bs * (s.gn > 2 ? 0.42 : 0.34)
      s.tx = s.group.mx + Math.cos(a) * r * 1.3; s.ty = s.group.my + Math.sin(a) * r * 0.55
    } else if (now > s.nextWander && s.landed) {
      // stroll toward the least crowded of a few candidate spots, so the colony spreads over the floe
      let best = null, bestN = Infinity
      for (let k = 0; k < 4; k++) {
        const a = Math.random() * Math.PI * 2, r = rand(80, 320)
        // after a quest, head somewhere new on the floe; otherwise a short local stroll
        const pt = keepOut(s.roam ? randomWalkPoint() : clampWalk({ x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r * 0.55 }))
        let c = 0
        for (const o of arr) if (o !== s && Math.abs(o.x - pt.x) < 110 && Math.abs(o.y - pt.y) < 60) c++
        if (c < bestN) { bestN = c; best = pt }
      }
      s.tx = best.x; s.ty = best.y; s.roam = false
      s.nextWander = now + rand(2500, 7000)
    }
    const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy)
    const maxSp = fin ? 260 : s.group ? 140 : (s.stage === 'egg' ? 30 : 55)
    const want = d > 3 ? Math.min(maxSp, d * (fin ? 1.6 : 2.5)) : 0
    s.speed += (want - s.speed) * Math.min(1, dt * 5)
    if (d > 0.5 && s.landed) {
      s.x += (dx / d) * s.speed * dt; s.y += (dy / d) * s.speed * dt
      if (Math.abs(dx) > 6) s.face = dx > 0 ? 1 : -1
    }
  }
  // group meeting spots drift away from crowds so huddles don't pile up
  if (!fin) for (const g of activeGroups.values()) {
    const LRg = bs * 2.4
    for (const o of arr) {
      if (o.group === g) continue
      const dx = g.mx - o.x, dy = (g.my - o.y) * 1.6, d2 = dx * dx + dy * dy
      if (d2 < LRg * LRg && d2 > 0.01) { const d = Math.sqrt(d2), f = ((LRg - d) / LRg) * 22 * dt; g.mx += (dx / d) * f; g.my += (dy / d) * f * 0.6 }
    }
    const q = keepOut(clampWalk({ x: g.mx, y: g.my })); g.mx = q.x; g.my = q.y
  }
  // gentle separation
  if (!fin || now - finaleAt > 0) {
    const minD = bs * (fin ? 0.5 : 0.62), LR = bs * 2.2
    for (let i = 0; i < n; i++) {
      const a = arr[i]
      for (let j = i + 1; j < n; j++) {
        const b = arr[j]
        const dx = b.x - a.x, dy = (b.y - a.y) * 1.6
        const d2 = dx * dx + dy * dy
        if (!fin && d2 < LR * LR && d2 > 0.01 && (!a.group || !b.group)) {
          // weak long-range spread so the colony fills the floe instead of collapsing toward partners
          const d = Math.sqrt(d2), f = ((LR - d) / LR) * 34 * dt
          if (!a.group) { a.x -= (dx / d) * f; a.y -= (dy / d) * f * 0.6 }
          if (!b.group) { b.x += (dx / d) * f; b.y += (dy / d) * f * 0.6 }
        }
        if (d2 < minD * minD && d2 > 0.01) {
          const d = Math.sqrt(d2), push = (minD - d) * (fin ? 2 : 3) * dt
          const ux = dx / d, uy = dy / d
          const wa = a.group && b.group === a.group ? 0.2 : 1
          a.x -= ux * push * wa; a.y -= uy * push * 0.6 * wa; b.x += ux * push * wa; b.y += uy * push * 0.6 * wa
        }
      }
    }
  }
  for (const s of arr) {
    if (!fin) keepOut(clampWalk(s))
    // drop-in physics
    if (!s.landed || s.h > 0 || s.vh !== 0) {
      s.vh += 2600 * dt; s.h -= s.vh * dt
      if (s.h <= 0) {
        s.h = 0
        if (s.vh > 260) {
          if (!s.landed) { dust(s.x, s.y); S.joinPop() }
          s.sq = Math.min(0.35, s.vh / 2600); s.vh = -s.vh * 0.36; s.landed = true
        } else { s.vh = 0; s.landed = true }
      }
    }
    s.sq *= Math.pow(0.002, dt)
    const moving = s.speed > 8
    let rot = 0, bob = 0
    if (moving && !reduced) {
      s.ph += dt * (s.stage === 'egg' ? 9 : 11)
      if (s.stage === 'egg' || s.stage === 'cracked') { bob = Math.abs(Math.sin(s.ph)) * 10; rot = Math.sin(s.ph) * 4 }
      else { rot = Math.sin(s.ph) * 8; bob = Math.abs(Math.sin(s.ph)) * 4 }
    } else if (!reduced) {
      rot = Math.sin(t * 1.3 + s.seed) * (s.stage === 'egg' ? 3 : 1.5)
      if (s.group) bob = Math.abs(Math.sin(t * 6 + s.seed)) * 6 // excited bounce while grouped
    }
    const sx = (1 + s.sq) * s.face, sy = 1 - s.sq
    s.el.style.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0)`
    s.el.style.zIndex = String(Math.round(s.y))
    s.body.style.transform = `translateY(${(-s.h - bob).toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`
    const sh = clamp(1 - s.h / 700, 0.2, 1)
    s.shadow.style.transform = `scale(${sh.toFixed(2)})`
  }
}

// keep penguins out from under the HUD (QR card in lobby; feed + leaderboard during quests)
function keepOut(p) {
  if (phase === 'lobby') p.x = Math.min(p.x, 1330)
  else if (phase === 'quests') {
    p.x = Math.max(430, Math.min(p.x, 1500))
    if (p.x < 700 && p.y > 760) p.y = 760
  }
  return p
}

function drawLinks() {
  for (const r of linkEls.values()) {
    const a = sprites.get(r.a), b = sprites.get(r.b)
    if (!a || !b) { r.glow.style.display = r.core.style.display = 'none'; continue }
    const ay = a.y - 24, by = b.y - 24
    for (const ln of [r.glow, r.core]) {
      ln.setAttribute('x1', a.x.toFixed(1)); ln.setAttribute('y1', ay.toFixed(1))
      ln.setAttribute('x2', b.x.toFixed(1)); ln.setAttribute('y2', by.toFixed(1))
    }
  }
}

let bgFrame = 0
function drawBg(t) {
  // background at ~30fps is plenty
  if ((bgFrame++ & 1) && !firstFrames()) return
  bg.setTransform(pxK, 0, 0, pxK, 0, 0)
  drawBackground(bg, reduced ? t * 0.3 : t, phase === 'finale' ? 1.5 : 1)
}
let ff = 0
const firstFrames = () => ff++ < 3

function drawFx(dt, t) {
  const ox = shake > 0.2 && !reduced ? rand(-shake, shake) : 0, oy = shake > 0.2 && !reduced ? rand(-shake, shake) : 0
  shake *= Math.pow(0.02, dt)
  stage.style.setProperty('--shake', `${ox}px,${oy}px`)
  colony.style.transform = ox || oy ? `translate(${ox}px,${oy}px)` : ''
  linksSvg.style.transform = colony.style.transform
  fx.setTransform(pxK, 0, 0, pxK, 0, 0)
  fx.clearRect(0, 0, W, H)
  // snow
  fx.fillStyle = '#ffffff'
  const wind = Math.sin(t * 0.2) * 14
  for (const f of flakes) {
    f.y += dt * (24 + f.z * 50)
    f.x += dt * (wind + Math.sin(t * 0.8 + f.p) * 12)
    if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W }
    if (f.x > W + 5) f.x = -5; if (f.x < -5) f.x = W + 5
    fx.globalAlpha = 0.25 + f.z * 0.5
    fx.beginPath(); fx.arc(f.x, f.y, 1 + f.z * 2.6, 0, Math.PI * 2); fx.fill()
  }
  // particles
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]
    p.life += dt
    if (p.life > p.max) { parts.splice(i, 1); continue }
    if (p.drag) { p.vx *= Math.pow(1 / (1 + p.drag), dt * 2); p.vy *= Math.pow(1 / (1 + p.drag), dt * 2) }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt
    const u = p.life / p.max
    fx.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1
    fx.fillStyle = p.col
    if (p.k === 'star') drawStar(fx, p.x, p.y, p.r * (1 - u * 0.6), p.rot + u * 5)
    else if (p.k === 'dust') { fx.globalAlpha *= 0.7; fx.beginPath(); fx.arc(p.x, p.y, p.r * (0.6 + u), 0, Math.PI * 2); fx.fill() }
    else if (p.k === 'conf') {
      p.rot += p.vr * dt
      fx.save(); fx.translate(p.x, p.y); fx.rotate(p.rot); fx.scale(1, Math.cos(p.rot * 2))
      fx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); fx.restore()
    }
  }
  fx.globalAlpha = 1
}

const QUEST_MS = 90000
let lastSec = -1
function updateTimer() {
  if (phase !== 'quests' || !world) return
  const left = world.endsAt ? Math.max(0, world.endsAt - (Date.now() + skew)) : QUEST_MS
  const total = Math.max(QUEST_MS, left)
  const ring = $('#ring')
  ring.style.strokeDashoffset = String(1 - left / total)
  const sec = Math.ceil(left / 1000)
  if (sec !== lastSec) {
    lastSec = sec
    $('#timerTxt').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
    const tm = $('.timer')
    tm.classList.toggle('low', sec <= 20 && sec > 10)
    tm.classList.toggle('crit', sec <= 10)
  }
}

// ---------------------------------------------------------------- networking
let ws = null, mock = null, retry = 0, connTimer = 0
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  ws = new WebSocket(`${proto}://${location.host}/ws?room=${params.get('room') || 'main'}&role=screen`)
  ws.onopen = () => { retry = 0; clearTimeout(connTimer); $('#conn').classList.remove('show') }
  ws.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.type === 'world') onWorld(m) } catch (err) { console.warn(err) } }
  ws.onclose = () => {
    clearTimeout(connTimer)
    connTimer = setTimeout(() => $('#conn').classList.add('show'), 1200)
    setTimeout(connect, Math.min(5000, 400 * 2 ** retry++))
  }
  ws.onerror = () => ws.close()
}
function host(action, count) {
  if (mock) return mock.host(action, count)
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'host', action, ...(count ? { count } : {}) }))
}

// ---------------------------------------------------------------- input
let resetArmed = 0
function renderKeys() {
  const armed = performance.now() < resetArmed
  const space = phase === 'lobby' ? 'start' : phase === 'quests' ? 'end round' : null
  $('#keys').innerHTML = [
    space && `<span><kbd>Space</kbd>${space}</span>`,
    `<span class="${armed ? 'armed' : ''}"><kbd>R</kbd>${armed ? 'press again to reset' : 'reset'}</span>`,
    `<span><kbd>B</kbd>+40 bots</span>`,
    `<span><kbd>M</kbd>${S.isUnlocked() ? 'mute' : 'sound'}</span>`,
    `<span><kbd>F</kbd>fullscreen</span>`,
  ].filter(Boolean).join('')
}
function enableSound() { S.unlock(); setTimeout(() => { if (S.isUnlocked()) $('#soundChip').classList.add('hide'); renderKeys() }, 50) }
$('#soundChip').addEventListener('click', (e) => { e.stopPropagation(); enableSound() })
addEventListener('pointerdown', enableSound)
addEventListener('keydown', (e) => {
  if (e.repeat) return
  enableSound()
  if (e.code === 'Space') { e.preventDefault(); if (phase === 'lobby') host('start'); else if (phase === 'quests') host('end') }
  else if (e.code === 'KeyR') {
    if (performance.now() < resetArmed) { resetArmed = 0; host('reset') } else { resetArmed = performance.now() + 2000; setTimeout(renderKeys, 2050) }
    renderKeys()
  } else if (e.code === 'KeyB') host('bots', 40)
  else if (e.code === 'KeyM') { const m = S.toggleMute(); banner(m ? '🔇' : '🔊') }
  else if (e.code === 'KeyF') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}) }
})

// ---------------------------------------------------------------- boot
renderKeys()
if (MOCK) mock = createMock(MOCK, +(params.get('n') || 60), onWorld)
else connect()
requestAnimationFrame(frame)
