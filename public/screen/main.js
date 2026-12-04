import { penguinSVG, STAGE_LABEL, penguinCSS } from '/shared/penguin.js'
import { iconSVG, groupBadge } from '/shared/art.js'
import { W, H, drawBackground, randomWalkPoint, clampWalk, FLOE } from './bg.js'
import * as S from './audio.js'
import { createMock } from './mock.js'
import * as PH from './photos.js'
import { createLights } from './lights.js'

const $ = (s) => document.querySelector(s)
const stage = $('#stage'), colony = $('#colony'), linksSvg = $('#links')
const bgCv = $('#bg'), fxCv = $('#fx'), lightCv = $('#lights'), worldEl = $('#world')
const bg = bgCv.getContext('2d'), fx = fxCv.getContext('2d')
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const params = new URLSearchParams(location.search)
const MOCK = params.get('mock')
const DEV = params.has('mock') || params.get('dev') === '1'
const SKIP_FINALE_INTRO = !!MOCK && params.get('view') === 'gallery'
const rand = (a, b) => a + Math.random() * (b - a)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const STAGE_SCALE = { egg: 0.62, cracked: 0.7, chick: 0.82, fluffy: 0.94, emperor: 1.1 }

if (penguinCSS) { const st = document.createElement('style'); st.textContent = penguinCSS; document.head.appendChild(st) }
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = iconSVG(el.dataset.icon) })

// ---------------------------------------------------------------- scaling
let pxK = 1
function fit() {
  const toolbar = document.querySelector('#devNav')
  const reserved = toolbar ? toolbar.offsetHeight + 20 : 0
  const s = Math.min(innerWidth / W, (innerHeight - reserved) / H)
  stage.style.top = `calc(50% + ${reserved / 2}px)`
  stage.style.transform = `translate(${-W * s / 2}px, ${-H * s / 2}px) scale(${s})`
  pxK = clamp(s * (devicePixelRatio || 1), 0.75, 2)
  for (const c of [bgCv, fxCv, lightCv]) { c.width = Math.round(W * pxK); c.height = Math.round(H * pxK) }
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
let top5 = []
let shake = 0
let finaleToken = 0

const svgNS = 'http://www.w3.org/2000/svg'
const glowG = document.createElementNS(svgNS, 'g'), coreG = document.createElementNS(svgNS, 'g')
glowG.setAttribute('class', 'glow')
linksSvg.append(glowG, coreG)

// ---------------------------------------------------------------- penguin sprites
function baseSize(n) { return n > 85 ? 62 : n > 60 ? 70 : n > 36 ? 80 : 92 }

function makeSprite(p, drop) {
  const el = document.createElement('div')
  el.className = 'pg'
  el.innerHTML = `<div class="pg-shadow"></div><div class="pg-halo"></div><div class="pg-body"><div class="pg-art"></div></div><div class="pg-badge"></div><div class="pg-crown">${iconSVG('crown')}</div><div class="pg-name"></div>`
  const s = {
    id: p.id, el, body: el.querySelector('.pg-body'), art: el.querySelector('.pg-art'), shadow: el.querySelector('.pg-shadow'),
    nameEl: el.querySelector('.pg-name'), badgeEl: el.querySelector('.pg-badge'),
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
const THREADS = ['#367588', '#546c95', '#4d847b', '#927363', '#737d9c']
function addLink(l, animate) {
  const key = pairKey(l.a, l.b)
  if (linkEls.has(key)) return null
  let color = null
  for (const g of groupsSeen.values()) if (g.memberIds.includes(l.a) && g.memberIds.includes(l.b)) color = g.color
  if (!color) color = THREADS[linkEls.size % THREADS.length]
  const glow = document.createElementNS(svgNS, 'path'), core = document.createElementNS(svgNS, 'path')
  const knot = document.createElementNS(svgNS, 'circle')
  glow.setAttribute('class', 'lk-glow')
  core.setAttribute('class', 'lk-core')
  knot.setAttribute('class', 'lk-knot')
  knot.setAttribute('r', '4')
  knot.setAttribute('fill', color)
  core.style.setProperty('--thread-color', color)
  if (animate) { core.classList.add('recent'); knot.classList.add('recent') }
  for (const ln of [glow, core]) {
    ln.setAttribute('pathLength', '1'); ln.setAttribute('stroke-linecap', 'round')
    ln.style.strokeDasharray = '1 1'
    ln.style.strokeDashoffset = animate && !reduced ? '1' : '0'
  }
  glowG.appendChild(glow); coreG.append(core, knot)
  const rec = { a: l.a, b: l.b, glow, core, knot, color, born: performance.now(), recent: animate }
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
  const changedPhase = w.phase !== phase
  const prevRound = world?.roundMs
  if (changedPhase) setPhase(w.phase, prevPhase)
  world = w
  if (changedPhase || w.roundMs !== prevRound) renderKeys()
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
    let rec = activeGroups.get(g.id)
    const membershipChanged = !rec || rec.memberIds.join(',') !== g.memberIds.join(',')
    if (!rec) {
      const mem = g.memberIds.map(id => sprites.get(id)).filter(Boolean)
      // meet at a point between the first member and the group centre, so penguins visibly walk to each other
      let mx = 0, my = 0
      mem.forEach(m => { mx += m.x; my += m.y })
      const a0 = mem[0] || { x: FLOE.cx, y: FLOE.cy }
      const pt = clampWalk({ x: a0.x * 0.75 + (mx / (mem.length || 1)) * 0.25, y: a0.y * 0.75 + (my / (mem.length || 1)) * 0.25 })
      keepOut(pt)
      rec = { ...g, mx: pt.x, my: pt.y }
      activeGroups.set(g.id, rec); groupsSeen.set(g.id, rec)
    }
    if (membershipChanged) {
      rec.memberIds = g.memberIds
      g.memberIds.forEach((id, i) => {
        const m = sprites.get(id)
        if (!m) return
        m.group = rec; m.gi = i; m.gn = g.memberIds.length
        m.el.style.setProperty('--gc', g.color)
        if (m.badgeEl.dataset.mark !== g.emoji) {
          m.badgeEl.innerHTML = groupBadge(g.emoji)
          m.badgeEl.dataset.mark = g.emoji
        }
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
  linksSvg.style.setProperty('--thread-opacity', String(Math.max(0.13, 0.42 - w.links.length * 0.0015)))

  updatePhotos(w)
  updateFeed(w.feed)
  updateBoard(w.players)
  updateLobby(w)
  updateQR(w.joinUrl)
  updateNames()
  if (phase === 'finale') {
    if (changedPhase) startFinale(prevPhase)
    else layoutFinale()
  }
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
    txt.textContent = pc && pc.names ? `${pc.names} said hello` : it.text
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
function banner(text, duration = 2200, kind = '') {
  const b = $('#banner'); b.textContent = text
  b.style.setProperty('--banner-duration', `${duration}ms`)
  b.classList.toggle('slam', kind === 'slam')
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show')
}

function setPhase(p, prev) {
  clearCeremony()
  finaleToken++
  phase = p
  // Music sits out the finale until the winners are on their blocks.
  S.setMusic({ lobby: 'lobby', quests: 'play' }[p] || null)
  stage.dataset.phase = p
  for (const panel of document.querySelectorAll('.panel-phase')) {
    const visible = panel.id === ({ lobby: 'lobby', quests: 'hud', finale: 'finale' })[p]
    panel.inert = !visible
    panel.setAttribute('aria-hidden', String(!visible))
  }
  renderKeys()
  if (p === 'lobby') {
    clearLinks(); activeGroups.clear(); groupsSeen.clear()
    $('#feed').replaceChildren(); $('#board').replaceChildren()
    feedSeen.clear(); PH.clearPhotos(); PH.resetWallVisibility()
    for (const s of sprites.values()) { s.el.classList.remove('crowned', 'grouped'); s.group = null; const pt = randomWalkPoint(Math.random, 1330); s.tx = pt.x; s.ty = pt.y }
    if (prev) banner('Fresh ice!')
  }
  if (p === 'quests') {
    PH.leaveFinale(); PH.resetWallVisibility()
    if (prev === 'lobby') { banner('Break the ice!'); S.whoosh(); confetti(960, 1080, 80, 0.6) }
  }
}

// ---------------------------------------------------------------- finale ceremony
// Time's up -> the night's connections light up -> house lights down while the crowd gathers
// behind three ice blocks -> searchlights hunt the crowd and snap onto each winner (3rd to 1st),
// who hops out and jumps onto their block -> house lights back up, photo album follows.
const lights = createLights(lightCv)
const CX = 900, FLOOR = 905, ARC_Y = 790
const PODIUM = [
  { x: CX, h: 190, medal: '#f2c35b', ink: '#7a5508', light: '255,214,140', place: 'First place', side: 0 },
  { x: CX - 235, h: 138, medal: '#cfdbe8', ink: '#44586e', light: '205,225,255', place: 'Second place', side: -1 },
  { x: CX + 235, h: 104, medal: '#e7a77a', ink: '#73401c', light: '255,186,140', place: 'Third place', side: 1 },
]
const T = { RECAP: 1900, CROWD: 5300, LIGHTS: 7600, FIRST_SWEEP: 8200, SWEEP: 2300, SWEEP_TOP: 3300, BLACKOUT: 320, HOLD: 1300, HOLD_TOP: 1600, JUMP: 950, NEXT: 900, COMPLETE: 1800, GALLERY: 9000 }
const cer = { crowd: false, entries: [], sweep: null }
const finaleTimers = new Set()

function finaleLater(delay, fn) {
  const token = finaleToken
  const timer = setTimeout(() => {
    finaleTimers.delete(timer)
    if (phase === 'finale' && token === finaleToken && !PH.isGalleryOpen()) fn()
  }, delay)
  finaleTimers.add(timer)
}
function hopLater(s, delay, v) { if (!reduced) { s.hopAt = performance.now() + delay; s.hopV = v } }
const crowd = () => [...sprites.values()].filter(s => !s.podium)

// Flat ice block in the floe's palette: lit top, front face with a shaded facet, two side bands,
// highlight strokes and a medal disc for the place.
function blockSVG(h, n) {
  const top = 24, bottom = h + top, band = bottom - 14, P = PODIUM[n - 1]
  const cy = top + Math.min(64, (band - top) / 2), cx = 104
  return `<svg class="pod-art" viewBox="0 0 230 ${bottom + 14}" width="230" height="${bottom + 14}" aria-hidden="true">
<ellipse cx="117" cy="${bottom + 2}" rx="132" ry="11" fill="rgba(3,10,28,.35)"/>
<path d="M0 ${top}L14 0H216L230 ${top}Z" fill="#eef8ff"/>
<rect x="0" y="${top}" width="230" height="${band - top}" fill="#d7ecfb"/>
<path d="M170 ${top}H230V${band}H198Z" fill="#9fcbe9"/>
<rect x="0" y="${band}" width="230" height="7" fill="#79bde3"/>
<rect x="0" y="${band + 7}" width="230" height="7" fill="#4f93c4"/>
<path d="M40 ${top - 10}H150M18 ${top + 14}l46-4" stroke="#fff" stroke-opacity=".9" stroke-width="4" stroke-linecap="round" fill="none"/>
<path d="M150 ${band - 22}l14 8 22-5" stroke="rgba(120,170,215,.5)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<circle cx="${cx}" cy="${cy + 4}" r="31" fill="${P.ink}"/>
<circle cx="${cx}" cy="${cy}" r="31" fill="${P.medal}"/>
<circle cx="${cx}" cy="${cy}" r="23" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3"/>
<text x="${cx}" y="${cy + 13}" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="38" fill="${P.ink}">${n}</text>
</svg>`
}

function layoutFinale() {
  if (!world) return
  const rest = ranked(world.players).map(p => sprites.get(p.id)).filter(s => s && !s.podium)
  const winners = new Map(cer.entries.filter(e => e.sprite && !e.sprite.podium).map(e => [e.sprite, [0.56, 0.2, 0.82][e.rank]]))
  const others = rest.filter(s => !winners.has(s))
  const gap = baseSize(world.players.length) * 0.84
  const a0 = Math.PI - 0.12, a1 = Math.PI * 2 + 0.12
  let left = rest.length, row = 0, oi = 0
  while (left > 0) {
    const rx = 540 + row * 64, ry = 160 + row * 38
    const cap = Math.max(1, Math.floor((a1 - a0) * Math.sqrt((rx * rx + ry * ry) / 2) / gap))
    const count = Math.min(cap, left)
    const slots = Array.from({ length: count }, (_, k) => (k + 0.5) / count)
    if (row === 0) for (const [s, f] of winners) {
      const k = slots.reduce((best, v, i) => Math.abs(v - f) < Math.abs(slots[best] - f) ? i : best, 0)
      place(s, slots.splice(k, 1)[0])
    }
    for (const f of slots) if (oi < others.length) place(others[oi++], f)
    left -= count; row++
    function place(s, f) {
      const a = a0 + (a1 - a0) * f
      const pt = clampWalk({ x: CX + Math.cos(a) * rx, y: Math.max(540, ARC_Y + Math.sin(a) * ry) })
      s.tx = pt.x; s.ty = pt.y
    }
  }
  const total = world.players.length, np = PH.photoCount()
  $('#headline').textContent = 'Nice to meet you.'
  $('#roundSummary').textContent = `${total} penguin${total === 1 ? '' : 's'} \u00b7 ${world.links.length} new connection${world.links.length === 1 ? '' : 's'}`
  $('#photoTotal').textContent = np
}

function buildPodium() {
  const pod = $('#podium'), labels = $('#podiumLabels')
  pod.replaceChildren(); labels.replaceChildren()
  const top = world ? ranked(world.players).filter(p => p.xp > 0).slice(0, 3) : []
  cer.entries = top.map((p, i) => {
    const P = PODIUM[i], el = document.createElement('div')
    el.className = `pod rank-${i}`
    el.style.left = P.x + 'px'; el.style.top = (FLOOR - P.h - 24) + 'px'
    el.innerHTML = blockSVG(P.h, i + 1)
    // Labels sit above the lighting layer so they stay readable in the dark.
    const label = document.createElement('div')
    label.className = `pod-label rank-${i}`
    label.style.left = P.x + 'px'; label.style.top = FLOOR + 'px'
    label.innerHTML = '<div class="pname"></div><div class="pxp"></div>'
    label.querySelector('.pname').textContent = p.name
    label.querySelector('.pxp').textContent = `${p.xp} icebreaker${p.xp === 1 ? '' : 's'}`
    pod.append(el); labels.append(label)
    return { rank: i, P, player: p, sprite: sprites.get(p.id), block: el, label, landed: false, follow: false }
  }).filter(e => e.sprite)
}

function startFinale(prev) {
  buildPodium()
  layoutFinale()
  if (!prev || SKIP_FINALE_INTRO) { settleCeremony(); PH.enterFinale(SKIP_FINALE_INTRO, 8000); return }
  stage.dataset.ceremony = 'timesup'
  for (const s of sprites.values()) { s.tx = s.x; s.ty = s.y; s.speed = 0 }
  banner("Time's up!", 2200, 'slam')
  S.whistle()
  shake = 8
  finaleLater(T.RECAP, recap)
  finaleLater(T.CROWD, gather)
  let t = T.FIRST_SWEEP
  if (cer.entries.length) {
    finaleLater(T.LIGHTS, lightsDown)
    for (const e of [...cer.entries].reverse()) {
      const top = e.rank === 0, sweep = reduced ? 900 : top ? T.SWEEP_TOP : T.SWEEP
      finaleLater(t, () => startSweep(sweep))
      t += sweep
      finaleLater(t, () => findWinner(e))
      t += top ? T.HOLD_TOP : T.HOLD
      finaleLater(t, () => jumpWinner(e))
      t += reduced ? 0 : T.JUMP
      if (!top) t += T.NEXT
    }
    finaleLater(t + T.COMPLETE, completeCeremony)
  } else {
    t = T.CROWD + 1500
    finaleLater(t, completeCeremony)
  }
  PH.enterFinale(false, t + T.GALLERY)
}

function recap() {
  stage.dataset.ceremony = 'recap'
  for (const r of linkEls.values()) {
    const a = sprites.get(r.a), b = sprites.get(r.b)
    const mid = a && b ? (a.x + b.x) / 2 : W / 2
    const delay = reduced ? '0s' : `${(mid / W * 1.3).toFixed(2)}s`
    for (const el of [r.core, r.glow, r.knot]) { el.style.setProperty('--d', delay); el.style.setProperty('--thread-color', r.color) }
  }
  linksSvg.classList.add('recap')
  lights.setDark(0.5, 900)
  S.recapChimes(1.5)
  const box = $('#recap'), num = box.querySelector('.recap-num'), total = world ? world.links.length : 0
  const players = world ? world.players.length : 0, photos = PH.photoCount()
  box.querySelector('.recap-lbl').textContent = total === 1 ? 'new connection' : 'new connections'
  box.querySelector('.recap-sub').textContent = [`${players} penguin${players === 1 ? '' : 's'}`, photos && `${photos} photo${photos === 1 ? '' : 's'}`].filter(Boolean).join(' \u00b7 ')
  box.hidden = false
  requestAnimationFrame(() => box.classList.add('show'))
  const t0 = performance.now(), token = finaleToken, dur = reduced ? 0 : 1500
  const count = (now) => {
    if (token !== finaleToken) return
    const u = dur ? Math.min(1, (now - t0) / dur) : 1
    num.textContent = Math.round(total * (1 - Math.pow(1 - u, 3)))
    if (u < 1) requestAnimationFrame(count)
  }
  requestAnimationFrame(count)
}

function gather() {
  stage.dataset.ceremony = 'gather'
  $('#recap').classList.remove('show')
  linksSvg.classList.add('faded')
  lights.setDark(cer.entries.length ? 0.62 : 0.3, 1400)
  cer.crowd = true
  layoutFinale()
}

function lightsDown() {
  stage.dataset.ceremony = 'dark'
  S.lightsDown()
  lights.setDark(0.88, 220)
  $('#podium').classList.add('show')
}

// Front-row point on the crowd's horseshoe; row can be fractional.
function arcPoint(a, row) {
  return { x: CX + Math.cos(a) * (540 + row * 64), y: Math.max(540, ARC_Y + Math.sin(a) * (160 + row * 38)) }
}

function startSweep(dur) {
  stage.dataset.ceremony = 'search'
  $('#winnerAnnouncement').classList.add('out')
  if (reduced) return
  S.drumroll(dur / 1000)
  S.spotlight()
  const bs = baseSize(sprites.size)
  cer.sweep = { t0: performance.now(), dur, a: rand(0, 6), b: rand(0, 6), out: false }
  for (const [id, sx] of [['sweepA', 180], ['sweepB', 1640]]) {
    const p = arcPoint(Math.PI * 1.5, 0.6)
    lights.snap(id, { ...p, sx, rgb: '226,236,255', pool: bs * 1.05 }, false)
    lights.get(id).target = 0.8
  }
}

function updateSweep(dt, now) {
  const sw = cer.sweep
  if (!sw) return
  const u = (now - sw.t0) / sw.dur
  const speed = 1.3 + 5.2 * u * u
  sw.a += dt * speed; sw.b += dt * speed * 1.23
  const span = (Math.PI + 0.1) / 2
  lights.set('sweepA', arcPoint(Math.PI * 1.5 + Math.sin(sw.a) * span, 0.5 + 0.4 * Math.sin(sw.a * 0.7)))
  lights.set('sweepB', arcPoint(Math.PI * 1.5 + Math.sin(sw.b + 2) * span, 1.1 + 0.5 * Math.sin(sw.b * 0.6)))
  if (!sw.out && now - sw.t0 > sw.dur - T.BLACKOUT) {
    sw.out = true
    lights.off('sweepA', 40); lights.off('sweepB', 40)
  }
}

function announce(e) {
  const box = $('#winnerAnnouncement')
  box.style.setProperty('--award-color', e.P.medal)
  box.querySelector('.winner-place').textContent = e.P.place
  box.querySelector('.winner-name').textContent = e.player.name
  box.querySelector('.winner-score').textContent = `${e.player.xp} icebreaker${e.player.xp === 1 ? '' : 's'}`
  box.hidden = false
  box.classList.remove('in', 'out'); void box.offsetWidth; box.classList.add('in')
}

function findWinner(e) {
  const s = e.sprite
  cer.sweep = null; lights.off('sweepA', 40); lights.off('sweepB', 40)
  stage.dataset.ceremony = 'found'
  const bs = baseSize(sprites.size), big = e.rank === 0
  lights.snap(`win${e.rank}`, { x: s.x, y: s.y, sx: s.x + e.P.side * 420, rgb: e.P.light, pool: bs * 1.15 }, reduced)
  e.follow = true
  s.el.style.setProperty('--medal', e.P.medal)
  s.el.classList.add('found')
  S.crash(big); S.spotlight()
  finaleLater(220, () => S.applause(big ? 2.6 : 2, big ? 1 : 0.7))
  announce(e)
  hopLater(s, 60, 880); hopLater(s, 640, 700)
  for (const o of crowd()) if (o !== s && Math.hypot(o.x - s.x, (o.y - s.y) * 1.6) < 300) hopLater(o, rand(150, 600), rand(360, 560))
}

function jumpWinner(e) {
  const s = e.sprite, P = e.P
  const to = { x: P.x, y: FLOOR - P.h - 10 }
  s.podium = true; s.speed = 0; s.hopAt = 0
  s.el.style.setProperty('--light-color', P.light)
  s.el.classList.add('podium-penguin')
  s.el.classList.toggle('first', e.rank === 0)
  $('#podiumWinners').append(s.el)
  if (reduced) { Object.assign(s, { x: to.x, y: to.y, tx: to.x, ty: to.y, h: 0, vh: 0 }); landWinner(e); return }
  s.face = to.x >= s.x ? 1 : -1
  s.sq = -0.2
  const token = finaleToken
  s.jump = { t0: performance.now(), dur: T.JUMP, fx: s.x, fy: s.y, tx: to.x, ty: to.y, peak: 230 + Math.abs(to.x - s.x) * 0.14, land: () => { if (token === finaleToken && phase === 'finale') landWinner(e) } }
  S.whoosh()
}

function landWinner(e, quiet = false) {
  if (e.landed) return
  e.landed = true; e.follow = false
  const s = e.sprite, P = e.P, bs = baseSize(sprites.size)
  s.x = s.tx = P.x; s.y = s.ty = FLOOR - P.h - 10; s.h = 0; s.vh = 0; s.face = P.side > 0 ? -1 : 1
  s.el.classList.remove('found')
  e.block.classList.add('lit'); e.label.classList.add('lit')
  if (e.rank === 0) s.el.classList.add('crowned')
  lights.set(`win${e.rank}`, { x: P.x, y: s.y, sx: P.x + P.side * 300, rgb: P.light, floor: P.h + 10, pool: 200, target: 1 })
  if (quiet) return
  s.sq = 0.3
  dust(s.x, s.y)
  S.podiumLanding(e.rank)
  sparkle(P.x, s.y - 90, P.medal, e.rank === 0 ? 50 : 26)
  shake = e.rank === 0 ? 6 : 3
  if (e.rank === 0) celebrate()
}

function celebrate() {
  confetti(150, H, 150); confetti(1770, H, 150)
  finaleLater(650, () => { confetti(520, H, 70, 0.7); confetti(1300, H, 70, 0.7) })
  S.applause(5.5, 1.25)
  for (const o of crowd()) { hopLater(o, rand(80, 700), rand(420, 720)); setTimeout(() => hopLater(o, rand(0, 500), rand(300, 560)), 1300) }
  lights.setDark(0.32, 2400)
  linksSvg.classList.add('back')
}

function completeCeremony() {
  stage.dataset.ceremony = 'complete'
  $('#winnerAnnouncement').classList.add('out')
  $('#recap').classList.remove('show')
  S.setMusic('gallery')
  renderKeys()
}

// Jump straight to the finished tableau: used on refresh, album previews and skipping to Photos.
function settleCeremony() {
  for (const timer of finaleTimers) clearTimeout(timer)
  finaleTimers.clear()
  S.stopFinale()
  cer.sweep = null; cer.crowd = true
  lights.off('sweepA', 40); lights.off('sweepB', 40)
  layoutFinale()
  for (const s of crowd()) { s.x = s.tx; s.y = s.ty; s.h = 0; s.vh = 0; s.hopAt = 0; s.landed = true }
  linksSvg.classList.add('recap', 'faded', 'back')
  $('#recap').classList.remove('show'); $('#recap').hidden = true
  $('#podium').classList.add('show')
  for (const e of cer.entries) {
    const s = e.sprite
    s.jump = null; s.podium = true
    s.el.style.setProperty('--light-color', e.P.light)
    s.el.classList.add('podium-penguin')
    s.el.classList.toggle('first', e.rank === 0)
    $('#podiumWinners').append(s.el)
    landWinner(e, true)
  }
  lights.setDark(0.32)
  lights.settle()
  stage.dataset.ceremony = 'complete'
  $('#winnerAnnouncement').hidden = true
  S.setMusic('gallery')
  renderKeys()
}

function clearCeremony() {
  for (const timer of finaleTimers) clearTimeout(timer)
  finaleTimers.clear()
  S.stopFinale()
  for (const s of sprites.values()) {
    s.hopAt = 0
    if (s.jump) { s.jump = null; s.h = 0; s.vh = 0 }
    if (!s.podium && !s.el.classList.contains('found')) continue
    colony.append(s.el)
    delete s.podium
    s.el.classList.remove('podium-penguin', 'first', 'crowned', 'found')
  }
  cer.entries = []; cer.sweep = null; cer.crowd = false
  $('#podium').replaceChildren(); $('#podiumLabels').replaceChildren(); $('#podium').classList.remove('show')
  lights.clear()
  linksSvg.classList.remove('recap', 'faded', 'back')
  $('#recap').classList.remove('show'); $('#recap').hidden = true
  $('#winnerAnnouncement').hidden = true
  $('#countdown').hidden = true; lastSec = -1
  delete stage.dataset.ceremony
}

function updateCeremony(dt, now) {
  updateSweep(dt, now)
  for (const e of cer.entries) if (e.follow) lights.set(`win${e.rank}`, { x: e.sprite.x, y: e.sprite.y })
}

stage.addEventListener('finale-gallery-open', () => { if (stage.dataset.ceremony !== 'complete') settleCeremony() })
addEventListener('dev-preview-replay', e => {
  if (MOCK !== 'finale' || SKIP_FINALE_INTRO || !mock) return
  e.preventDefault()
  enableSound()
  mock.host('rewind')
})

// ---------------------------------------------------------------- simulation + render loop
let last = performance.now()
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now
  const t = now / 1000
  step(dt, now, t)
  updateCeremony(dt, now)
  drawBg(t)
  lights.render(dt, now, pxK)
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
    if (s.podium) continue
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
    if (fin && cer.crowd && d <= 3 && !s.el.classList.contains('found')) s.face = s.x < CX ? 1 : -1
    const maxSp = fin ? (cer.crowd ? 260 : 0) : s.group ? 140 : (s.stage === 'egg' ? 30 : 55)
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
  if (!fin || cer.crowd) {
    const minD = bs * (fin ? 0.5 : 0.62), LR = bs * 2.2
    for (let i = 0; i < n; i++) {
      const a = arr[i]
      for (let j = i + 1; j < n; j++) {
        const b = arr[j]
        if (a.podium || b.podium) continue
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
    if (s.hopAt && now >= s.hopAt) { s.hopAt = 0; s.vh = -s.hopV; s.h = Math.max(s.h, 0.01); s.sq = -0.12 }
    if (s.jump) {
      // winner's leap from the crowd onto their block: straight-line glide with a parabolic arc
      const j = s.jump, u = Math.min(1, (now - j.t0) / j.dur), e = u * u * (3 - 2 * u) * 0.35 + u * 0.65
      s.x = j.fx + (j.tx - j.fx) * e; s.y = j.fy + (j.ty - j.fy) * e
      s.h = j.peak * 4 * u * (1 - u); s.vh = 0
      if (u >= 1) { s.jump = null; s.h = 0; j.land() }
    } else if (!s.landed || s.h > 0 || s.vh !== 0) {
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
  const now = performance.now()
  for (const r of linkEls.values()) {
    const a = sprites.get(r.a), b = sprites.get(r.b)
    if (!a || !b) { r.glow.style.display = r.core.style.display = r.knot.style.display = 'none'; continue }
    const ay = a.y - 4, by = b.y - 4
    const bend = Math.min(64, Math.hypot(a.x - b.x, ay - by) * 0.12)
    const cx = (a.x + b.x) / 2, cy = (ay + by) / 2 + bend
    const d = `M${a.x.toFixed(1)} ${ay.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${by.toFixed(1)}`
    for (const ln of [r.glow, r.core]) {
      ln.setAttribute('d', d)
    }
    r.knot.setAttribute('cx', cx.toFixed(1))
    r.knot.setAttribute('cy', ((ay + by) / 2 + bend / 2).toFixed(1))
    if (r.recent && now - r.born > 6500) {
      r.recent = false
      r.core.classList.remove('recent'); r.knot.classList.remove('recent')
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
  // A smooth, decaying wobble in whole pixels: random per-frame jitter and sub-pixel offsets
  // make thin lines and penguin outlines shimmer.
  const ox = shake > 0.5 && !reduced ? Math.round(Math.sin(t * 44) * shake) : 0
  const oy = shake > 0.5 && !reduced ? Math.round(Math.sin(t * 31 + 1) * shake * 0.6) : 0
  shake *= Math.pow(0.02, dt)
  worldEl.style.transform = ox || oy ? `translate(${ox}px,${oy}px)` : ''
  fx.setTransform(pxK, 0, 0, pxK, 0, 0)
  fx.clearRect(0, 0, W, H)
  // snow
  fx.fillStyle = '#ffffff'
  const wind = Math.sin(t * 0.2) * 14
  const dim = 1 - lights.dark * 0.75, lit = lights.dark > 0.05
  for (const f of flakes) {
    f.y += dt * (24 + f.z * 50)
    f.x += dt * (wind + Math.sin(t * 0.8 + f.p) * 12)
    if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W }
    if (f.x > W + 5) f.x = -5; if (f.x < -5) f.x = W + 5
    fx.globalAlpha = Math.min(1, (0.25 + f.z * 0.5) * dim + (lit ? lights.glow(f.x, f.y) * 0.9 : 0))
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

const QUEST_MS = 300000
const roundMs = () => world?.roundMs || QUEST_MS
const fmtTime = (ms) => { const sec = Math.round(ms / 1000); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` }
let lastSec = -1
function updateTimer() {
  if (phase !== 'quests' || !world) return
  const left = world.endsAt ? Math.max(0, world.endsAt - (Date.now() + skew)) : roundMs()
  const total = Math.max(roundMs(), left)
  const ring = $('#ring')
  ring.style.strokeDashoffset = String(1 - left / total)
  const sec = Math.ceil(left / 1000)
  if (sec !== lastSec) {
    lastSec = sec
    $('#timerTxt').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
    const tm = $('.timer')
    tm.classList.toggle('low', sec <= 20 && sec > 10)
    tm.classList.toggle('crit', sec <= 10)
    const cd = $('#countdown')
    if (sec >= 1 && sec <= 5 && world.endsAt) {
      cd.textContent = sec; cd.hidden = false
      cd.classList.remove('tick'); void cd.offsetWidth; cd.classList.add('tick')
      S.countdownTick(sec === 1)
    } else cd.hidden = true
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
  const space = phase === 'lobby' ? 'Start' : phase === 'quests' ? 'End round' : null
  const sound = !S.isUnlocked() ? 'Sound on' : S.isMuted() ? 'Unmute' : 'Mute'
  $('#keys').innerHTML = [
    space && `<span><kbd>Space</kbd>${space}</span>`,
    phase === 'lobby' && `<span><kbd>&larr;</kbd><kbd>&rarr;</kbd>Round ${fmtTime(roundMs())}</span>`,
    `<span class="${armed ? 'armed' : ''}"><kbd>R</kbd>${armed ? 'Press again to reset' : 'Reset'}</span>`,
    DEV && phase !== 'finale' && `<span><kbd>B</kbd>+40 Bots</span>`,
    `<span><kbd>M</kbd>${sound}</span>`,
    `<span><kbd>F</kbd>Fullscreen</span>`,
    phase === 'finale' && `<span><kbd>G</kbd>Photos / Huddle</span>`,
    phase === 'finale' && PH.photoCount() > 0 && `<span><kbd>S</kbd>Save all photos</span>`,
  ].filter(Boolean).join('')
}
// The chip starts hidden; it only appears if a gesture still didn't get audio running.
function enableSound() { S.unlock(); setTimeout(() => { $('#soundChip').classList.toggle('hide', S.isUnlocked()); renderKeys() }, 300) }
$('#soundChip').addEventListener('click', (e) => { e.stopPropagation(); enableSound() })
addEventListener('pointerdown', enableSound)
// Autoplay-permitted browsers (site setting / kiosk flag) start sound without a gesture;
// otherwise the first click or key press starts it.
S.unlock()
S.onUnlock(() => { $('#soundChip').classList.add('hide'); renderKeys() })
addEventListener('keydown', (e) => {
  if (e.repeat) return
  if (PH.handleKey(e)) return
  if (e.target instanceof Element && e.target.closest('button') && (e.code === 'Space' || e.code === 'Enter')) return
  enableSound()
  if (e.code === 'Space') { e.preventDefault(); if (phase === 'lobby') host('start'); else if (phase === 'quests') host('end') }
  else if (e.code === 'KeyR') {
    if (performance.now() < resetArmed) { resetArmed = 0; host('reset') } else { resetArmed = performance.now() + 2000; setTimeout(renderKeys, 2050) }
    renderKeys()
  } else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && phase === 'lobby') {
    e.preventDefault()
    host('duration', roundMs() + (e.code === 'ArrowRight' ? 15000 : -15000))
  } else if (e.code === 'KeyB' && DEV) host('bots', 40)
  else if (e.code === 'KeyM') {
    const muted = S.toggleMute()
    banner(muted ? 'Sound off' : 'Sound on')
    renderKeys()
  }
  else if (e.code === 'KeyF') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}) }
})

// ---------------------------------------------------------------- boot
renderKeys()
if (MOCK) mock = createMock(MOCK, +(params.get('n') || 60), onWorld)
else connect()
requestAnimationFrame(frame)
