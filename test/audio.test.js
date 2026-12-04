import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class Param {
  value = 0
  setValueAtTime(value) { this.value = value }
  exponentialRampToValueAtTime(value) { this.value = value }
  setTargetAtTime(value) { this.value = value }
}

class AudioNode {
  gain = new Param()
  frequency = new Param()
  Q = new Param()
  connect(node) { return node }
  disconnect() { this.disconnected = true }
  start(at) { this.startedAt = at }
  stop(at) { this.stoppedAt = at }
}

let contexts, audio
class AudioContext {
  state = 'running'
  sampleRate = 8000
  currentTime = 10
  destination = new AudioNode()
  sources = []
  constructor() { contexts.push(this) }
  createGain() { return new AudioNode() }
  createBiquadFilter() { return new AudioNode() }
  createBuffer(_, length) { return { getChannelData: () => new Float32Array(length) } }
  createBufferSource() { const n = new AudioNode(); n.kind = 'noise'; this.sources.push(n); return n }
  createOscillator() { const n = new AudioNode(); n.kind = 'tone'; this.sources.push(n); return n }
}

beforeEach(async () => {
  vi.useFakeTimers()
  contexts = []
  vi.stubGlobal('window', { AudioContext })
  vi.resetModules()
  audio = await import('../public/screen/audio.js')
})
afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('podium audio', () => {
  it('does not create or queue audio before the host enables sound', () => {
    audio.drumroll()
    audio.spotlight()
    audio.podiumLanding(0)
    expect(contexts).toHaveLength(0)
  })

  it('accelerates the drumroll rather than repeating at a fixed pace', () => {
    audio.unlock()
    const context = contexts[0], ambient = context.sources.length
    audio.drumroll(2.5)
    const hits = context.sources.slice(ambient).filter(n => n.kind === 'noise').map(n => n.startedAt)
    expect(hits.length).toBeGreaterThan(5)
    expect(hits.at(-1) - hits.at(-2)).toBeLessThan(hits[1] - hits[0])
    expect(hits.every(t => t >= context.currentTime && t < context.currentTime + 2.5)).toBe(true)
  })

  it('cancels future drum hits and fanfare notes without stopping ambient audio', () => {
    audio.unlock()
    const context = contexts[0], ambient = [...context.sources]
    audio.drumroll()
    audio.podiumLanding(0)
    const ceremony = context.sources.filter(n => !ambient.includes(n))
    expect(ceremony.some(n => n.startedAt > context.currentTime + 0.5)).toBe(true)
    audio.stopFinale()
    expect(ceremony.every(n => n.stoppedAt <= context.currentTime + 0.04)).toBe(true)
    expect(ambient.every(n => n.stoppedAt === undefined)).toBe(true)
  })

  it('stops the current ceremony when muted and allows fresh cues after unmuting', () => {
    audio.unlock()
    const context = contexts[0]
    audio.drumroll()
    expect(audio.toggleMute()).toBe(true)
    const before = context.sources.length
    audio.spotlight()
    audio.podiumLanding(0)
    expect(context.sources).toHaveLength(before)
    expect(audio.toggleMute()).toBe(false)
    audio.spotlight()
    expect(context.sources.length).toBeGreaterThan(before)
  })
})

describe('background music', () => {
  it('waits for sound to be enabled, keeps playing, and stops cleanly', () => {
    audio.setMusic('play')
    expect(contexts).toHaveLength(0)
    audio.unlock()
    const context = contexts[0], ambient = context.sources.length
    for (let i = 0; i < 20; i++) { context.currentTime += 0.1; vi.advanceTimersByTime(100) }
    const notes = context.sources.slice(ambient)
    expect(notes.length).toBeGreaterThan(5)
    expect(notes.every(n => n.startedAt >= 10 && n.startedAt < context.currentTime + 0.5)).toBe(true)

    audio.setMusic(null)
    const count = context.sources.length
    context.currentTime += 1; vi.advanceTimersByTime(3000)
    expect(context.sources).toHaveLength(count)
    expect(notes.filter(n => n.stoppedAt === undefined || n.stoppedAt > context.currentTime)).toEqual([])
  })
})
