import { penguinSVG, penguinCSS, STAGES, STAGE_LABEL, STAGE_EMOJI, EMOJI, stageForXp, nextStage } from '../shared/penguin.js'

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

function parseClaim(s) {
  if (!s) return null
  const c = s.split('-').map(Number)
  return c.length === 3 && c.every((n) => Number.isInteger(n) && n >= 0 && n < EMOJI.length) ? c : null
}
let pendingClaim = parseClaim(params.get('claim'))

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
    setOnline(true)
    const name = store.get('pp.name')
    if (name) send({ type: 'join', name })
  }
  ws.onmessage = (e) => {
    let m
    try { m = JSON.parse(e.data) } catch { return }
    if (m.type === 'you') onYou(m)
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
let entered = []
let submitting = false
let qrOpen = false
let currentKey = null
let viewEl = null
let tipIdx = 0
let lastGroupId = null

function onYou(m) {
  const prev = you
  you = m
  if (m.me?.name && m.status !== 'unjoined') store.set('pp.name', m.me.name)
  // auto re-join if the server forgot us but we have a name
  if (m.status === 'unjoined' && store.get('pp.name') && !prev) send({ type: 'join', name: store.get('pp.name') })

  if (m.event?.kind === 'error') onError(m.event.message)
  render()
  if (m.event?.kind === 'completed') celebrate(m.event)

  if (pendingClaim && m.status !== 'unjoined') {
    const code = pendingClaim
    pendingClaim = null
    history.replaceState(null, '', location.pathname + (MOCK ? `?mock=${MOCK}` : ''))
    if (m.status === 'quest') { entered = code.slice(); submitting = true; update() }
    send({ type: 'complete', code })
    toast(`Checking ${code.map((i) => EMOJI[i]).join('')}…`)
  }
}

function keyFor(y) {
  if (!y) return 'boot'
  if (y.status === 'quest' && y.group) return 'quest:' + y.group.id
  return y.status
}

function render() {
  const key = keyFor(you)
  document.body.dataset.status = you?.status || 'boot'
  flood()
  if (key !== currentKey) {
    const prevKey = currentKey
    currentKey = key
    entered = []
    submitting = false
    qrOpen = false
    swap(VIEWS[key.split(':')[0]]?.(you) ?? VIEWS.boot())
    if (key.startsWith('quest:') && prevKey !== key) { sfx.match(); vibrate([70, 50, 70]) }
  }
  update()
}

function swap(html) {
  const stage = $('#stage')
  if (viewEl) {
    const old = viewEl
    old.classList.add('leaving')
    setTimeout(() => old.remove(), 280)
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

// ---------------------------------------------------------------- pieces
function hud(y) {
  return `<div class="hud" data-hud>${hudInner(y)}</div>`
}
function hudInner(y) {
  const me = y.me
  const { stage, next, from, need } = nextStage(me.xp)
  const pct = next ? ((me.xp - from) / (need - from)) * 100 : 100
  const right = next ? `<small>${me.xp - from}/${need - from} → ${STAGE_LABEL[next]}</small>` : `<small>max level 👑</small>`
  return `<div class="hud-me">${peng({ stage, color: me.color, accessory: me.accessory, size: 40, id: me.id })}
      <div class="hud-meta"><div class="hud-stage"><span>${STAGE_LABEL[stage]}</span>${right}</div>
      <div class="xpbar ${next ? '' : 'max'}"><i style="--p:${pct}%"></i></div></div></div>
    ${y.endsAt ? `<div class="timer" data-timer><span class="timer-ring"></span><span data-time>${fmt(y.endsAt - Date.now())}</span></div>` : ''}`
}
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

const TIPS = [
  'Every finished quest = <b>+1 XP</b> for everyone in it',
  'Hatch → Chick → Fluffball → <b>Emperor 👑</b> at 5 XP',
  'Meet someone new each time — the big screen draws your connections ✨',
  'Tip: type your partner\'s 3 emojis to finish a quest',
]

// ---------------------------------------------------------------- views
const VIEWS = {
  boot: () => `<div data-cls="v-boot center st">
      ${peng({ stage: 'egg', color: '#2ee6c5', accessory: 'scarf', size: 150, id: 'boot' }, 'peng-hero')}
      <p>Waddling over to the party<span class="dots"><i>.</i><i>.</i><i>.</i></span></p></div>`,

  unjoined: (y) => {
    const me = y.me || {}
    const name = store.get('pp.name') || ''
    return `<div data-cls="v-join center st" style="display:contents"></div>
      <div class="grow"></div>
      <h1 class="title" style="--i:0">Penguin<span>Party</span></h1>
      <p class="join-tag" style="--i:1">Meet people. Do side quests. Level up. 🐧</p>
      <div style="--i:2;position:relative">${peng({ stage: 'egg', color: me.color || '#2ee6c5', accessory: me.accessory || 'scarf', size: 210, id: myId }, 'peng-hero')}<div class="ice"></div></div>
      <form class="join-form" style="--i:3" data-join>
        <label for="name">What should we call your penguin?</label>
        <input id="name" class="field" name="name" maxlength="16" autocomplete="off" autocapitalize="words" enterkeyhint="go" placeholder="Your first name" value="${esc(name)}" required />
        <button class="btn btn-primary" type="submit">Hatch my egg 🥚</button>
      </form>
      <div class="grow"></div>`
  },

  lobby: (y) => {
    const me = y.me
    return `<div data-cls="v-lobby center st" style="display:contents"></div>
      <div class="grow"></div>
      <p class="eyebrow" style="--i:0">You're in!</p>
      <h2 style="--i:1;margin-top:6px">Welcome to the colony</h2>
      <div style="--i:2;position:relative" data-me-peng>${peng({ stage: me.stage, color: me.color, accessory: me.accessory, size: 200, id: me.id, mood: 'happy' }, 'peng-hero')}<div class="ice"></div></div>
      <div style="--i:3"><span class="namechip"><span class="dot" style="--c:${esc(me.color)}"></span>${esc(me.name)}</span></div>
      <p class="fine" style="--i:4;margin-top:8px">Your egg comes with a ${esc(me.accessory || 'scarf')} 💅</p>
      <div class="grow"></div>
      <div class="watch" style="--i:5"><span class="big-emoji">👀</span><span><b>Watch the big screen</b> — the game starts soon. Find your egg up there!</span></div>
      <div class="steps" style="--i:6">
        <div class="step"><span class="n">🎨</span>Your screen turns a colour — find the person with the same one</div>
        <div class="step"><span class="n">💬</span>Do the side quest together</div>
        <div class="step"><span class="n">🔑</span>Type their 3-emoji code to level up</div>
      </div>`
  },

  waiting: (y) => {
    const me = y.me
    return `<div data-cls="v-wait st" style="display:contents"></div>
      ${hud(y)}
      <div class="grow"></div>
      <div class="searching" style="--i:1"><div class="radar"><i></i><i></i><i></i></div>
        <div class="pp-waddle" data-me-peng>${peng({ stage: me.stage, color: me.color, accessory: me.accessory, size: 190, id: me.id }, 'peng-hero')}</div></div>
      <h2 class="center" style="--i:2;text-align:center;margin-top:16px">Finding you a partner<span class="dots"><i>.</i><i>.</i><i>.</i></span></h2>
      <p class="lead" style="--i:3;text-align:center;margin-top:8px">Stay close to the crowd 🐧</p>
      <div class="tipcard" style="--i:4" data-tip><span>${TIPS[tipIdx % TIPS.length]}</span></div>
      <div class="stats" style="--i:5" data-stats>${statsInner(me)}</div>
      <div class="grow"></div>`
  },

  quest: (y) => {
    const g = y.group
    const others = g.members.filter((m) => m.id !== y.me.id)
    const names = others.map((m) => esc(m.name))
    const nameStr = names.length > 1 ? names.slice(0, -1).join(', ') + ' & ' + names.at(-1) : names[0] || 'your partner'
    const stars = '★'.repeat(g.tier) + '☆'.repeat(3 - g.tier)
    return `<div data-cls="v-quest st" style="display:contents"></div>
      ${hud(y)}
      <div class="find" style="--i:1">
        <div class="find-pengs">${others.map((m) => peng({ stage: m.stage, color: m.color, accessory: m.accessory, size: 84, id: m.id, mood: 'happy' })).join('')}</div>
        <div class="find-text"><div class="eyebrow">Find ${g.emoji}</div><div class="find-name ${nameStr.length > 14 ? 'long' : ''}">${nameStr}</div></div>
      </div>
      <div class="holdup" style="--i:2"><span class="phone">📱</span><span>Hold your phone up! ${others.length > 1 ? 'They have' : 'They have'} this colour + ${g.emoji} too</span></div>
      <div class="card quest-card" style="--i:3">
        <div class="eyebrow"><span>Side quest</span><span class="tier">${stars}</span></div>
        <div class="quest-text">${esc(g.quest)}</div>
      </div>
      <div class="card code-card" style="--i:4">
        <div class="code-row">
          <div><div class="code-label">Your code</div></div>
          <div class="mycode">${(y.me.code || []).map((i) => `<span>${EMOJI[i]}</span>`).join('')}</div>
          <button class="qr-toggle" data-act="qr" aria-expanded="false">QR</button>
        </div>
        <div class="qr" data-qr></div>
        <div class="divider"></div>
        <div class="enter-head">
          <div class="code-label">Enter ${others.length > 1 ? 'a partner\u2019s' : 'their'} code</div>
        </div>
        <div class="enter-head">
          <div class="slots" data-slots></div>
          <button class="back" data-act="back" aria-label="Delete"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="M17 9l-6 6M11 9l6 6"/></svg></button>
        </div>
        <div class="keypad">${EMOJI.map((e, i) => `<button class="key" data-act="key" data-i="${i}" aria-label="${e}">${e}</button>`).join('')}</div>
      </div>
      <div class="skip-row" style="--i:5"><button class="skip" data-act="skip" data-skip disabled>Skip</button></div>`
  },

  ended: (y) => {
    const me = y.me
    const met = [...new Set(me.partnersMet || [])]
    return `<div data-cls="v-ended center st" style="display:contents"></div>
      <div class="grow"></div>
      <p class="eyebrow" style="--i:0">Time's up!</p>
      <h1 class="title" style="--i:1;margin-top:6px">What a party</h1>
      <div style="--i:2;position:relative">${peng({ stage: me.stage, color: me.color, accessory: me.accessory, size: 220, id: me.id, mood: 'happy' }, 'peng-hero')}<div class="ice"></div></div>
      <div class="final-stage" style="--i:3">${esc(me.name)} the ${STAGE_LABEL[me.stage]} ${STAGE_EMOJI[me.stage]}<small>${me.questsDone} side quest${me.questsDone === 1 ? '' : 's'} · ${me.xp} XP</small></div>
      <div style="--i:4;margin-top:18px;width:100%">
        <p class="eyebrow">${met.length ? `Penguins you met · ${met.length}` : 'Next time, go say hi 👋'}</p>
        <div class="chips">${met.map((n, i) => `<span class="chip" style="--i:${i}">🐧 ${esc(n)}</span>`).join('')}</div>
      </div>
      <p class="lookup" style="--i:5">Look at the big screen 👀</p>
      <div class="grow"></div>`
  },
}

function statsInner(me) {
  return `<div class="stat"><b>${me.questsDone ?? 0}</b><span>quests</span></div>
    <div class="stat"><b>${me.xp ?? 0}</b><span>XP</span></div>
    <div class="stat"><b>${new Set(me.partnersMet || []).size}</b><span>met</span></div>`
}

// in-place updates for the current view (no re-animation)
let hudCache = ''
function update() {
  if (!viewEl || !you) return
  const h = viewEl.querySelector('[data-hud]')
  if (h) {
    const key = `${you.me.xp}|${you.me.stage}|${!!you.endsAt}`
    if (h.dataset.k !== key) {
      if (h.dataset.k) {
        // animate XP bar instead of redrawing
        const tmp = document.createElement('div')
        tmp.innerHTML = hudInner(you)
        h.querySelector('.hud-me .peng').outerHTML = tmp.querySelector('.hud-me .peng').outerHTML
        h.querySelector('.hud-stage').outerHTML = tmp.querySelector('.hud-stage').outerHTML
        const bar = h.querySelector('.xpbar')
        bar.className = tmp.querySelector('.xpbar').className
        requestAnimationFrame(() => bar.querySelector('i').style.cssText = tmp.querySelector('.xpbar i').style.cssText)
      }
      h.dataset.k = key
    }
  }
  const st = viewEl.querySelector('[data-stats]')
  if (st) st.innerHTML = statsInner(you.me)
  const mp = viewEl.querySelector('[data-me-peng] .peng')
  if (mp && !mp.innerHTML.includes(`pp-${you.me.stage}"`)) {
    mp.innerHTML = penguinSVG({ stage: you.me.stage, color: you.me.color, accessory: you.me.accessory, size: 190, id: you.me.id })
  }
  const slots = viewEl.querySelector('[data-slots]')
  if (slots) {
    slots.classList.toggle('busy', submitting)
    const html = [0, 1, 2].map((i) => `<div class="slot ${entered[i] != null ? 'filled' : i === entered.length ? 'next' : ''}">${entered[i] != null ? `<span>${EMOJI[entered[i]]}</span>` : ''}</div>`).join('')
    if (slots.dataset.v !== entered.join(',')) { slots.innerHTML = html; slots.dataset.v = entered.join(',') }
    viewEl.querySelector('[data-act=back]').disabled = !entered.length || submitting
    viewEl.querySelectorAll('.key').forEach((k) => (k.disabled = submitting))
  }
  tick()
}

// timers: countdown + skip availability, 4×/s
function tick() {
  if (!viewEl || !you) return
  const t = viewEl.querySelector('[data-timer]')
  if (t && you.endsAt) {
    const left = you.endsAt - Date.now()
    t.querySelector('[data-time]').textContent = fmt(left)
    t.querySelector('.timer-ring').style.setProperty('--t', `${Math.max(0, Math.min(100, (left / 180000) * 100))}%`)
    t.classList.toggle('low', left < 30000)
  }
  const sk = viewEl.querySelector('[data-skip]')
  if (sk) {
    const at = you.canSkipAt
    const wait = at ? at - Date.now() : null
    const ready = at != null && wait <= 0
    sk.disabled = !ready
    sk.textContent = ready ? 'Can\u2019t find them? Skip →' : at ? `Skip unlocks in ${Math.ceil(wait / 1000)}s` : 'Skip'
    sk.parentElement.style.visibility = at ? 'visible' : 'hidden'
  }
}
setInterval(tick, 250)
setInterval(() => {
  const tip = viewEl?.querySelector('[data-tip]')
  if (tip) { tipIdx++; tip.innerHTML = `<span>${TIPS[tipIdx % TIPS.length]}</span>` }
}, 4200)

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
  btn.textContent = 'Hatching…'
  vibrate(20)
  if (!send({ type: 'join', name })) toast('Still connecting — hang tight 🐧')
  setTimeout(() => { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Hatch my egg 🥚' } }, 4000)
})

$('#stage').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b || b.disabled) return
  const act = b.dataset.act
  if (act === 'key') {
    if (submitting || entered.length >= 3) return
    const i = +b.dataset.i
    entered.push(i)
    sfx.tap(entered.length)
    vibrate(12)
    b.classList.add('hit')
    setTimeout(() => b.classList.remove('hit'), 140)
    if (entered.length === 3) {
      submitting = true
      const code = entered.slice()
      setTimeout(() => {
        if (!send({ type: 'complete', code })) { submitting = false; entered = []; update(); toast('Not connected — try again in a sec', true) }
      }, 180)
      clearTimeout(submitTimeout)
      submitTimeout = setTimeout(() => { if (submitting) { submitting = false; entered = []; update() } }, 6000)
    }
    update()
  } else if (act === 'back') {
    entered.pop()
    vibrate(8)
    update()
  } else if (act === 'qr') {
    qrOpen = !qrOpen
    const box = viewEl.querySelector('[data-qr]')
    if (qrOpen && !box.innerHTML) box.innerHTML = qrSVG() + '<p>Partner scans this with their camera</p>'
    box.classList.toggle('open', qrOpen)
    b.setAttribute('aria-expanded', qrOpen)
    b.textContent = qrOpen ? 'Hide' : 'QR'
  } else if (act === 'skip') {
    b.disabled = true
    send({ type: 'skip' })
    toast('Skipped — finding someone new 🐧')
  } else if (act === 'dismiss') {
    dismissCelebration()
  }
})
let submitTimeout = null

function qrSVG() {
  try {
    const q = qrcode(0, 'M')
    q.addData(`${location.origin}/?claim=${(you.me.code || []).join('-')}`)
    q.make()
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
  } catch { return '' }
}

function onError(message) {
  submitting = false
  clearTimeout(submitTimeout)
  const slots = viewEl?.querySelector('[data-slots]')
  sfx.error()
  vibrate([60, 40, 60, 40, 60])
  if (slots) {
    slots.classList.remove('shake')
    void slots.offsetWidth
    slots.classList.add('shake')
    setTimeout(() => { entered = []; update(); slots.classList.remove('shake') }, 520)
  } else entered = []
  toast(message || 'Hmm, that code didn\u2019t work', true)
}

let toastTimer = null
function toast(text, err = false) {
  const t = $('#toast')
  t.textContent = text
  t.classList.toggle('err', err)
  t.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600)
}

// ---------------------------------------------------------------- celebration
let celTimer = null
let confettiStop = null
function celebrate(ev) {
  submitting = false
  clearTimeout(submitTimeout)
  const me = you.me
  const big = !!ev.leveledUp
  const newStage = ev.newStage || me.stage
  const oldStage = big ? stageForXp(Math.max(0, me.xp - (ev.xpGained || 1))) : newStage
  const fixedOld = oldStage === newStage && big ? STAGES[Math.max(0, STAGES.indexOf(newStage) - 1)] : oldStage
  const { next, from, need } = nextStage(me.xp)
  const pct = next ? ((me.xp - from) / (need - from)) * 100 : 100
  const prevPct = next && me.xp - 1 >= from ? ((me.xp - 1 - from) / (need - from)) * 100 : 0
  const label = STAGE_LABEL[newStage]
  const sparks = Array.from({ length: big ? 14 : 8 }, (_, i) => {
    const a = (i / (big ? 14 : 8)) * Math.PI * 2 + Math.random() * 0.3
    const r = 110 + Math.random() * 60
    return `<i class="spark" style="--x:${Math.cos(a) * r}px;--y:${Math.sin(a) * r}px;--c:${PALETTE[i % PALETTE.length]};--dl:${big ? 0.65 : 0.15}s"></i>`
  }).join('')
  const pOpts = { color: me.color, accessory: me.accessory, size: 240, id: me.id }
  $('#cel').innerHTML = `<div class="cel ${big ? '' : 'small'}" data-act="dismiss">
      <div class="rays"></div><canvas></canvas>
      <div class="cel-top">${big ? 'LEVEL UP!' : '+1 XP'}</div>
      <div class="cel-stagewrap">
        ${big ? `<div class="cel-old">${penguinSVG({ ...pOpts, stage: fixedOld })}</div><div class="flash"></div>` : ''}
        <div class="cel-new">${penguinSVG({ ...pOpts, stage: newStage, mood: 'happy' })}</div>
        ${sparks}
      </div>
      <div class="cel-msg">${big ? `You're now ${article(label)} <b>${label}</b> ${STAGE_EMOJI[newStage]}` : 'Quest complete! 🎉'}</div>
      ${ev.quest ? `<div class="cel-quest">✔ ${esc(ev.quest)}</div>` : ''}
      <div class="cel-xp"><div class="xpbar ${next ? '' : 'max'}"><i style="--p:${big ? 0 : prevPct}%"></i></div>
        <small>${next ? `${me.xp - from}/${need - from} XP to ${STAGE_LABEL[next]}` : 'Top of the colony 👑'}</small></div>
    </div>`
  const cel = $('#cel .cel')
  requestAnimationFrame(() => requestAnimationFrame(() => cel.querySelector('.cel-xp i').style.setProperty('--p', pct + '%')))
  if (big) {
    sfx.whoosh()
    vibrate([30, 60, 30, 60, 30, 120, 200])
    setTimeout(() => sfx.chime(true), 620)
  } else {
    sfx.chime(false)
    vibrate([40, 50, 90])
  }
  confettiStop?.()
  confettiStop = confetti(cel.querySelector('canvas'), big ? 140 : 60, big ? 650 : 120)
  clearTimeout(celTimer)
  celTimer = setTimeout(dismissCelebration, big ? 2900 : 2300)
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
    if (t - start < 3500) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
  return () => cancelAnimationFrame(raf)
}

// ---------------------------------------------------------------- mock harness (?mock=…)
let mockState = null
function mockMe(over = {}) {
  return { id: myId, name: 'Abdul', xp: 2, stage: 'chick', color: '#ff5d8f', accessory: 'scarf', groupId: null, online: true, bot: false, code: [2, 1, 0], questsDone: 2, partnersMet: ['Sam', 'Priya'], ...over }
}
function mockGroup(n = 2) {
  const others = [
    { id: 'p2', name: 'Sam', color: '#2ec4b6', accessory: 'beanie', stage: 'cracked' },
    { id: 'p3', name: 'Priya', color: '#ffbf3c', accessory: 'flower', stage: 'fluffy' },
  ].slice(0, n - 1)
  const me = mockState?.me || mockMe()
  return {
    id: 'g' + Math.random().toString(36).slice(2, 6), memberIds: [me.id, ...others.map((o) => o.id)],
    quest: n > 2 ? 'Recruit a fourth penguin and take a group selfie' : 'Invent a secret handshake — then teach it to someone nearby',
    tier: n > 2 ? 3 : 2, color: ['#8f6bff', '#ff5d8f', '#13b3a0', '#ff8a1c', '#3f7dff'][(Math.random() * 5) | 0], emoji: EMOJI[1 + ((Math.random() * 7) | 0)],
    createdAt: Date.now(),
    members: [{ id: me.id, name: me.name, color: me.color, accessory: me.accessory, stage: me.stage }, ...others],
  }
}
function mockInit(kind) {
  const base = { type: 'you', phase: 'quests', endsAt: Date.now() + 151000, me: mockMe(), status: 'waiting', group: null, canSkipAt: null }
  switch (kind) {
    case 'boot': return null
    case 'unjoined': return { ...base, phase: 'lobby', endsAt: null, status: 'unjoined', me: mockMe({ name: '', xp: 0, stage: 'egg', color: '#2ee6c5', accessory: 'scarf', questsDone: 0, partnersMet: [] }) }
    case 'lobby': return { ...base, phase: 'lobby', endsAt: null, status: 'lobby', me: mockMe({ xp: 0, stage: 'egg', color: '#2ee6c5', accessory: 'beanie', questsDone: 0, partnersMet: [] }) }
    case 'waiting': return base
    case 'quest': case 'trio': case 'yellow': {
      mockState = base
      const g = mockGroup(kind === 'trio' ? 3 : 2)
      if (kind === 'yellow') g.color = '#ffd23f'
      return { ...base, status: 'quest', group: g, canSkipAt: Date.now() + (kind === 'trio' ? -1 : 9000) }
    }
    case 'levelup': return { ...base, event: { kind: 'completed', xpGained: 1, leveledUp: true, newStage: 'chick', quest: 'Tell each other your go-to tea order' } }
    case 'emperor': return { ...base, me: mockMe({ xp: 5, stage: 'emperor', questsDone: 5 }), event: { kind: 'completed', xpGained: 1, leveledUp: true, newStage: 'emperor', quest: 'Do your best penguin waddle together' } }
    case 'xp': return { ...base, me: mockMe({ xp: 4, stage: 'fluffy', questsDone: 4 }), event: { kind: 'completed', xpGained: 1, leveledUp: false, newStage: 'fluffy', quest: 'Agree on the best taco filling' } }
    case 'ended': return { ...base, phase: 'finale', endsAt: null, status: 'ended', me: mockMe({ xp: 5, stage: 'emperor', questsDone: 6, partnersMet: ['Sam', 'Priya', 'Jordan', 'Mei', 'Tomás', 'Alex'] }) }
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
  if (msg.type === 'complete') {
    setTimeout(() => {
      if (mockState.status !== 'quest') return
      if (msg.code.join() === mockState.me.code.join()) return mockPush({ event: { kind: 'error', message: 'That\u2019s your own code 🙃' } })
      const xp = mockState.me.xp + 1
      const stage = stageForXp(xp)
      const leveled = stage !== mockState.me.stage
      const names = mockState.group.members.filter((m) => m.id !== myId).map((m) => m.name)
      const q = mockState.group.quest
      mockPush({ status: 'waiting', group: null, canSkipAt: null, me: { ...mockState.me, xp, stage, questsDone: mockState.me.questsDone + 1, partnersMet: [...mockState.me.partnersMet, ...names] }, event: { kind: 'completed', xpGained: 1, leveledUp: leveled, newStage: stage, quest: q } })
      setTimeout(() => mockPush({ status: 'quest', group: mockGroup(2), canSkipAt: Date.now() + 5000 }), 5000)
    }, 600)
  }
  if (msg.type === 'skip') setTimeout(() => { mockPush({ status: 'waiting', group: null, canSkipAt: null }); setTimeout(() => mockPush({ status: 'quest', group: mockGroup(2), canSkipAt: Date.now() + 5000 }), 3000) }, 300)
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
