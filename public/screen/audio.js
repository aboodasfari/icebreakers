// Synthesised WebAudio sounds. One AudioContext, unlocked on first gesture.
let ac = null, master = null, muted = false, pad = null
const rnd = (a, b) => a + Math.random() * (b - a)

export function unlock() {
  if (!ac) {
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)()
      master = ac.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ac.destination)
      startPad()
    } catch { ac = null }
  }
  if (ac && ac.state === 'suspended') ac.resume()
  return !!ac && ac.state !== 'closed'
}
export const isUnlocked = () => !!ac && ac.state === 'running'
export function toggleMute() { muted = !muted; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.6, ac.currentTime, 0.05); return muted }

function tone(freq, { at = 0, dur = 0.25, type = 'sine', vol = 0.2, slide = 0, attack = 0.008 } = {}) {
  if (!ac || muted) return
  const t0 = ac.currentTime + at
  const o = ac.createOscillator(), g = ac.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t0)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g); g.connect(master)
  o.start(t0); o.stop(t0 + dur + 0.05)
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
export function fanfare() {
  if (!ac) return
  const seq = [[392, 0], [523.25, 0.18], [659.25, 0.36], [783.99, 0.54], [659.25, 0.8], [783.99, 0.98]]
  seq.forEach(([n, at]) => { tone(n, { at, dur: 0.5, type: 'sawtooth', vol: 0.07 }); tone(n / 2, { at, dur: 0.5, type: 'triangle', vol: 0.1 }) })
  ;[523.25, 659.25, 783.99, 1046.5].forEach(n => tone(n, { at: 1.2, dur: 1.8, type: 'triangle', vol: 0.09 }))
}
export function whoosh() {
  if (!ac) return
  tone(220, { dur: 0.5, type: 'sawtooth', vol: 0.05, slide: 3 })
  tone(330, { at: 0.1, dur: 0.6, type: 'triangle', vol: 0.1, slide: 2 })
}
