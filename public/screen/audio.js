// Synthesised WebAudio sounds. One AudioContext, unlocked on first gesture.
let ac = null, master = null, muted = false, pad = null
let finale = null, drumNoise = null
let music = null, musicMode = null
const rnd = (a, b) => a + Math.random() * (b - a)

export function unlock() {
  if (!ac) {
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)()
      master = ac.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ac.destination)
      startPad()
      syncMusic()
    } catch { ac = null }
  }
  if (ac && ac.state === 'suspended') ac.resume()
  return !!ac && ac.state !== 'closed'
}
export const isUnlocked = () => !!ac && ac.state === 'running'
export const isMuted = () => muted
export function onUnlock(fn) {
  if (!ac) return
  if (ac.state === 'running') return fn()
  ac.addEventListener('statechange', function h() { if (ac.state === 'running') { ac.removeEventListener('statechange', h); fn() } })
}
export function toggleMute() {
  muted = !muted
  if (muted) stopFinale()
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.6, ac.currentTime, 0.05)
  return muted
}

function tone(freq, { at = 0, dur = 0.25, type = 'sine', vol = 0.2, slide = 0, attack = 0.008, output = master, nodes = null } = {}) {
  if (!ac || muted) return
  const t0 = ac.currentTime + at
  const o = ac.createOscillator(), g = ac.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t0)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g); g.connect(output)
  o.onended = () => { nodes?.delete(o); o.disconnect(); g.disconnect() }
  o.start(t0); o.stop(t0 + dur + 0.05)
  nodes?.add(o)
}

function startPad() {
  // soft wind: filtered noise with slow LFO
  const len = ac.sampleRate * 2
  const buf = ac.createBuffer(1, len, ac.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.8
  const g = ac.createGain(); g.gain.value = 0.035
  const lfo = ac.createOscillator(), lg = ac.createGain()
  lfo.frequency.value = 0.08; lg.gain.value = 250
  lfo.connect(lg); lg.connect(f.frequency)
  src.connect(f); f.connect(g); g.connect(master)
  src.start(); lfo.start()
  pad = g
}

let lastPop = 0
export function joinPop() {
  if (!ac) return
  const now = ac.currentTime
  if (now - lastPop < 0.06) return
  lastPop = now
  const f = rnd(520, 760)
  tone(f, { dur: 0.16, type: 'triangle', vol: 0.18, slide: 1.8 })
  tone(f * 2, { at: 0.03, dur: 0.1, vol: 0.06 })
}
let lastChime = 0
export function linkChime() {
  if (!ac) return
  const now = ac.currentTime
  if (now - lastChime < 0.12) return
  lastChime = now
  const base = [523.25, 587.33, 659.25, 783.99, 880][Math.floor(Math.random() * 5)]
  tone(base, { dur: 0.6, vol: 0.12 })
  tone(base * 1.5, { at: 0.07, dur: 0.7, vol: 0.08 })
  tone(base * 2, { at: 0.14, dur: 0.8, vol: 0.05, type: 'triangle' })
}
let lastLvl = 0
export function levelUp(big = false) {
  if (!ac) return
  const now = ac.currentTime
  if (now - lastLvl < 0.25) return
  lastLvl = now
  const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [587.33, 739.99, 880, 1174.66]
  notes.forEach((n, i) => tone(n, { at: i * 0.07, dur: 0.35, type: 'triangle', vol: 0.12 }))
}
function playFanfare(options = {}) {
  if (!ac) return
  const seq = [[392, 0], [523.25, 0.18], [659.25, 0.36], [783.99, 0.54], [659.25, 0.8], [783.99, 0.98]]
  seq.forEach(([n, at]) => { tone(n, { at, dur: 0.5, type: 'sawtooth', vol: 0.07, ...options }); tone(n / 2, { at, dur: 0.5, type: 'triangle', vol: 0.1, ...options }) })
  ;[523.25, 659.25, 783.99, 1046.5].forEach(n => tone(n, { at: 1.2, dur: 1.8, type: 'triangle', vol: 0.09, ...options }))
}
export function fanfare() { playFanfare() }
export function whoosh() {
  if (!ac) return
  tone(220, { dur: 0.5, type: 'sawtooth', vol: 0.05, slide: 3 })
  tone(330, { at: 0.1, dur: 0.6, type: 'triangle', vol: 0.1, slide: 2 })
}

function finaleOutput() {
  if (!isUnlocked() || muted) return null
  if (!finale) {
    const output = ac.createGain(); output.connect(master)
    finale = { output, nodes: new Set() }
    pad?.gain.setTargetAtTime(0.012, ac.currentTime, 0.3)
  }
  return finale
}

function noiseBuffer() {
  if (!drumNoise) {
    drumNoise = ac.createBuffer(1, Math.ceil(ac.sampleRate * 2), ac.sampleRate)
    const data = drumNoise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return drumNoise
}

// Filtered noise hit: snare strokes, claps, cymbals and the clunk of a stage light.
function noise({ at = 0, dur = 0.1, vol = 0.1, type = 'highpass', freq = 1200, q = 0.7, attack = 0.003, output, nodes }) {
  const time = ac.currentTime + at
  const source = ac.createBufferSource(), filter = ac.createBiquadFilter(), gain = ac.createGain()
  source.buffer = noiseBuffer()
  filter.type = type; filter.frequency.value = freq; filter.Q.value = q
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.exponentialRampToValueAtTime(vol, time + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur)
  source.connect(filter); filter.connect(gain); gain.connect(output)
  source.onended = () => { nodes.delete(source); source.disconnect(); filter.disconnect(); gain.disconnect() }
  source.start(time, Math.random() * 0.5); source.stop(time + dur + 0.05); nodes.add(source)
}

// Gameplay countdown, last five seconds.
export function countdownTick(final = false) {
  if (!ac || muted) return
  tone(final ? 1318.5 : 987.77, { dur: 0.09, vol: 0.2 })
  tone(final ? 2637 : 1975.5, { dur: 0.03, type: 'triangle', vol: 0.05 })
}

// A referee's pea whistle: a bright tone with a fast trill.
export function whistle() {
  const bus = finaleOutput()
  if (!bus) return
  const t0 = ac.currentTime
  ;[[0, 0.22], [0.3, 0.75]].forEach(([at, len]) => {
    const o = ac.createOscillator(), g = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain()
    o.type = 'sine'; o.frequency.value = 2650
    lfo.frequency.value = 28; depth.gain.value = 140
    lfo.connect(depth); depth.connect(o.frequency)
    g.gain.setValueAtTime(0.0001, t0 + at)
    g.gain.exponentialRampToValueAtTime(0.09, t0 + at + 0.02)
    g.gain.setValueAtTime(0.09, t0 + at + len - 0.06)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len)
    o.connect(g); g.connect(bus.output)
    o.onended = () => { bus.nodes.delete(o); bus.nodes.delete(lfo); o.disconnect(); g.disconnect(); lfo.disconnect(); depth.disconnect() }
    o.start(t0 + at); lfo.start(t0 + at); o.stop(t0 + at + len + 0.05); lfo.stop(t0 + at + len + 0.05)
    bus.nodes.add(o); bus.nodes.add(lfo)
    noise({ at, dur: len, vol: 0.012, type: 'bandpass', freq: 3200, q: 2, attack: 0.02, ...bus })
  })
}

// The connection web lighting up, left to right.
export function recapChimes(duration = 1.6) {
  const bus = finaleOutput()
  if (!bus) return
  const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1567.98, 1760]
  notes.forEach((n, i) => {
    const at = (i / notes.length) * duration
    tone(n, { at, dur: 0.9, type: 'triangle', vol: 0.06, ...bus })
    tone(n * 2, { at: at + 0.02, dur: 0.5, vol: 0.02, ...bus })
  })
}

// House lights down: a heavy breaker clunk and a fading hum.
export function lightsDown() {
  const bus = finaleOutput()
  if (!bus) return
  noise({ dur: 0.16, vol: 0.28, type: 'lowpass', freq: 520, ...bus })
  tone(70, { dur: 0.45, vol: 0.24, slide: 0.55, ...bus })
  tone(120, { at: 0.02, dur: 1.4, type: 'sawtooth', vol: 0.025, slide: 0.45, attack: 0.05, ...bus })
}

// A single stage light switching on.
export function spotlight() {
  const bus = finaleOutput()
  if (!bus) return
  noise({ dur: 0.07, vol: 0.2, type: 'lowpass', freq: 900, ...bus })
  tone(62, { dur: 0.25, vol: 0.2, slide: 0.7, ...bus })
  tone(3400, { dur: 0.025, type: 'square', vol: 0.012, ...bus })
}

export function drumroll(duration = 2) {
  const bus = finaleOutput()
  if (!bus) return
  let hand = 0
  for (let at = 0; at < duration; ) {
    const progress = at / duration
    const accent = hand++ % 2 ? 0.8 : 1
    noise({ at, dur: 0.09, vol: (0.025 + progress * 0.08) * accent * rnd(0.85, 1.1), freq: 1400, ...bus })
    tone(150, { at, dur: 0.08, type: 'triangle', vol: (0.02 + progress * 0.03) * accent, slide: 0.65, ...bus })
    if (progress > 0.35) tone(68, { at, dur: 0.22, vol: 0.02 + (progress - 0.35) * 0.09, slide: 0.9, ...bus })
    at += 0.16 - progress * 0.115
  }
}

// The reveal hit: cymbal crash on top of the light clunk.
export function crash(big = false) {
  const bus = finaleOutput()
  if (!bus) return
  noise({ dur: big ? 2.6 : 1.7, vol: big ? 0.16 : 0.11, freq: 5500, attack: 0.002, ...bus })
  noise({ dur: big ? 1.4 : 0.9, vol: 0.06, type: 'bandpass', freq: 9000, q: 1.5, ...bus })
  tone(55, { dur: 0.5, vol: big ? 0.3 : 0.22, slide: 0.6, ...bus })
}

// Synthesised applause: lots of short, randomly pitched claps that swell and fade.
export function applause(duration = 2.5, intensity = 1) {
  const bus = finaleOutput()
  if (!bus) return
  const rate = 38 * intensity
  for (let at = 0; at < duration; at += rnd(0.3, 1.7) / rate) {
    const u = at / duration
    const env = Math.min(1, u / 0.15) * (u > 0.55 ? 1 - (u - 0.55) / 0.45 : 1)
    if (env <= 0.02) continue
    noise({ at, dur: rnd(0.025, 0.05), vol: rnd(0.012, 0.04) * env * intensity, type: 'bandpass', freq: rnd(900, 2400), q: 1.1, attack: 0.001, ...bus })
  }
}

export function podiumLanding(place) {
  const bus = finaleOutput()
  if (!bus) return
  tone(82, { dur: 0.28, vol: 0.2, slide: 0.5, ...bus })
  noise({ dur: 0.12, vol: 0.05, type: 'lowpass', freq: 1800, ...bus })
  if (place === 0) {
    playFanfare(bus)
    ;[2093, 2637, 3136, 4186].forEach((n, i) => tone(n, { at: 1.25 + i * 0.08, dur: 1.2, vol: 0.025, ...bus }))
    return
  }
  const root = place === 1 ? 349.23 : 261.63
  ;[1, 1.25, 1.5, 2].forEach((ratio, i) => tone(root * ratio, { at: i * 0.07, dur: 1.3, type: 'triangle', vol: 0.085, ...bus }))
}

export function stopFinale() {
  if (!finale) return
  const bus = finale
  finale = null
  bus.output.gain.setTargetAtTime(0, ac.currentTime, 0.01)
  for (const node of bus.nodes) node.stop(ac.currentTime + 0.04)
  setTimeout(() => bus.output.disconnect(), 80)
  pad?.gain.setTargetAtTime(0.035, ac.currentTime, 0.3)
}

// Background music: three short composed loops, one per mood, on their own bus. Notes are
// scheduled a little ahead so timers can be late without the rhythm wobbling.
// Each song is 8 bars of eighth notes. Melody tokens: note name, "-" holds, "." rests.
const SONGS = {
  // Bouncy oom-pah waddle while people join.
  lobby: {
    bpm: 104, vol: 0.5, swing: 0.1, style: 'waddle',
    chords: ['F3 A3 C4', 'D3 F3 A3', 'G3 Bb3 D4', 'C3 E3 Bb3', 'F3 A3 C4', 'D3 F3 A3', 'Bb2 D3 F3', 'C3 E3 G3'],
    melody: [
      'C5 . F5 . A5 - G5 F5', 'D5 . F5 . A5 - - .', 'Bb4 . D5 . G5 - F5 D5', 'C5 - E5 - G5 . Bb4 .',
      'A5 . A5 C6 A5 . F5 .', 'F5 . D5 . F5 - A5 .', 'D6 - C6 . Bb5 . A5 G5', 'G5 . . E5 . C5 . .',
    ],
  },
  // Hoppy marimba groove for the round; every fourth pass drops the tune so it breathes.
  play: {
    bpm: 120, vol: 0.42, swing: 0.06, style: 'hop', rest: 4,
    chords: ['G3 B3 D4', 'E3 G3 B3', 'C3 E3 G3', 'D3 F#3 A3', 'G3 B3 D4', 'E3 G3 B3', 'A3 C4 E4', 'D3 F#3 A3'],
    melody: [
      'G5 . B5 D6 . B5 G5 .', 'E5 . G5 B5 . G5 E5 .', 'C5 E5 G5 . C6 . B5 A5', 'A5 . F#5 . D5 . . .',
      'B5 B5 . D6 . B5 . G5', 'G5 . E5 . G5 A5 B5 .', 'C6 . B5 A5 . G5 E5 .', 'F#5 . A5 . D6 - . .',
    ],
  },
  // Slow, warm music box for looking back through the album.
  gallery: {
    bpm: 76, vol: 0.5, swing: 0, style: 'musicbox',
    chords: ['C3 E3 G3', 'G2 B2 D3', 'A2 C3 E3', 'F2 A2 C3', 'C3 E3 G3', 'G2 B2 D3', 'F2 A2 C3', 'C3 E3 G3'],
    melody: [
      'E5 - - - G5 - - -', 'D5 - - - B4 - - -', 'C5 - E5 - A5 - - -', 'G5 - F5 - E5 - - -',
      'E5 - - G5 C6 - - -', 'B5 - - A5 G5 - - -', 'A5 - G5 - F5 - E5 -', 'C5 - - - - - . .',
    ],
  },
}
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const midi = (name) => {
  const [, letter, acc, oct] = name.match(/^([A-G])(#|b)?(-?\d)$/)
  return 12 * (+oct + 1) + NOTE[letter] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0)
}
const hz = (m) => 440 * 2 ** ((m - 69) / 12)
// Melody bars become per-step [midi, lengthInSteps] (or null) so held notes ring for their full value.
for (const song of Object.values(SONGS)) {
  song.chords = song.chords.map(c => c.split(' ').map(midi))
  const tokens = song.melody.join(' ').split(' ')
  song.notes = tokens.map((t, i) => {
    if (t === '.' || t === '-') return null
    let len = 1
    while (tokens[i + len] === '-') len++
    return [midi(t), len]
  })
}

export function setMusic(mode) {
  musicMode = SONGS[mode] ? mode : null
  syncMusic()
}

function syncMusic() {
  if (!ac) return
  if (!musicMode) {
    if (!music) return
    const old = music
    music = null
    clearInterval(old.timer)
    old.bus.gain.setTargetAtTime(0, ac.currentTime, 0.4)
    setTimeout(() => { for (const node of old.nodes) node.stop(ac.currentTime); old.bus.disconnect() }, 2500)
    return
  }
  if (!music) {
    const bus = ac.createGain(); bus.gain.value = 0.0001; bus.connect(master)
    music = { bus, nodes: new Set(), step: 0, next: ac.currentTime + 0.2 }
    music.timer = setInterval(scheduleMusic, 100)
  }
  if (music.song !== SONGS[musicMode]) { music.song = SONGS[musicMode]; music.step = 0 }
  music.bus.gain.setTargetAtTime(music.song.vol, ac.currentTime, 1.2)
}

function scheduleMusic() {
  if (!music || ac.state !== 'running') return
  const step = 60 / music.song.bpm / 2
  if (music.next < ac.currentTime) music.next = ac.currentTime + 0.05
  while (music.next < ac.currentTime + 0.3) {
    const n = music.step++
    // Swing pushes every off-beat eighth a little late.
    musicStep(n, music.next - ac.currentTime + (n % 2 ? music.song.swing * step : 0), step)
    music.next += step
  }
}

function musicStep(n, at, step) {
  if (muted) return
  const song = music.song, output = music.bus, nodes = music.nodes
  const beat = n % 8, bar = Math.floor(n / 8) % 8, pass = Math.floor(n / 64)
  const chord = song.chords[bar], [root] = chord
  const lead = song.notes[n % 64]
  const showLead = !song.rest || pass % song.rest !== song.rest - 1

  if (song.style === 'waddle') {
    // Oom on the beat, pah chord on the off-beat quarter, soft tick to keep the step.
    if (beat === 0 || beat === 4) tone(hz(beat ? chord[2] - 12 : root - 12), { at, dur: 0.32, type: 'triangle', vol: 0.5, attack: 0.006, output, nodes })
    if (beat === 2 || beat === 6) chord.forEach(m => tone(hz(m + 12), { at, dur: 0.16, vol: 0.12, attack: 0.004, output, nodes }))
    if (beat % 2) noise({ at, dur: 0.03, vol: 0.05, type: 'bandpass', freq: 3200, q: 2, output, nodes })
    if (lead && showLead) marimba(hz(lead[0]), at, Math.min(0.5, lead[1] * step), 0.34, output, nodes)
  } else if (song.style === 'hop') {
    // Octave-bouncing bass, offbeat shaker, a woody knock on 2 and 4.
    if (beat !== 7) tone(hz(root - 12 + (beat % 2 ? 12 : 0)), { at, dur: 0.18, type: 'triangle', vol: 0.42, attack: 0.004, output, nodes })
    noise({ at, dur: beat % 2 ? 0.05 : 0.025, vol: beat % 2 ? 0.07 : 0.03, type: 'highpass', freq: 6000, output, nodes })
    if (beat === 2 || beat === 6) tone(820, { at, dur: 0.06, vol: 0.18, slide: 0.7, attack: 0.002, output, nodes })
    if (beat === 3 || beat === 7) chord.forEach(m => tone(hz(m + 12), { at, dur: 0.12, vol: 0.09, attack: 0.004, output, nodes }))
    if (lead && showLead) marimba(hz(lead[0]), at, Math.min(0.45, lead[1] * step), 0.3, output, nodes)
  } else {
    // Held pad chord, music-box arpeggio over it, melody a gentle bell.
    if (beat === 0) chord.forEach(m => tone(hz(m + 12), { at, dur: step * 8.4, type: 'triangle', vol: 0.06, attack: 0.5, output, nodes }))
    if (beat === 0) tone(hz(root), { at, dur: step * 7, vol: 0.32, attack: 0.05, output, nodes })
    const arp = [0, 1, 2, 1, 0, 1, 2, 1][beat]
    tone(hz(chord[arp] + 24 + (beat === 2 ? 12 : 0)), { at, dur: 0.9, vol: 0.07, attack: 0.004, output, nodes })
    if (lead) {
      const len = lead[1] * step
      tone(hz(lead[0]), { at, dur: Math.max(1.2, len + 0.6), vol: 0.28, attack: 0.006, output, nodes })
      tone(hz(lead[0]) * 3, { at, dur: 0.5, vol: 0.03, attack: 0.004, output, nodes })
    }
  }
}

// Wooden mallet: round fundamental plus a quick bright overtone that dies away fast.
function marimba(f, at, dur, vol, output, nodes) {
  tone(f, { at, dur: Math.max(0.35, dur), vol, attack: 0.004, output, nodes })
  tone(f * 4, { at, dur: 0.07, vol: vol * 0.25, attack: 0.002, output, nodes })
}
