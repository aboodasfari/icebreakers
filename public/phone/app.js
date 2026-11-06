import { penguinSVG, penguinCSS, STAGES, STAGE_LABEL, STAGE_EMOJI, EMOJI, stageForXp } from '../shared/penguin.js'

// ---------------------------------------------------------------- utils
const $ = (s, r = document) => r.querySelector(s)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const params = new URLSearchParams(location.search)
const MOCK = params.get('mock')
const vibrate = (p) => {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
  try { navigator.vibrate?.(p) } catch {}
}
const store = {
  get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch {} },
}
document.head.append(Object.assign(document.createElement('style'), { textContent: penguinCSS }))

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('')
}
let myId = store.get('pp.id')
if (!myId) { myId = uuid(); store.set('pp.id', myId) }


const peng = (o, cls = '') => `<div class="peng ${cls}">${penguinSVG(o)}</div>`
const article = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a')
const PALETTE = ['#2ee6c5', '#8f6bff', '#ff9f1c', '#ff5d8f', '#ffd23f', '#3fa7ff', '#ffffff']

// ---------------------------------------------------------------- snow
{
  const snow = $('#snow')
  let h = ''
  for (let i = 0; i < (reduced ? 0 : 26); i++) {
    const s = 2 + Math.random() * 3.5
    h += `<i style="left:${Math.random() * 100}%;--s:${s}px;--o:${0.25 + Math.random() * 0.5};--d:${9 + Math.random() * 10}s;--dl:${-Math.random() * 18}s;--dx:${(Math.random() - 0.5) * 60}px"></i>`
  }
  snow.innerHTML = h
}

// ---------------------------------------------------------------- audio
let ac = null
function warmAudio() {
  if (!ac) {
    try { ac = new (window.AudioContext || window.webkitAudioContext)() } catch { return }
  }
  if (ac.state === 'suspended') ac.resume()
}
addEventListener('pointerdown', warmAudio, { passive: true })
function tone(freq, { at = 0, dur = 0.5, type = 'sine', vol = 0.18, slide = 0 } = {}) {
  if (!ac || ac.state !== 'running') return
  const t = ac.currentTime + at
  const o = ac.createOscillator()
  const g = ac.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(ac.destination)
  o.start(t)
  o.stop(t + dur + 0.05)
}
const jit = () => 1 + (Math.random() - 0.5) * 0.02
const sfx = {
  tap: (i) => tone(520 + i * 60, { dur: 0.09, type: 'triangle', vol: 0.08 }),
  match: () => { const k = jit(); tone(587 * k, { dur: 0.25, type: 'triangle' }); tone(880 * k, { at: 0.12, dur: 0.4, type: 'triangle' }) },
  error: () => { tone(180, { dur: 0.22, type: 'square', vol: 0.06, slide: 0.7 }); tone(150, { at: 0.12, dur: 0.25, type: 'square', vol: 0.05, slide: 0.7 }) },
  whoosh: () => tone(220, { dur: 0.6, type: 'sawtooth', vol: 0.03, slide: 3 }),
  chime: (big) => {
    const k = jit()
    const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [659.25, 987.77]
    notes.forEach((f, i) => {
      tone(f * k, { at: i * 0.085, dur: 0.9, type: 'triangle', vol: 0.14 })
      tone(f * 2 * k, { at: i * 0.085 + 0.01, dur: 0.5, type: 'sine', vol: 0.05 })
    })
    if (big) tone(261.63 * k, { at: 0, dur: 1.4, type: 'sine', vol: 0.12 })
  },
}

// ---------------------------------------------------------------- connection
let ws = null
let retry = 0
let you = null
let connected = false
let offlineTimer = null

function setOnline(on) {
  connected = on
  clearTimeout(offlineTimer)
  if (on) document.body.classList.remove('offline')
  else offlineTimer = setTimeout(() => document.body.classList.add('offline'), 1200)
}

function send(msg) {
  if (MOCK) return mockSend(msg)
  if (ws && ws.readyState === 1) { ws.send(JSON.stringify(msg)); return true }
  return false
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  try {
    ws = new WebSocket(`${proto}//${location.host}/ws?room=main&role=player&id=${encodeURIComponent(myId)}`)
  } catch { return scheduleReconnect() }
  ws.onopen = () => {
    retry = 0
    autoJoinSent = false
    setOnline(true)
  }
  ws.onmessage = (e) => {
    let m
    try { m = JSON.parse(e.data) } catch { return }
    if (m.type === 'reset') onReset()
    else if (m.type === 'you') onYou(m)
  }
  ws.onclose = () => { setOnline(false); scheduleReconnect() }
  ws.onerror = () => { try { ws.close() } catch {} }
}
let reconnectTimer = null
function scheduleReconnect() {
  clearTimeout(reconnectTimer)
  const delay = Math.min(5000, 400 * 1.6 ** retry++) * (0.8 + Math.random() * 0.4)
  reconnectTimer = setTimeout(connect, delay)
}
document.addEventListener('visibilitychange', () => {
  if (!MOCK && document.visibilityState === 'visible' && (!ws || ws.readyState > 1)) { retry = 0; clearTimeout(reconnectTimer); connect() }
})

// ---------------------------------------------------------------- state → view
let currentKey = null
let viewEl = null
let autoJoinSent = false

function onYou(m) {
  you = m
  if (m.me?.name && m.status !== 'unjoined') { store.set('pp.name', m.me.name); store.set('pp.joined', '1') }
  // plain reconnect where the server forgot us (e.g. restart): rejoin with the stored name
  if (m.status === 'unjoined' && store.get('pp.joined') && store.get('pp.name') && !autoJoinSent) {
    autoJoinSent = true
    send({ type: 'join', name: store.get('pp.name') })
  }
  if (m.status !== 'quest') closeCamera()
  if (m.event?.kind === 'error') onError(m.event.message)
  render()
  if (m.event?.kind === 'completed') { closeCamera(); celebrate(m.event) }
}

function onReset() {
  store.set('pp.joined', '')
  autoJoinSent = true
  closeCamera()
  dismissCelebration()
}

function keyFor(y) {
  if (!y) return 'boot'
  if (y.status === 'quest' && y.group) return `quest:${y.group.id}:${y.group.members.map((m) => m.id).join(',')}`
  return y.status
}

function render() {
  const key = keyFor(you)
  document.body.dataset.status = you?.status || 'boot'
  flood()
  if (key !== currentKey) {
    const prevKey = currentKey
    currentKey = key
    swap(VIEWS[key.split(':')[0]]?.(you) ?? VIEWS.boot())
    const newGroup = key.startsWith('quest:') && prevKey?.split(':')[1] !== key.split(':')[1]
    if (key.startsWith('quest:')) { sfx.match(); vibrate(newGroup ? [70, 50, 70] : 40) }
  }
  tick()
}

function swap(html) {
  const stage = $('#stage')
  if (viewEl) {
    const old = viewEl
    old.classList.add('leaving')
    setTimeout(() => old.remove(), 200)
  }
  viewEl = document.createElement('section')
  viewEl.className = 'view'
  viewEl.innerHTML = html
  const first = viewEl.firstElementChild
  if (first?.dataset.cls) viewEl.className += ' ' + first.dataset.cls
  stage.append(viewEl)
}

function flood() {
  const g = you?.status === 'quest' ? you.group : null
  const body = document.body
  if (g) {
    body.style.setProperty('--g', g.color)
    const light = luminance(g.color) > 0.6
    body.style.setProperty('--on-g', light ? '#101a3d' : '#fff')
    body.style.setProperty('--on-g-soft', light ? 'rgba(16,26,61,.7)' : 'rgba(255,255,255,.82)')
    $('#flood .flood-emoji').textContent = g.emoji
    $('meta[name=theme-color]').content = g.color
  } else {
    $('meta[name=theme-color]').content = '#0b1433'
  }
  body.classList.toggle('flooded', !!g)
}
function luminance(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16) || 0
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const timer = (y) => (y.endsAt ? `<div class="timer" data-timer><span data-time>${fmt(y.endsAt - Date.now())}</span></div>` : '')
const joinNames = (names) => (names.length > 1 ? names.slice(0, -1).join(', ') + ' & ' + names.at(-1) : names[0] || 'your partner')
const mini = (m, size = 44) => peng({ stage: m.stage, color: m.color, accessory: m.accessory, size, id: m.id, mood: 'happy' })

// ---------------------------------------------------------------- views
const VIEWS = {
  boot: () => `<div data-cls="v-boot center st">
      ${peng({ stage: 'egg', color: '#2ee6c5', accessory: 'scarf', size: 150, id: 'boot' }, 'peng-hero')}
      <p><span class="dots"><i>.</i><i>.</i><i>.</i></span></p></div>`,

  unjoined: (y) => {
    const me = y.me || {}
    const name = store.get('pp.name') || ''
    return `<div data-cls="v-join center st" style="display:contents"></div>
      <div class="grow"></div>
      <h1 class="title" style="--i:0">Ice<span>breakers</span></h1>
      <div style="--i:1;position:relative">${peng({ stage: 'egg', color: me.color || '#2ee6c5', accessory: me.accessory || 'scarf', size: 200, id: myId }, 'peng-hero')}<div class="ice"></div></div>
      <form class="join-form" style="--i:2" data-join>
        <input id="name" class="field" name="name" maxlength="16" autocomplete="off" autocapitalize="words" enterkeyhint="go" placeholder="Your first name" aria-label="Your first name" value="${esc(name)}" required />
        <button class="btn btn-primary" type="submit">Join</button>
      </form>
      <div class="grow"></div>`
  },

  lobby: (y) => {
    const me = y.me
    return `<div data-cls="v-lobby center st" style="display:contents"></div>
      <div class="grow"></div>
      <h1 class="title" style="--i:0">You're in!</h1>
      <div style="--i:1;position:relative" data-me-peng>${peng({ stage: me.stage, color: me.color, accessory: me.accessory, size: 220, id: me.id, mood: 'happy' }, 'peng-hero')}<div class="ice"></div></div>
      <div style="--i:2"><span class="namechip"><span class="dot" style="--c:${esc(me.color)}"></span>${esc(me.name)}</span></div>
      <div class="grow"></div>`
  },

  waiting: (y) => {
    const me = y.me
    return `<div data-cls="v-wait center st" style="display:contents"></div>
      <div class="topbar">${timer(y)}</div>
      <div class="grow"></div>
      <div class="searching" style="--i:1"><div class="radar"><i></i><i></i><i></i></div>
        <div class="pp-waddle" data-me-peng>${peng({ stage: me.stage, color: me.color, accessory: me.accessory, size: 200, id: me.id }, 'peng-hero')}</div></div>
      <h2 style="--i:2;margin-top:20px">Finding someone<span class="dots"><i>.</i><i>.</i><i>.</i></span></h2>
      <div class="grow"></div>`
  },

  quest: (y) => {
    const g = y.group
    const others = g.members.filter((m) => m.id !== y.me.id)
    const nameStr = esc(joinNames(others.map((m) => m.name)))
    return `<div data-cls="v-quest st" style="display:contents"></div>
      <div class="topbar" style="--i:0">${timer(y)}</div>
      <div class="grow"></div>
      <div class="find" style="--i:1">
        <div class="eyebrow">Find</div>
        <div class="find-name ${nameStr.length > 14 ? 'long' : ''}">${nameStr}</div>
        <div class="find-pengs">${others.map((m) => `<div class="fp">${mini(m, 78)}<span>${esc(m.name)}</span></div>`).join('')}</div>
      </div>
      <div class="card quest-card" style="--i:2">
        <div class="eyebrow">Icebreaker ${g.emoji}</div>
        <div class="quest-text">${esc(g.quest)}</div>
      </div>
      <div class="grow"></div>
      <button class="btn btn-snap" style="--i:3" data-act="snap">📸 Snap your partner</button>
      <input type="file" accept="image/*" capture="environment" data-file hidden />
      <div class="skip-row" style="--i:4"><button class="skip" data-act="skip" data-skip disabled>Skip</button></div>`
  },

  ended: (y) => {
    const me = y.me
    const hist = [...(me.history || [])].reverse()
    const n = hist.length
    return `<div data-cls="v-ended st" style="display:contents"></div>
      <div class="end-head" style="--i:0">
        ${peng({ stage: me.stage, color: me.color, accessory: me.accessory, size: 120, id: me.id, mood: 'happy' }, 'peng-hero')}
        <div><div class="eyebrow">${esc(me.name)} the</div><div class="final-stage">${STAGE_LABEL[me.stage]} ${STAGE_EMOJI[me.stage]}</div>
        <div class="end-count">${n} icebreaker${n === 1 ? '' : 's'}</div></div>
      </div>
      <div class="hist">${n ? hist.map((h, i) => `<article class="hcard" style="--i:${i + 1}">
          <img src="${esc(h.photo)}" alt="" loading="lazy" />
          <div class="hmeta"><div class="hwho">${h.partners.map((p) => mini(p, 36)).join('')}<b>${esc(joinNames(h.partners.map((p) => p.name)))}</b></div>
          <div class="hq">${esc(h.question)}</div></div>
        </article>`).join('') : '<p class="lead center" style="--i:1;margin-top:30px">Next time, go say hi 👋</p>'}</div>`
  },
}

function tick() {
  if (!viewEl || !you) return
  const t = viewEl.querySelector('[data-timer]')
  if (t && you.endsAt) {
    const left = you.endsAt - Date.now()
    t.querySelector('[data-time]').textContent = fmt(left)
    t.classList.toggle('low', left < 15000)
  }
  const sk = viewEl.querySelector('[data-skip]')
  if (sk) {
    const at = you.canSkipAt
    const wait = at ? at - Date.now() : null
    const ready = at != null && wait <= 0
    sk.disabled = !ready
    sk.textContent = ready ? 'Skip →' : at ? `Skip in ${Math.ceil(wait / 1000)}s` : 'Skip'
  }
}
setInterval(tick, 250)

// ---------------------------------------------------------------- interactions
$('#stage').addEventListener('submit', (e) => {
  const f = e.target.closest('[data-join]')
  if (!f) return
  e.preventDefault()
  const name = f.name.value.trim().slice(0, 16)
  if (!name) { f.name.focus(); return }
  store.set('pp.name', name)
  f.name.blur()
  const btn = f.querySelector('button')
  btn.disabled = true
  btn.textContent = 'Joining…'
  vibrate(20)
  autoJoinSent = true
  if (!send({ type: 'join', name })) toast('Still connecting — hang tight 🐧')
  setTimeout(() => { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Join' } }, 4000)
})

$('#stage').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b || b.disabled) return
  const act = b.dataset.act
  if (act === 'snap') openCamera()
  else if (act === 'skip') {
    b.disabled = true
    send({ type: 'skip' })
  }
})
$('#stage').addEventListener('change', (e) => {
  const inp = e.target.closest('[data-file]')
  if (!inp?.files?.[0]) return
  const file = inp.files[0]
  inp.value = ''
  const img = new Image()
  img.onload = () => { URL.revokeObjectURL(img.src); showCamera(); preview(encode(img, img.naturalWidth, img.naturalHeight)) }
  img.onerror = () => toast('Couldn\u2019t read that photo', true)
  img.src = URL.createObjectURL(file)
})
$('#cel').addEventListener('click', (e) => { if (e.target.closest('[data-act=dismiss]')) dismissCelebration() })

// ---------------------------------------------------------------- camera
const cam = { stream: null, facing: 'environment', data: null, autoTimer: null, sending: false }
function camEl() {
  let el = $('#cam')
  if (!el) {
    el = document.createElement('div')
    el.id = 'cam'
    el.innerHTML = `<video playsinline muted autoplay></video><img class="cam-shot" alt="" />
      <div class="cam-top"><button class="cam-round" data-cam="close" aria-label="Close">✕</button><div class="cam-q" data-camq></div></div>
      <div class="cam-bar cam-live"><span class="cam-side"></span><button class="shutter" data-cam="shoot" aria-label="Take photo"><i></i></button><button class="cam-round" data-cam="flip" aria-label="Flip camera">🔄</button></div>
      <div class="cam-bar cam-review"><button class="btn btn-ghost" data-cam="retake">Retake</button><button class="btn btn-primary cam-send" data-cam="send"><i class="cam-prog"></i><span>Send ✓</span></button></div>
      <div class="cam-sending">Sending…</div>`
    document.body.append(el)
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cam]')
      if (!b) return
      const a = b.dataset.cam
      if (a === 'close') closeCamera()
      else if (a === 'flip') { cam.facing = cam.facing === 'environment' ? 'user' : 'environment'; startStream() }
      else if (a === 'shoot') shoot()
      else if (a === 'retake') { clearTimeout(cam.autoTimer); el.dataset.mode = 'live'; if (!cam.stream) startStream() }
      else if (a === 'send') sendPhoto()
    })
  }
  return el
}
function showCamera() {
  const el = camEl()
  el.querySelector('[data-camq]').textContent = you?.group?.quest || ''
  el.dataset.mode = 'live'
  el.classList.add('open')
}
async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) return fileFallback()
  showCamera()
  if (!(await startStream())) { closeCamera(); fileFallback() }
}
function fileFallback() { viewEl?.querySelector('[data-file]')?.click() }
async function startStream() {
  stopStream()
  const el = camEl()
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: cam.facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
  } catch { return false }
  if (!el.classList.contains('open')) { stopStream(); return false }
  const v = el.querySelector('video')
  v.srcObject = cam.stream
  v.classList.toggle('mirror', cam.facing === 'user')
  try { await v.play() } catch {}
  return true
}
function stopStream() {
  cam.stream?.getTracks().forEach((t) => t.stop())
  cam.stream = null
}
function closeCamera() {
  clearTimeout(cam.autoTimer)
  stopStream()
  cam.sending = false
  const el = $('#cam')
  if (el) { el.classList.remove('open'); el.querySelector('video').srcObject = null }
}
function encode(src, w, h, mirror = false) {
  const scale = Math.min(1, 480 / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * scale)
  c.height = Math.round(h * scale)
  const ctx = c.getContext('2d')
  if (mirror) { ctx.translate(c.width, 0); ctx.scale(-1, 1) }
  ctx.drawImage(src, 0, 0, c.width, c.height)
  let data = c.toDataURL('image/jpeg', 0.7)
  if (data.length > 190_000) data = c.toDataURL('image/jpeg', 0.5)
  return data
}
function shoot() {
  const v = camEl().querySelector('video')
  if (!v.videoWidth) return
  sfx.tap(3)
  vibrate(15)
  const data = encode(v, v.videoWidth, v.videoHeight, cam.facing === 'user')
  stopStream()
  preview(data)
}
function preview(data) {
  const el = camEl()
  cam.data = data
  el.querySelector('.cam-shot').src = data
  el.dataset.mode = 'review'
  const prog = el.querySelector('.cam-prog')
  prog.classList.remove('run'); void prog.offsetWidth; prog.classList.add('run')
  clearTimeout(cam.autoTimer)
  cam.autoTimer = setTimeout(sendPhoto, 1500)
}
function sendPhoto() {
  clearTimeout(cam.autoTimer)
  if (!cam.data || cam.sending) return
  cam.sending = true
  camEl().dataset.mode = 'sending'
  if (!send({ type: 'photo', data: cam.data })) { cam.sending = false; camEl().dataset.mode = 'review'; toast('Not connected — try again', true) }
  setTimeout(() => { if (cam.sending) { cam.sending = false; if ($('#cam')?.dataset.mode === 'sending') $('#cam').dataset.mode = 'review' } }, 8000)
}

function onError(message) {
  sfx.error()
  vibrate([60, 40, 60])
  if (cam.sending) { cam.sending = false; closeCamera() }
  toast(message || 'Hmm, that didn\u2019t work', true)
}

let toastTimer = null
function toast(text, err = false) {
  const t = $('#toast')
  t.textContent = text
  t.classList.toggle('err', err)
  t.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400)
}

// ---------------------------------------------------------------- celebration
let celTimer = null
let confettiStop = null
function celebrate(ev) {
  const me = you.me
  const big = !!ev.leveledUp
  const newStage = ev.newStage || me.stage
  const oldStage = STAGES[Math.max(0, STAGES.indexOf(newStage) - 1)]
  const label = STAGE_LABEL[newStage]
  const sparks = Array.from({ length: big ? 14 : 8 }, (_, i) => {
    const a = (i / (big ? 14 : 8)) * Math.PI * 2 + Math.random() * 0.3
    const r = 110 + Math.random() * 60
    return `<i class="spark" style="--x:${Math.cos(a) * r}px;--y:${Math.sin(a) * r}px;--c:${PALETTE[i % PALETTE.length]};--dl:${big ? 0.35 : 0.1}s"></i>`
  }).join('')
  const pOpts = { color: me.color, accessory: me.accessory, size: 240, id: me.id }
  $('#cel').innerHTML = `<div class="cel ${big ? '' : 'small'}" data-act="dismiss">
      <div class="rays"></div><canvas></canvas>
      <div class="cel-top">${big ? 'LEVEL UP!' : 'Ice broken!'}</div>
      <div class="cel-stagewrap">
        ${big ? `<div class="cel-old">${penguinSVG({ ...pOpts, stage: oldStage })}</div><div class="flash"></div>` : ''}
        <div class="cel-new">${penguinSVG({ ...pOpts, stage: newStage, mood: 'happy' })}</div>
        ${sparks}
      </div>
      <div class="cel-msg">${big ? `You're now ${article(label)} <b>${label}</b> ${STAGE_EMOJI[newStage]}` : '+1 🧊'}</div>
    </div>`
  const cel = $('#cel .cel')
  if (big) {
    sfx.whoosh()
    vibrate([30, 60, 30, 60, 30, 120, 200])
    setTimeout(() => sfx.chime(true), 350)
  } else {
    sfx.chime(false)
    vibrate([40, 50, 90])
  }
  confettiStop?.()
  confettiStop = confetti(cel.querySelector('canvas'), big ? 140 : 60, big ? 350 : 80)
  clearTimeout(celTimer)
  celTimer = setTimeout(dismissCelebration, big ? 1600 : 1200)
}
function dismissCelebration() {
  clearTimeout(celTimer)
  const cel = $('#cel .cel')
  if (!cel || cel.classList.contains('out')) return
  cel.classList.add('out')
  setTimeout(() => { if (cel.isConnected) { confettiStop?.(); $('#cel').innerHTML = '' } }, 360)
}

function confetti(canvas, count, delay) {
  if (reduced) return () => {}
  const dpr = Math.min(2, devicePixelRatio || 1)
  const W = (canvas.width = innerWidth * dpr)
  const H = (canvas.height = innerHeight * dpr)
  const ctx = canvas.getContext('2d')
  const parts = Array.from({ length: count }, () => ({
    x: W / 2 + (Math.random() - 0.5) * 40 * dpr,
    y: H * 0.42,
    vx: (Math.random() - 0.5) * 22 * dpr,
    vy: (-10 - Math.random() * 16) * dpr,
    w: (6 + Math.random() * 7) * dpr,
    h: (9 + Math.random() * 9) * dpr,
    r: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.4,
    c: PALETTE[(Math.random() * PALETTE.length) | 0],
  }))
  let raf = 0
  let start = 0
  const step = (t) => {
    if (!start) start = t
    ctx.clearRect(0, 0, W, H)
    if (t - start > delay) {
      for (const p of parts) {
        p.vy += 0.55 * dpr
        p.vx *= 0.985
        p.vy *= 0.985
        p.x += p.vx
        p.y += p.vy
        p.r += p.vr
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.r)
        ctx.scale(1, Math.cos(p.r * 2))
        ctx.fillStyle = p.c
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        ctx.restore()
      }
    }
    if (t - start < 1800) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
  return () => cancelAnimationFrame(raf)
}

// ---------------------------------------------------------------- mock harness (?mock=…)
let mockState = null
function mockPhoto(hue, label) {
  const c = document.createElement('canvas')
  c.width = 480; c.height = 360
  const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, 480, 360)
  g.addColorStop(0, `hsl(${hue} 80% 62%)`); g.addColorStop(1, `hsl(${(hue + 50) % 360} 75% 45%)`)
  x.fillStyle = g; x.fillRect(0, 0, 480, 360)
  x.font = '140px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'
  x.fillText(label, 240, 180)
  return c.toDataURL('image/jpeg', 0.7)
}
const MOCK_PEOPLE = [
  { id: 'p2', name: 'Sam', color: '#2ec4b6', accessory: 'beanie', stage: 'cracked' },
  { id: 'p3', name: 'Priya', color: '#ffbf3c', accessory: 'flower', stage: 'fluffy' },
  { id: 'p4', name: 'Jordan', color: '#748ffc', accessory: 'glasses', stage: 'chick' },
  { id: 'p5', name: 'Mei', color: '#f783ac', accessory: 'headphones', stage: 'emperor' },
]
function mockHistory() {
  const qs = ["Is a taco a sandwich? Settle it.", 'Which fruit has the worst personality?', 'What do pigeons gossip about?', 'Penguins unionise. What are their demands?']
  return [[0], [1, 2], [3], [2]].map((ix, i) => ({ at: Date.now() - (4 - i) * 20000, question: qs[i], photo: mockPhoto(i * 80, ['🤳', '😄', '🧊', '🌮'][i]), partners: ix.map((k) => MOCK_PEOPLE[k]) }))
}
function mockMe(over = {}) {
  return { id: myId, name: 'Abdul', xp: 2, stage: 'chick', color: '#ff5d8f', accessory: 'scarf', groupId: null, online: true, bot: false, questsDone: 2, partnersMet: ['Sam', 'Priya'], history: [], ...over }
}
function mockGroup(n = 2) {
  const others = MOCK_PEOPLE.slice(0, n - 1)
  const me = mockState?.me || mockMe()
  return {
    id: 'g' + Math.random().toString(36).slice(2, 6), memberIds: [me.id, ...others.map((o) => o.id)],
    quest: n > 2 ? 'Penguins unionise. What are their demands?' : 'Which fruit has the worst personality?',
    tier: n > 2 ? 3 : 2, color: ['#8f6bff', '#ff5d8f', '#13b3a0', '#ff8a1c', '#3f7dff'][(Math.random() * 5) | 0], emoji: EMOJI[1 + ((Math.random() * 7) | 0)],
    createdAt: Date.now(),
    members: [{ id: me.id, name: me.name, color: me.color, accessory: me.accessory, stage: me.stage }, ...others],
  }
}
function mockInit(kind) {
  const base = { type: 'you', phase: 'quests', endsAt: Date.now() + 71000, me: mockMe(), status: 'waiting', group: null, canSkipAt: null }
  switch (kind) {
    case 'boot': return null
    case 'unjoined': return { ...base, phase: 'lobby', endsAt: null, status: 'unjoined', me: mockMe({ name: '', xp: 0, stage: 'egg', color: '#2ee6c5', accessory: 'scarf', questsDone: 0, partnersMet: [] }) }
    case 'lobby': return { ...base, phase: 'lobby', endsAt: null, status: 'lobby', me: mockMe({ xp: 0, stage: 'egg', color: '#2ee6c5', accessory: 'beanie', questsDone: 0, partnersMet: [] }) }
    case 'waiting': return base
    case 'quest': case 'trio': case 'yellow': case 'camera': {
      mockState = base
      const g = mockGroup(kind === 'trio' ? 3 : 2)
      if (kind === 'yellow') g.color = '#ffd23f'
      if (kind === 'camera') setTimeout(openCamera, 600)
      return { ...base, status: 'quest', group: g, canSkipAt: Date.now() + (kind === 'trio' ? -1 : 6000) }
    }
    case 'levelup': return { ...base, event: { kind: 'completed', xpGained: 1, leveledUp: true, newStage: 'chick', quest: 'What do pigeons gossip about?' } }
    case 'emperor': return { ...base, me: mockMe({ xp: 5, stage: 'emperor', questsDone: 5 }), event: { kind: 'completed', xpGained: 1, leveledUp: true, newStage: 'emperor', quest: 'Is cereal a soup?' } }
    case 'xp': return { ...base, me: mockMe({ xp: 4, stage: 'fluffy', questsDone: 4 }), event: { kind: 'completed', xpGained: 1, leveledUp: false, newStage: 'fluffy', quest: 'Is cereal a soup?' } }
    case 'ended': return { ...base, phase: 'finale', endsAt: null, status: 'ended', me: mockMe({ xp: 4, stage: 'fluffy', questsDone: 4, history: mockHistory() }) }
    case 'offline': setOnline(false); return base
    default: return base
  }
}
function mockPush(patch) {
  mockState = { ...mockState, ...patch }
  const { event, ...rest } = mockState
  onYou(mockState)
  mockState = rest
}
function mockSend(msg) {
  if (msg.type === 'join') setTimeout(() => mockPush({ status: 'lobby', phase: 'lobby', me: { ...mockState.me, name: msg.name } }), 400)
  if (msg.type === 'photo') {
    setTimeout(() => {
      if (mockState.status !== 'quest') return
      const xp = mockState.me.xp + 1
      const stage = stageForXp(xp)
      const leveled = stage !== mockState.me.stage
      const others = mockState.group.members.filter((m) => m.id !== myId)
      const q = mockState.group.quest
      const history = [...(mockState.me.history || []), { at: Date.now(), question: q, photo: msg.data, partners: others }]
      mockPush({ status: 'waiting', group: null, canSkipAt: null, me: { ...mockState.me, xp, stage, questsDone: mockState.me.questsDone + 1, history }, event: { kind: 'completed', xpGained: 1, leveledUp: leveled, newStage: stage, quest: q } })
      setTimeout(() => mockPush({ status: 'quest', group: mockGroup(2), canSkipAt: Date.now() + 5000 }), 3000)
    }, 400)
  }
  if (msg.type === 'skip') setTimeout(() => { mockPush({ status: 'waiting', group: null, canSkipAt: null }); setTimeout(() => mockPush({ status: 'quest', group: mockGroup(2), canSkipAt: Date.now() + 5000 }), 2000) }, 300)
  return true
}

// ---------------------------------------------------------------- boot
if (MOCK) {
  render()
  const init = mockInit(MOCK)
  if (init) setTimeout(() => { mockState = init; mockPush({}) }, 250)
} else {
  render()
  connect()
}
