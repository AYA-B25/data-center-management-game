import { useGame } from './store'

// Effets sonores synthétisés avec la Web Audio API (aucun fichier audio).
let ctx = null
const last = {}

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext
    if (!C) return null
    ctx = new C()
  }
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}

function tone(freq, dur = 0.1, type = 'sine', vol = 0.06, slide = 0, delay = 0) {
  const st = useGame.getState()
  if (st.muted || st.silent) return
  const c = ac()
  if (!c) return
  const t0 = c.currentTime + delay
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t0)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g)
  g.connect(c.destination)
  o.start(t0)
  o.stop(t0 + dur + 0.02)
}

function throttle(key, ms) {
  const n = performance.now()
  if (last[key] && n - last[key] < ms) return false
  last[key] = n
  return true
}

export const sfx = {
  deliver: () => throttle('d', 70) && tone(900 + Math.random() * 300, 0.05, 'sine', 0.02),
  zap: () => tone(700, 0.12, 'square', 0.05, -500),
  kill: () => {
    tone(300, 0.2, 'sawtooth', 0.06, -250)
    tone(1200, 0.08, 'square', 0.03, 0, 0.02)
  },
  gold: () => {
    tone(988, 0.08, 'triangle', 0.08)
    tone(1319, 0.18, 'triangle', 0.08, 0, 0.08)
  },
  hit: () => throttle('h', 100) && tone(160, 0.25, 'sawtooth', 0.08, -100),
  error: () => throttle('e', 150) && tone(140, 0.15, 'square', 0.05),
  crash: () => {
    tone(220, 0.7, 'sawtooth', 0.12, -180)
    tone(90, 0.8, 'square', 0.08, -40, 0.05)
  },
  cool: () => tone(1500, 0.35, 'triangle', 0.05, -1100),
  click: (p = 1) => tone(500 * p, 0.05, 'square', 0.03),
  buy: () => {
    tone(523, 0.08, 'triangle', 0.07)
    tone(659, 0.08, 'triangle', 0.07, 0, 0.08)
    tone(784, 0.15, 'triangle', 0.07, 0, 0.16)
  },
  boot: () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.12, 'sine', 0.07, 0, i * 0.08)),
  pulse: () => {
    tone(180, 0.6, 'sawtooth', 0.1, 900)
    tone(90, 0.5, 'sine', 0.12, -40)
  },
  wave: () => {
    tone(440, 0.15, 'triangle', 0.07)
    tone(660, 0.25, 'triangle', 0.07, 0, 0.15)
  },
  combo: () => {
    tone(784, 0.08, 'square', 0.04)
    tone(1047, 0.12, 'square', 0.04, 0, 0.08)
  },
  success: () => {
    tone(660, 0.1, 'sine', 0.07)
    tone(990, 0.2, 'sine', 0.07, 0, 0.1)
  },
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.08, 0, i * 0.22)),
}
