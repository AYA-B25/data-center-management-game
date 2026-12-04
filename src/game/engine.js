import * as THREE from 'three'
import { useGame, saveBest } from './store'
import { sfx } from './sound'

/* =========================================================================
   MOTEUR DU JEU — ServerOps 3D
   Toute la simulation vit dans l'objet mutable G (pas de re-render React
   à chaque frame). Les composants 3D lisent G dans useFrame, l'interface
   lit un "snapshot" synchronisé dans le store zustand.
   ========================================================================= */

export const WAVE_LEN = 45 // durée d'un niveau (s)
export const LEVEL_BREAK = 3 // pause entre deux niveaux (s), avec « Niveau N » affiché
export const PULSE_CD = 12
export const COOL_CD = 4
export const MAX_LEVEL = 3

// Économie : le budget = les pièces (coins) ramassées.
// Les requêtes et les virus ne donnent plus d'argent, seulement des points.
export const COIN_CLICK = 12 // pièce cliquée
export const COIN_AUTO = 3 // pièce non ramassée, récupérée par le serveur
export const levelBonus = (wave) => 15 + wave * 5 // $ offerts au passage de niveau

// Emplacements des racks [x, z] (2 rangées de 4)
export const SLOTS = [
  [-4.5, 4], [-1.5, 4], [1.5, 4], [4.5, 4],
  [-4.5, 8], [-1.5, 8], [1.5, 8], [4.5, 8],
]
export const PORTAL = new THREE.Vector3(0, 1.4, -15)
export const FIREWALL = new THREE.Vector3(0, 1.4, -9)
export const BALANCER = new THREE.Vector3(0, 1.4, -3)

// Chemin Internet -> pare-feu -> load balancer -> serveur
const curves = {}
export function curveFor(slot) {
  if (!curves[slot]) {
    const [x, z] = SLOTS[slot]
    const curve = new THREE.CatmullRomCurve3([
      PORTAL.clone(),
      FIREWALL.clone(),
      BALANCER.clone(),
      new THREE.Vector3(x * 0.55, 2.4, (BALANCER.z + z) / 2),
      new THREE.Vector3(x, 1.3, z - 0.95),
    ])
    curves[slot] = { curve, len: curve.getLength() }
  }
  return curves[slot]
}

export const SHOP = [
  { key: 'server', icon: 'server', color: '#2f7de1', name: 'Serveur', desc: 'Scalabilité horizontale : plus de serveurs = plus de capacité.' },
  { key: 'smartLB', icon: 'route', color: '#3bb273', name: 'Load balancer', cost: 350, desc: 'Chaque requête va au serveur le moins chargé.' },
  { key: 'cooling', icon: 'snow', color: '#4fb3d9', name: 'Climatisation', cost: 150, desc: 'Les serveurs refroidissent 2× plus vite.' },
  { key: 'cdn', icon: 'bolt', color: '#f2c230', name: 'Cache', cost: 550, desc: '30 % des requêtes sont servies par le cache, sans charger les serveurs.' },
  { key: 'autoFirewall', icon: 'shield', color: '#e04848', name: 'Pare-feu', cost: 800, desc: 'Détruit tout seul un virus toutes les 2 secondes.' },
]

/* =========================================================================
   TUTORIEL = SIMULATION GUIDÉE (~2 min)
   Une main montre où cliquer, une phrase courte en haut dit quoi faire.
   text     : la phrase (courte)
   target   : bouton de l'interface (attribut data-guide)
   target3d : objet de la scène — 'coin' | 'virus' | 'rack'
   trigger  : action qui valide l'étape (voir emit()) ; sans trigger = bouton
   ========================================================================= */
const ensureMoney = (n) => {
  G.money = Math.max(G.money, n)
}
const selectFirst = (hot) => {
  const s = G.servers[0]
  if (!s) return
  if (s.status === 'down') s.status = 'ok'
  if (hot) {
    s.temp = 92
    G.tutHot = s.id
  }
  useGame.setState({ selectedId: s.id })
}

export const TUTORIAL = [
  { icon: 'server', text: 'Voici ton datacenter. Les requêtes bleues arrivent sur tes serveurs.', trigger: null },
  {
    icon: 'coin',
    text: 'Ramasse la pièce : c’est ton budget',
    target3d: 'coin',
    trigger: 'coin',
    enter: () => spawnPacket('gold', { speed: 1.2 }),
  },
  {
    icon: 'pointer',
    text: 'Clique sur un serveur',
    target3d: 'rack',
    trigger: 'select',
    enter: () => {
      G.tutRack = G.servers[0]?.id
    },
  },
  { icon: 'snow', text: 'Il chauffe ! Refroidis-le', target: 'cool', trigger: 'cool', enter: () => selectFirst(true) },
  {
    icon: 'arrowUp',
    text: 'Rends-le plus puissant',
    target: 'upgrade',
    trigger: 'upgrade',
    enter: () => {
      selectFirst(false)
      const s = G.servers[0]
      if (s) ensureMoney(upgradeCost(s))
    },
  },
  { icon: 'close', text: 'Ferme le menu pour reprendre', target: 'srv-close', trigger: 'close' },
  {
    icon: 'server',
    text: 'Maintenant, ajoute un serveur',
    target: 'shop-server',
    trigger: 'buy',
    enter: () => ensureMoney(serverCost()),
  },
  { icon: 'close', text: 'Ferme le menu', target: 'srv-close', trigger: 'close' },
  {
    icon: 'shield',
    text: 'Un virus ! Clique dessus',
    target3d: 'virus',
    trigger: 'virusKill',
    enter: () => spawnPacket('virus', { speed: 1.4 }),
  },
  {
    icon: 'shield',
    text: 'Plein de virus : lance le pare-feu',
    target: 'pulse',
    trigger: 'pulse',
    enter: () => {
      G.pulseCd = 0
      for (let i = 0; i < 6; i++) setTimeout(() => G.running && G.tutorial && spawnPacket('virus', { speed: 1.3 }), i * 250)
    },
  },
  {
    icon: 'route',
    text: 'Répartis le trafic entre tes serveurs',
    target: 'shop-smartLB',
    trigger: 'shop',
    enter: () => ensureMoney(SHOP.find((i) => i.key === 'smartLB').cost),
  },
  {
    icon: 'refresh',
    text: 'Panne ! Clique vite sur le serveur pour le redémarrer',
    target3d: 'rack',
    trigger: 'reboot',
    enter: () => {
      const s = G.servers[0]
      if (!s) return
      useGame.setState({ selectedId: null })
      s.status = 'down'
      s.reboot = 0
      G.tutRack = s.id
      burst(rackTop(s), '#ff8800', 40, 6, 1.2)
      G.shake = 1
      sfx.crash()
    },
  },
  { icon: 'heart', text: 'Bravo ! Garde ta réputation au-dessus de 0.', trigger: null, last: true },
]

const TUTO_KEY = 'serverops-tuto-done'
export function tutorialDone() {
  try {
    return localStorage.getItem(TUTO_KEY) === '1'
  } catch {
    return true
  }
}
function markTutorialDone() {
  try {
    localStorage.setItem(TUTO_KEY, '1')
  } catch {
    /* stockage indisponible : on ignore */
  }
}
// Bouton « Jouer » : la toute première fois, on passe par la simulation guidée
export const play = () => startGame(!tutorialDone())
// Fin ou « Passer » : on lance la vraie partie
export function skipTutorial() {
  markTutorialDone()
  startGame(false)
}

function fresh() {
  return {
    running: false,
    paused: false,
    guidePaused: false,
    tutorial: false,
    demo: false,
    tutStep: 0,
    tutHot: null,
    tutRack: null, // serveur montré par la main pendant le tutoriel
    levelBreak: 0, // pause entre deux niveaux
    time: 0,
    money: 150,
    rep: 100,
    score: 0,
    combo: 0,
    levelScoreStart: 0,
    wave: 1,
    waveTime: WAVE_LEN,
    spawnAcc: 0,
    event: 'NORMAL',
    servers: [],
    packets: [],
    particles: [],
    floaters: [],
    upgrades: {},
    pulseCd: 0,
    pulseFlash: 0,
    autoFwCd: 0,
    shake: 0,
    rr: 0,
    bfRate: 0,
    nextId: 1,
    serverCount: 0,
    syncAcc: 0,
    stats: { served: 0, lost: 0, viruses: 0, crashes: 0 },
  }
}

export const G = fresh()

// Fermeture du menu d'un serveur (bouton ✕, Échap…) : étape du guidage
useGame.subscribe((st, prev) => {
  if (prev.selectedId != null && st.selectedId == null) {
    emit('close')
    // menu fermé trop tôt (étape Refroidir / Améliorer) : on le rouvre
    const t = G.tutorial && TUTORIAL[G.tutStep]?.trigger
    if (t === 'cool' || t === 'upgrade') setTimeout(() => TUTORIAL[G.tutStep]?.enter?.(), 0)
  }
})

/* ----------------------------- Utilitaires ----------------------------- */

const rand = (a = -1, b = 1) => a + Math.random() * (b - a)

export function burst(pos, color, n = 10, speed = 3, life = 0.8, gravity = -6, size = 1) {
  const c = new THREE.Color(color).multiplyScalar(2.2)
  for (let i = 0; i < n; i++) {
    G.particles.push({
      p: pos.clone(),
      v: new THREE.Vector3(rand(), rand(0, 1.2), rand()).multiplyScalar(speed),
      life: life * rand(0.6, 1.2),
      max: life,
      color: c,
      g: gravity,
      drag: 1.5,
      size,
    })
  }
  if (G.particles.length > 900) G.particles.splice(0, G.particles.length - 900)
}

function floater(pos, text, color = '#fff') {
  if (G.demo) return
  G.floaters.push({ pos: pos.clone(), text, color, life: 1.3, max: 1.3 })
  if (G.floaters.length > 25) G.floaters.shift()
}

function rackTop(s) {
  const [x, z] = SLOTS[s.slot]
  return new THREE.Vector3(x, 2.6, z)
}

function showBanner(title, sub = '', kind = 'info') {
  if (G.demo) return
  useGame.setState({ banner: { title, sub, kind, id: Math.random() } })
}

function mult() {
  return Math.min(3, 1 + Math.floor(G.combo / 25) * 0.5)
}

function loseRep(n, msg, pos) {
  if (G.demo) return
  if (G.tutorial) n = 0
  G.rep = Math.max(0, G.rep - n)
  floater(pos, n ? `${msg} -${n} rép.` : msg, '#ff5566')
}

export function serverCost() {
  return Math.round(180 * Math.pow(1.5, Math.max(0, G.servers.length - 2)))
}
export const upgradeCost = (s) => 100 * s.level
export const shopCost = (key) => (key === 'server' ? serverCost() : SHOP.find((i) => i.key === key).cost)

/* ------------------------------ Tutoriel ------------------------------- */

function enterTutStep(i) {
  G.tutStep = i
  useGame.setState({ tutStep: i })
  TUTORIAL[i]?.enter?.()
}

export function emit(name) {
  if (!G.tutorial) return
  const st = TUTORIAL[G.tutStep]
  if (st && st.trigger === name) {
    sfx.success()
    if (name === 'cool') G.tutHot = null
    enterTutStep(G.tutStep + 1)
  }
}

export function nextTutorial() {
  const st = TUTORIAL[G.tutStep]
  if (st?.last) skipTutorial()
  else if (st && !st.trigger) enterTutStep(G.tutStep + 1)
}

/* ----------------------------- Démarrage ------------------------------- */

function addServer(slot) {
  G.serverCount++
  const s = {
    id: G.nextId++,
    name: `SRV-${G.serverCount}`,
    slot,
    level: 1,
    load: 0,
    temp: 25,
    status: 'ok',
    maintenance: false,
    coolCd: 0,
    reboot: 0,
  }
  G.servers.push(s)
  return s
}

export function startDemo() {
  Object.assign(G, fresh())
  G.running = true
  G.demo = true
  for (let i = 0; i < 4; i++) addServer(i)
  G.upgrades.smartLB = true
  useGame.setState({ phase: 'menu', silent: true, selectedId: null, paused: false, banner: null, levelUp: null })
  sync(true)
}

export function startGame(tutorial = false) {
  Object.assign(G, fresh())
  G.running = true
  G.tutorial = tutorial
  addServer(1)
  addServer(2)
  useGame.setState({
    phase: tutorial ? 'tutorial' : 'playing',
    silent: false,
    selectedId: null,
    tutStep: 0,
    paused: false,
    levelUp: null,
  })
  coachReset(G, tutorial)
  if (tutorial) enterTutStep(0)
  sync(true)
}

export function togglePause(force) {
  if (!G.running || G.demo) return
  G.paused = force ?? !G.paused
  useGame.setState({ paused: G.paused })
}

export function openGuide(tab = null) {
  if (G.running && !G.demo && !G.paused) {
    G.guidePaused = true
    togglePause(true)
  }
  useGame.setState({ showGuide: true, guideTab: typeof tab === 'string' ? tab : null })
}

export function closeGuide() {
  if (G.guidePaused) {
    G.guidePaused = false
    togglePause(false)
  }
  useGame.setState({ showGuide: false })
}

/* ------------------------------ Paquets -------------------------------- */

function chooseTarget() {
  const active = G.servers.filter((s) => s.status === 'ok' && !s.maintenance)
  if (G.upgrades.smartLB && active.length) {
    return active.reduce((a, b) => (b.load + b.temp * 0.3 < a.load + a.temp * 0.3 ? b : a))
  }
  let pool = active
  if (!pool.length) pool = G.servers.filter((s) => !s.maintenance)
  if (!pool.length) pool = G.servers
  if (!pool.length) return null
  G.rr = (G.rr + 1) % pool.length
  return pool[G.rr]
}

export function spawnPacket(type, opts = {}) {
  const target = chooseTarget()
  const slot = target ? target.slot : 0
  const { curve, len } = curveFor(slot)
  const speed =
    opts.speed ?? (type === 'req' ? rand(6, 8) : type === 'virus' ? Math.min(5, 3 + G.wave * 0.12) * (G.event === 'DDOS' ? 0.65 : 1) : 4.5)
  G.packets.push({
    id: G.nextId++,
    type,
    t: 0,
    speed,
    curve,
    len,
    target: target?.id,
    pos: curve.getPointAt(0),
    alive: true,
    hp: type === 'virus' && G.wave >= 5 && Math.random() < 0.3 ? 2 : 1,
    checked: false,
    spin: Math.random() * 6,
  })
}

// Requêtes par seconde que les serveurs en ligne peuvent absorber
// (chaque requête ajoute 10 % de charge, un serveur en retire 16 + 10 × niveau par seconde)
function capacity() {
  return G.servers
    .filter((s) => s.status === 'ok')
    .reduce((a, s) => a + (16 + s.level * 10) / 10, 0)
}

function waveConfig() {
  const w = G.wave
  let rate = 1.3 + w * 0.45
  let virus = Math.min(0.08 + w * 0.025, 0.3)
  let gold = 0.1 // pièces : seule source de budget
  if (G.event === 'DDOS') {
    rate *= 1.15 // DDoS plus lent : le joueur doit pouvoir cliquer
    virus = 0.45
  } else if (G.event === 'BLACK_FRIDAY') {
    // Le trafic dépasse la capacité qu'avait le joueur au début de la vague :
    // il doit ajouter un serveur, améliorer ou installer le load balancer.
    rate = Math.max(rate * 1.9, G.bfRate)
    virus = 0.04
    gold = 0.16
  }
  return { rate, virus, gold }
}

function atBalancer(p) {
  if (p.type === 'req' && G.upgrades.cdn && Math.random() < 0.3) {
    p.alive = false
    G.score += 5
    G.stats.served++
    burst(p.pos, '#ffd84a', 5, 2)
    sfx.deliver()
    return
  }
  const s = G.servers.find((x) => x.id === p.target)
  const bad = !s || s.status !== 'ok' || s.maintenance
  if (bad || G.upgrades.smartLB) {
    const n = chooseTarget()
    if (n && n.id !== p.target) {
      const c = curveFor(n.slot)
      const dist = p.t * p.len
      p.curve = c.curve
      p.len = c.len
      p.t = dist / c.len
      p.target = n.id
    }
  }
}

function arrive(p) {
  p.alive = false
  const s = G.servers.find((x) => x.id === p.target)
  const at = p.pos
  if (p.type === 'req') {
    if (!s || s.status === 'down') {
      loseRep(3, 'Serveur HS !', at)
      G.stats.lost++
      G.combo = 0
      burst(at, '#ff3355', 6)
      return
    }
    if (s.load >= 100) {
      loseRep(2, 'Surcharge !', at)
      G.stats.lost++
      G.combo = 0
      burst(at, '#ffaa00', 6)
      sfx.error()
      return
    }
    s.load = Math.min(100, s.load + 10)
    G.combo++
    const m = mult()
    G.score += Math.round(10 * m)
    G.stats.served++
    burst(at, '#33ffcc', 3, 1.5, 0.5)
    sfx.deliver()
    if (G.combo % 25 === 0) {
      sfx.combo()
    }
  } else if (p.type === 'virus') {
    if (s && s.status === 'ok') {
      s.load = Math.min(100, s.load + 30 * p.hp)
      s.temp = Math.min(100, s.temp + 22 * p.hp)
    }
    loseRep(4, '🦠 Infection !', at)
    coachEvent(G, 'infect')
    G.combo = 0
    burst(at, '#ff2244', 14, 4)
    sfx.hit()
    G.shake = Math.max(G.shake, 0.4)
  } else if (p.type === 'gold') {
    G.money += COIN_AUTO
    floater(at, `+${COIN_AUTO} $`, '#ffd84a')
  }
}

function killVirus(p, auto = false) {
  p.alive = false
  G.score += auto ? 10 : 25
  G.stats.viruses++
  burst(p.pos, '#ff2244', 20, 5)
  floater(p.pos, auto ? 'Bloqué' : 'Détruit !', '#ff8899')
  sfx.kill()
  if (!auto) emit('virusKill')
}

function crash(s) {
  s.status = 'down'
  s.reboot = 0
  s.maintenance = false
  G.stats.crashes++
  const top = rackTop(s)
  loseRep(6, '💥 CRASH', top)
  burst(top, '#ff8800', 40, 6, 1.2)
  G.shake = 1
  sfx.crash()
  coachEvent(G, 'crash', s)
}

function nextWave() {
  const from = G.wave
  const levelScore = G.score - G.levelScoreStart
  G.wave++
  G.waveTime = WAVE_LEN
  G.levelBreak = LEVEL_BREAK
  const bonus = levelBonus(G.wave)
  G.money += bonus
  G.levelScoreStart = G.score
  if (G.wave % 3 === 0) {
    G.event = 'DDOS'
  } else if (G.wave % 4 === 0) {
    G.event = 'BLACK_FRIDAY'
    G.bfRate = capacity() * 1.4
  } else {
    G.event = 'NORMAL'
  }
  // Pluie de pièces pour fêter le nouveau niveau
  for (let i = 0; i < 4; i++) setTimeout(() => G.running && !G.demo && spawnPacket('gold'), LEVEL_BREAK * 1000 + 300 + i * 350)
  // Grand écran « Niveau X → Niveau Y » (voir LevelUp dans HUD.jsx)
  if (!G.demo) {
    useGame.setState({
      levelUp: { from, to: G.wave, bonus, levelScore, score: G.score, event: G.event, id: Math.random() },
    })
  }
  sfx.wave()
  coachEvent(G, 'wave')
}

function gameOver() {
  G.running = false
  coachFinish()
  const st = useGame.getState()
  const best = Math.max(st.best, G.score)
  saveBest(best)
  sync(true)
  useGame.setState({ phase: 'gameover', best, selectedId: null })
  sfx.lose()
}

/* ----------------------------- Boucle -------------------------------- */

// Menu d'un serveur ouvert = jeu figé (le joueur règle tranquillement).
// Seuls les effets visuels (particules, textes) continuent de bouger.
export const menuOpen = () => !G.demo && useGame.getState().selectedId != null

function updateEffects(dt) {
  for (const p of G.particles) {
    p.life -= dt
    p.v.y += p.g * dt
    p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt))
    p.p.addScaledVector(p.v, dt)
    if (p.p.y < 0.05 && p.g < 0) {
      p.p.y = 0.05
      p.v.y *= -0.4
    }
  }
  G.particles = G.particles.filter((p) => p.life > 0)
  for (const f of G.floaters) f.life -= dt
  G.floaters = G.floaters.filter((f) => f.life > 0)
}

export function update(dt) {
  if (!G.running || G.paused) return
  dt = Math.min(dt, 0.05)
  if (G.levelBreak > 0 && !menuOpen()) G.levelBreak = Math.max(0, G.levelBreak - dt)
  if (menuOpen() || G.levelBreak > 0) {
    updateEffects(dt)
    G.shake = Math.max(0, G.shake - dt * 2.5)
    G.syncAcc += dt
    if (G.syncAcc >= 0.1) sync(true)
    return
  }
  G.time += dt

  if (!G.tutorial && !G.demo) {
    G.waveTime -= dt
    if (G.waveTime <= 0) nextWave()
  }

  // Génération des paquets
  let cfg
  if (G.tutorial) cfg = { rate: 0.8, virus: 0, gold: 0 } // calme pendant le tutoriel
  else if (G.demo) cfg = { rate: 2.6, virus: 0.12, gold: 0.1 }
  else cfg = waveConfig()
  G.spawnAcc += cfg.rate * dt
  while (G.spawnAcc >= 1) {
    G.spawnAcc -= 1
    const r = Math.random()
    spawnPacket(r < cfg.virus ? 'virus' : r < cfg.virus + cfg.gold ? 'gold' : 'req')
  }
  // Tutoriel : la pièce / le virus à cliquer est passé sans clic → on en relance un
  if (G.tutorial) {
    const t3 = TUTORIAL[G.tutStep]?.target3d
    if (t3 === 'coin' && !G.packets.some((p) => p.alive && p.type === 'gold')) spawnPacket('gold', { speed: 1.2 })
    if (t3 === 'virus' && !G.packets.some((p) => p.alive && p.type === 'virus')) spawnPacket('virus', { speed: 1.4 })
  }

  // Déplacement des paquets
  for (const p of G.packets) {
    if (!p.alive) continue
    p.t += (p.speed * dt) / p.len
    if (p.t >= 1) {
      p.curve.getPointAt(1, p.pos)
      arrive(p)
      continue
    }
    p.curve.getPointAt(p.t, p.pos)
    if (!p.checked && p.pos.z >= BALANCER.z) {
      p.checked = true
      atBalancer(p)
    }
  }
  G.packets = G.packets.filter((p) => p.alive)

  // Serveurs : charge, température, pannes
  for (const s of G.servers) {
    s.coolCd = Math.max(0, s.coolCd - dt)
    if (s.status === 'down') {
      s.load = Math.max(0, s.load - 40 * dt)
      s.temp = Math.max(25, s.temp - 6 * dt)
      if (Math.random() < dt * 5) burst(rackTop(s), '#ffbb33', 3, 2.5, 0.5)
      if (G.demo && Math.random() < dt * 0.5) {
        s.status = 'ok'
        s.temp = 35
      }
      continue
    }
    const k = s.maintenance ? 2 : 1
    s.load = Math.max(0, s.load - (16 + s.level * 10) * k * dt)
    const cool = (G.upgrades.cooling ? 16 : 8) * k
    if (s.load > 65) s.temp += (s.load - 65) * 0.55 * dt
    else s.temp -= cool * dt
    s.temp = Math.min(100, Math.max(25, s.temp))
    if (G.tutorial && G.tutHot === s.id && s.temp < 88) s.temp = 88
    if ((G.tutorial || G.demo) && s.temp > 95) s.temp = 95
    if (s.temp > 75 && Math.random() < (dt * (s.temp - 70)) / 3) {
      const top = rackTop(s)
      G.particles.push({
        p: top.clone().add(new THREE.Vector3(rand(-0.4, 0.4), 0, rand(-0.3, 0.3))),
        v: new THREE.Vector3(rand(-0.2, 0.2), rand(0.8, 1.4), rand(-0.2, 0.2)),
        life: 1.6,
        max: 1.6,
        color: new THREE.Color(s.temp > 90 ? '#553333' : '#555a66'),
        g: 0.4,
        drag: 0.5,
        size: 2.4,
      })
    }
    if (s.temp >= 100) crash(s)
  }

  // Pare-feu automatique
  if (G.upgrades.autoFirewall) {
    G.autoFwCd -= dt
    if (G.autoFwCd <= 0) {
      const v = G.packets.filter((p) => p.alive && p.type === 'virus').sort((a, b) => b.t - a.t)[0]
      if (v) {
        killVirus(v, true)
        G.autoFwCd = 2
      } else G.autoFwCd = 0.3
    }
  }

  // Particules et textes flottants
  updateEffects(dt)

  G.pulseCd = Math.max(0, G.pulseCd - dt)
  G.shake = Math.max(0, G.shake - dt * 2.5)
  if (!G.tutorial && !G.demo && G.rep <= 0) {
    gameOver()
    return
  }
  G.rep = Math.min(100, G.rep + 0.5 * dt)

  // Conseils du coach (première partie uniquement)
  if (!G.tutorial && !G.demo) coachUpdate(G, dt)

  G.syncAcc += dt
  if (G.syncAcc >= 0.1) sync(true)
}

export function sync() {
  G.syncAcc = 0
  useGame.setState({
    snap: {
      money: G.money,
      rep: G.rep,
      score: G.score,
      wave: G.wave,
      waveTime: G.waveTime,
      combo: G.combo,
      mult: mult(),
      pulseCd: G.pulseCd,
      event: G.event,
      upgrades: { ...G.upgrades },
      stats: { ...G.stats },
      servers: G.servers.map((s) => ({ ...s })),
      serverCost: serverCost(),
    },
  })
}

/* ------------------------- Actions du joueur ------------------------- */

const playable = () => G.running && !G.paused && !G.demo
const findServer = (id) => G.servers.find((s) => s.id === id)

export function clickPacket(id) {
  if (!playable()) return
  const p = G.packets.find((x) => x.id === id && x.alive)
  if (!p) return
  if (p.type === 'virus') {
    p.hp--
    burst(p.pos, '#ff4466', 8, 3)
    sfx.zap()
    if (p.hp <= 0) killVirus(p)
  } else if (p.type === 'gold') {
    p.alive = false
    G.money += COIN_CLICK
    G.score += 50
    burst(p.pos, '#ffd84a', 24, 5)
    floater(p.pos, `+${COIN_CLICK} $`, '#ffd84a')
    sfx.gold()
    emit('coin')
  }
  sync()
}

export function selectServer(id) {
  if (!playable()) return
  useGame.setState({ selectedId: id })
  sfx.click()
  emit('select')
  const s = findServer(id)
  if (s?.status === 'down') rebootClick(id)
}

export function coolServer(id) {
  const s = findServer(id)
  if (!playable() || !s || s.status !== 'ok') return
  if (s.coolCd > 0) return sfx.error()
  s.temp = Math.max(25, s.temp - 50)
  s.coolCd = COOL_CD
  // l'air froid monte de la dalle perforée devant le rack
  const [vx, vz] = SLOTS[s.slot]
  for (let i = 0; i < 45; i++) {
    G.particles.push({
      p: new THREE.Vector3(vx + rand(-0.6, 0.6), 0.05, vz + 1.2 + rand(-0.25, 0.25)),
      v: new THREE.Vector3(rand(-0.3, 0.3), rand(2, 4), rand(-0.6, 0)),
      life: rand(0.7, 1.2),
      max: 1.2,
      color: new THREE.Color('#bfe6ff'),
      g: 0,
      drag: 1.2,
      size: 1.6,
    })
  }
  floater(rackTop(s), '-50 °C', '#aaddff')
  sfx.cool()
  emit('cool')
  coachEvent(G, 'cool')
  sync()
}

export function toggleMaintenance(id) {
  const s = findServer(id)
  if (!playable() || !s || s.status !== 'ok') return
  s.maintenance = !s.maintenance
  floater(rackTop(s), s.maintenance ? 'Maintenance' : 'En ligne', '#66aaff')
  sfx.click(s.maintenance ? 0.8 : 1.3)
  sync()
}

export function upgradeServer(id) {
  const s = findServer(id)
  if (!playable() || !s || s.level >= MAX_LEVEL) return
  const cost = upgradeCost(s)
  if (G.money < cost) return sfx.error()
  G.money -= cost
  s.level++
  burst(rackTop(s), '#ffd84a', 30, 4)
  floater(rackTop(s), `Niveau ${s.level}`, '#ffd84a')
  sfx.buy()
  emit('upgrade')
  coachEvent(G, 'upgrade', s)
  sync()
}

export function rebootClick(id) {
  const s = findServer(id)
  if (!playable() || !s || s.status !== 'down') return
  s.reboot += 0.25
  burst(rackTop(s), '#66ccff', 8, 3, 0.5)
  sfx.click(1 + s.reboot)
  if (s.reboot >= 1) {
    s.status = 'ok'
    s.temp = 35
    s.load = 0
    s.reboot = 0
    floater(rackTop(s), 'Redémarré', '#66ffaa')
    burst(rackTop(s), '#66ffaa', 30, 4)
    sfx.boot()
    emit('reboot')
    coachEvent(G, 'reboot')
  }
  sync()
}

export function buy(key, slot) {
  if (!playable()) return
  if (key === 'server') {
    const used = new Set(G.servers.map((s) => s.slot))
    const free = slot !== undefined && !used.has(slot) ? slot : SLOTS.findIndex((_, i) => !used.has(i))
    if (free < 0) return sfx.error()
    const cost = serverCost()
    if (G.money < cost) {
      floater(new THREE.Vector3(SLOTS[free][0], 1, SLOTS[free][1]), 'Pas assez de $ !', '#ff5566')
      return sfx.error()
    }
    G.money -= cost
    const s = addServer(free)
    burst(rackTop(s), '#33ffcc', 40, 5)
    sfx.buy()
    useGame.setState({ selectedId: s.id })
    emit('buy')
    coachEvent(G, 'buyServer')
  } else {
    const item = SHOP.find((i) => i.key === key)
    if (!item || G.upgrades[key]) return
    if (G.money < item.cost) return sfx.error()
    G.money -= item.cost
    G.upgrades[key] = true
    sfx.buy()
    emit('shop')
    coachEvent(G, 'shop', key)
  }
  sync()
}

export function pulse() {
  if (!playable()) return
  if (G.pulseCd > 0) return sfx.error()
  G.pulseCd = PULSE_CD
  G.pulseFlash = 1
  G.shake = Math.max(G.shake, 0.5)
  let n = 0
  for (const p of G.packets) {
    if (p.alive && p.type === 'virus') {
      p.alive = false
      n++
      burst(p.pos, '#ff7733', 14, 5)
    }
  }
  G.score += n * 15
  G.stats.viruses += n
  if (n) floater(FIREWALL.clone().setY(3), `${n} virus détruits`, '#ffaa44')
  sfx.pulse()
  emit('pulse')
  coachEvent(G, 'pulse')
  sync()
}

/* =========================================================================
   COACH — guidage de la PREMIÈRE vraie partie
   -------------------------------------------------------------------------
   Au lieu de longs textes : une flèche pointe le bon bouton de l'interface,
   le bouton s'illumine, et une phrase courte explique quoi faire.
   Chaque conseil = { target, text, tag }
     target : valeur de l'attribut data-guide du bouton visé (voir HUD.jsx)
              ou null (bulle simple en haut de l'écran)
     text   : une phrase courte
     tag    : le concept appris (ex. « Scalabilité horizontale »)
   Anti-spam : un conseil à la fois, 12 s minimum entre deux.
   Après la première partie (game over), le coach ne revient plus.
   ========================================================================= */

// Le guidage est ACTIF par défaut, à chaque partie.
// Le joueur peut le couper avec le bouton « Guidage » en haut à droite.
const GUIDE_KEY = 'serverops-guide'

export function guideEnabled() {
  try {
    return localStorage.getItem(GUIDE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setGuide(on) {
  try {
    localStorage.setItem(GUIDE_KEY, on ? 'on' : 'off')
  } catch {
    /* stockage indisponible : on ignore */
  }
  C.active = on && G.running && !G.tutorial && !G.demo
  useGame.setState({ guideOn: on, coachTip: null })
}

export const toggleGuide = () => setGuide(!guideEnabled())
export const disableCoach = () => setGuide(false)

export function dismissTip() {
  C.showTime = 0
  useGame.setState({ coachTip: null })
}

// Écran d'accueil du premier jeu : le jeu attend que le joueur clique « C'est parti »
export function closeCoachIntro() {
  G.paused = false
  useGame.setState({ coachIntro: false })
}

const MIN_GAP = 12
const SHOW_FOR = 9

const C = {}

function coachState() {
  return {
    active: false,
    gap: 4,
    showTime: 0,
    tip: null,
    avgLoad: 0,
    lostWindow: [],
    lastLost: 0,
    hotTime: 0,
    infections: 0,
    seen: {},
    cd: {},
    didH: false,
    didV: false,
    time: 0,
  }
}
Object.assign(C, coachState())

export function coachReset(G, tutorial) {
  Object.assign(C, coachState())
  C.active = !tutorial && !G.demo && guideEnabled()
  useGame.setState({ coachTip: null, coachIntro: false, guideOn: guideEnabled() })
}

export function coachFinish() {
  C.active = false
  useGame.setState({ coachTip: null, coachIntro: false })
}

function show(tip, { cooldown = 40, max = 2, force = false, duration = SHOW_FOR } = {}) {
  if (!C.active) return false
  if ((C.seen[tip.id] || 0) >= max) return false
  if ((C.cd[tip.id] || 0) > 0) return false
  if (!force && (C.gap > 0 || C.showTime > 0)) return false
  C.seen[tip.id] = (C.seen[tip.id] || 0) + 1
  C.cd[tip.id] = cooldown
  C.gap = MIN_GAP
  C.showTime = duration
  C.tip = tip
  // Les boutons Refroidir / Améliorer / Redémarrer n'existent que si le
  // serveur est sélectionné : on le sélectionne pour que la flèche le montre.
  if (tip.serverId) useGame.setState({ selectedId: tip.serverId })
  useGame.setState({ coachTip: { ...tip, uid: Math.random() } })
  return true
}

// Le joueur a fait l'action montrée : on enlève la flèche et on félicite.
function done(target, okTip) {
  if (C.tip && C.showTime > 0 && C.tip.target === target) {
    C.showTime = 0
    C.tip = null
    useGame.setState({ coachTip: null })
  }
  if (okTip) show(okTip, { cooldown: 999, max: 1, force: true, duration: 3 })
}

const hasFreeSlot = () => {
  const used = new Set(G.servers.map((s) => s.slot))
  return SLOTS.some((_, i) => !used.has(i))
}
const priceOf = (key) => SHOP.find((i) => i.key === key)?.cost ?? Infinity

function scalingTip() {
  const canH = hasFreeSlot() && G.money >= serverCost()
  const target = G.servers
    .filter((s) => s.status === 'ok' && s.level < MAX_LEVEL)
    .sort((a, b) => b.load - a.load)[0]
  const canV = target && G.money >= upgradeCost(target)

  if (canH && (!canV || G.servers.length <= 3 || !C.didH)) {
    show(
      { id: 'scale-h', target: 'shop-server', text: 'Ajoute un serveur', tag: 'Scalabilité horizontale' },
      { cooldown: 40, max: 3 },
    )
  } else if (canV) {
    show(
      { id: 'scale-v', target: 'upgrade', serverId: target.id, text: `Améliore ${target.name}`, tag: 'Scalabilité verticale' },
      { cooldown: 40, max: 3 },
    )
  }
}

export function coachUpdate(G, dt) {
  if (!C.active) return
  C.time += dt
  C.gap = Math.max(0, C.gap - dt)
  for (const k in C.cd) C.cd[k] = Math.max(0, C.cd[k] - dt)
  if (C.showTime > 0) {
    C.showTime -= dt
    if (C.showTime <= 0) {
      C.tip = null
      useGame.setState({ coachTip: null })
    }
  }

  const online = G.servers.filter((s) => s.status === 'ok' && !s.maintenance)
  const load = online.length ? online.reduce((a, s) => a + s.load, 0) / online.length : 100
  C.avgLoad += (load - C.avgLoad) * Math.min(1, dt * 0.8)

  if (G.stats.lost > C.lastLost) {
    for (let i = C.lastLost; i < G.stats.lost; i++) C.lostWindow.push(C.time)
    C.lastLost = G.stats.lost
  }
  C.lostWindow = C.lostWindow.filter((t) => C.time - t < 8)

  const viruses = G.packets.filter((p) => p.alive && p.type === 'virus').length
  const hot = G.servers.find((s) => s.status === 'ok' && s.temp > 80)
  C.hotTime = hot ? C.hotTime + dt : 0

  // 1. Beaucoup de virus
  if (viruses >= 4 || (G.event === 'DDOS' && viruses >= 2)) {
    if (G.pulseCd <= 0) {
      show({ id: 'pulse', target: 'pulse', text: 'Pare-feu !', tag: G.event === 'DDOS' ? 'Attaque DDoS' : 'Pare-feu' }, { cooldown: 30, max: 3 })
      return
    }
    if (!G.upgrades.autoFirewall && G.money >= priceOf('autoFirewall')) {
      show({ id: 'autofw', target: 'shop-autoFirewall', text: 'Achète le pare-feu', tag: 'Pare-feu' }, { cooldown: 60, max: 2 })
      return
    }
  }

  // 2. Saturation → scalabilité
  if (C.lostWindow.length >= 3 || (C.avgLoad > 50 && C.time > 8) || (G.wave >= 2 && G.servers.length < 4)) {
    scalingTip()
    if (C.showTime > 0) return
  }

  // 3. Surchauffe
  if (C.hotTime > 1.5) {
    if (!G.upgrades.cooling && G.money >= priceOf('cooling') && (C.seen.hot || 0) >= 1) {
      show({ id: 'cooling', target: 'shop-cooling', text: 'Climatisation', tag: 'Climatisation' }, { cooldown: 60, max: 1 })
    } else {
      show({ id: 'hot', target: 'cool', serverId: hot.id, text: `Refroidis ${hot.name}`, tag: 'Surchauffe' }, { cooldown: 35, max: 3 })
    }
    return
  }

  // 4. Black Friday → CDN
  if (G.event === 'BLACK_FRIDAY' && !G.upgrades.cdn && G.money >= priceOf('cdn')) {
    show({ id: 'cdn', target: 'shop-cdn', text: 'Active le cache', tag: 'CDN' }, { cooldown: 60, max: 1 })
    return
  }

  // 5. Charge mal répartie → load balancer
  if (!G.upgrades.smartLB && online.length >= 3 && G.money >= priceOf('smartLB')) {
    const loads = online.map((s) => s.load)
    if (Math.max(...loads) - Math.min(...loads) > 55) {
      show({ id: 'smartlb', target: 'shop-smartLB', text: 'Répartis le trafic', tag: 'Load balancer' }, { cooldown: 60, max: 1 })
      return
    }
  }

  // 6. Argent qui dort → se préparer
  if (G.money >= 350 && C.time > 20) scalingTip()
}

export function coachEvent(G, name, data) {
  if (!C.active) return
  if (name === 'wave') {
    // nouvelle vague : on retire l'ancien conseil
    C.showTime = 0
    C.gap = 0
    C.tip = null
    useGame.setState({ coachTip: null })
  }
  if (name === 'wave' && G.event === 'BLACK_FRIDAY') {
    // Black Friday : montrer tout de suite comment augmenter la capacité
    scalingTip()
    if (!C.tip && !G.upgrades.smartLB && G.money >= priceOf('smartLB')) {
      show({ id: 'bf-lb', target: 'shop-smartLB', text: 'Répartis le trafic', tag: 'Black Friday' }, { cooldown: 999, max: 1 })
    }
  } else if (name === 'wave' && G.event === 'DDOS') {
    show({ id: 'ddos', target: 'pulse', text: 'Pare-feu !', tag: 'DDoS' }, { cooldown: 999, max: 2, force: true })
  } else if (name === 'crash') {
    show({ id: 'crash', target: 'reboot', serverId: data.id, text: 'Redémarre', tag: 'Panne' }, { cooldown: 60, max: 2, force: true })
  } else if (name === 'infect') {
    C.infections++
  } else if (name === 'buyServer') {
    C.didH = true
    done('shop-server')
  } else if (name === 'upgrade') {
    C.didV = true
    done('upgrade')
  } else if (name === 'shop') {
    done(`shop-${data}`)
  } else if (name === 'pulse' || name === 'cool' || name === 'reboot') {
    done(name)
  }
}
