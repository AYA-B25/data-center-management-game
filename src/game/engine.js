import * as THREE from 'three'
import { useGame, saveBest } from './store'
import { sfx } from './sound'

/* =========================================================================
   MOTEUR DU JEU — ServerOps 3D
   Toute la simulation vit dans l'objet mutable G (pas de re-render React
   à chaque frame). Les composants 3D lisent G dans useFrame, l'interface
   lit un "snapshot" synchronisé dans le store zustand.
   ========================================================================= */

export const WAVE_LEN = 25
export const PULSE_CD = 12
export const COOL_CD = 4
export const MAX_LEVEL = 3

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
  { key: 'server', icon: 'server', color: '#2f7de1', name: 'Nouveau serveur', desc: 'Scalabilité horizontale : plus de serveurs = plus de capacité.' },
  { key: 'smartLB', icon: 'route', color: '#3bb273', name: 'Load balancer intelligent', cost: 250, desc: 'Chaque requête va au serveur le moins chargé.' },
  { key: 'cooling', icon: 'snow', color: '#4fb3d9', name: 'Climatisation', cost: 200, desc: 'Les serveurs refroidissent 2× plus vite.' },
  { key: 'cdn', icon: 'bolt', color: '#f2c230', name: 'Cache CDN', cost: 300, desc: '30 % des requêtes sont servies par le cache, sans charger les serveurs.' },
  { key: 'autoFirewall', icon: 'shield', color: '#e04848', name: 'Pare-feu automatique', cost: 400, desc: 'Détruit tout seul un virus toutes les 2 secondes.' },
]

export const TUTORIAL = [
  {
    title: 'Bienvenue, admin !',
    text: "Tu gères le datacenter de ServerOps. Les requêtes des utilisateurs (petites boules bleues) partent d'Internet, traversent le pare-feu puis le load balancer, et arrivent sur tes serveurs.",
    trigger: null,
  },
  {
    title: 'Regarde autour de toi',
    text: 'Maintiens le clic gauche et fais glisser pour tourner la caméra. Molette = zoom.',
    trigger: 'camera',
  },
  {
    title: 'Sélectionne un serveur',
    text: 'Clique sur un rack. Ses LEDs indiquent la charge : vert = OK, orange = chargé, rouge = surchargé.',
    trigger: 'select',
  },
  {
    title: 'Un virus arrive !',
    text: "Les gros pics rouges sont des virus. Clique dessus pour les détruire avant qu'ils infectent un serveur.",
    trigger: 'virusKill',
    enter: () => spawnPacket('virus', { speed: 1.6 }),
  },
  {
    title: 'Surchauffe !',
    text: 'SRV-1 chauffe (fumée + tremblement). Sélectionne-le et clique sur « Refroidir » (ou touche C).',
    trigger: 'cool',
    enter: () => {
      const s = G.servers[0]
      if (s) {
        s.temp = 92
        G.tutHot = s.id
      }
    },
  },
  {
    title: 'Scalabilité',
    text: "Plus de trafic = plus de serveurs. Clique sur un emplacement vide au sol (+) ou sur « Nouveau serveur » dans la boutique.",
    trigger: 'buy',
    enter: () => {
      G.money = Math.max(G.money, 220)
    },
  },
  {
    title: 'Attaque DDoS !',
    text: "Une vague de virus arrive ! Appuie sur ESPACE (ou le bouton Pare-feu) pour tous les détruire d'un coup.",
    trigger: 'pulse',
    enter: () => {
      G.pulseCd = 0
      for (let i = 0; i < 8; i++) setTimeout(() => G.running && G.tutorial && spawnPacket('virus', { speed: 1.4 }), i * 250)
    },
  },
  {
    title: 'Prêt pour la production !',
    text: 'Garde ta réputation au-dessus de 0 : chaque requête perdue ou virus qui passe la fait baisser. Survis au plus de vagues possible !',
    trigger: null,
    last: true,
  },
]

function fresh() {
  return {
    running: false,
    paused: false,
    guidePaused: false,
    tutorial: false,
    demo: false,
    tutStep: 0,
    tutHot: null,
    time: 0,
    money: 150,
    rep: 100,
    score: 0,
    combo: 0,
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
    nextId: 1,
    serverCount: 0,
    syncAcc: 0,
    stats: { served: 0, lost: 0, viruses: 0, crashes: 0 },
  }
}

export const G = fresh()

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
  return Math.round(120 * Math.pow(1.45, Math.max(0, G.servers.length - 2)))
}
export const upgradeCost = (s) => 90 * s.level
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
  if (st?.last) startGame(false)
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
  useGame.setState({ phase: 'menu', silent: true, selectedId: null, paused: false, banner: null })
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
  })
  if (tutorial) enterTutStep(0)
  else showBanner('Vague 1', 'Les premiers utilisateurs arrivent !')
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
    opts.speed ?? (type === 'req' ? rand(6, 8) : type === 'virus' ? 3.2 + G.wave * 0.15 : 4.5)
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

function waveConfig() {
  const w = G.wave
  let rate = 1.3 + w * 0.45
  let virus = Math.min(0.08 + w * 0.025, 0.3)
  let gold = 0.035
  if (G.event === 'DDOS') {
    rate *= 1.5
    virus = 0.6
  } else if (G.event === 'BLACK_FRIDAY') {
    rate *= 1.9
    virus = 0.04
    gold = 0.09
  }
  return { rate, virus, gold }
}

function atBalancer(p) {
  if (p.type === 'req' && G.upgrades.cdn && Math.random() < 0.3) {
    p.alive = false
    G.money += 3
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
    G.money += 4
    G.stats.served++
    burst(at, '#33ffcc', 3, 1.5, 0.5)
    sfx.deliver()
    if (G.combo % 25 === 0) {
      floater(at, `COMBO x${m} !`, '#ffd84a')
      sfx.combo()
    }
  } else if (p.type === 'virus') {
    if (s && s.status === 'ok') {
      s.load = Math.min(100, s.load + 30 * p.hp)
      s.temp = Math.min(100, s.temp + 22 * p.hp)
    }
    loseRep(4, '🦠 Infection !', at)
    G.combo = 0
    burst(at, '#ff2244', 14, 4)
    sfx.hit()
    G.shake = Math.max(G.shake, 0.4)
  } else if (p.type === 'gold') {
    G.money += 15
    floater(at, '+15$', '#ffd84a')
  }
}

function killVirus(p, auto = false) {
  p.alive = false
  G.score += auto ? 10 : 25
  G.money += 3
  G.stats.viruses++
  burst(p.pos, '#ff2244', 20, 5)
  floater(p.pos, auto ? 'Bloqué' : '+25', '#ff8899')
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
  showBanner(`💥 ${s.name} est tombé !`, 'Clique dessus plusieurs fois pour le redémarrer', 'danger')
}

function nextWave() {
  G.wave++
  G.waveTime = WAVE_LEN
  const bonus = 30 + G.wave * 10
  G.money += bonus
  if (G.wave % 3 === 0) {
    G.event = 'DDOS'
    showBanner(`⚠️ Vague ${G.wave} : ATTAQUE DDoS !`, 'Une nuée de virus arrive — prépare le pare-feu (ESPACE) !', 'danger')
  } else if (G.wave % 4 === 0) {
    G.event = 'BLACK_FRIDAY'
    showBanner(`Vague ${G.wave} : BLACK FRIDAY`, 'Trafic ×2 ! Attrape les pièces dorées', 'gold')
  } else {
    G.event = 'NORMAL'
    showBanner(`Vague ${G.wave}`, `Bonus de vague : +${bonus}$`)
  }
  sfx.wave()
}

function gameOver() {
  G.running = false
  const st = useGame.getState()
  const best = Math.max(st.best, G.score)
  saveBest(best)
  sync(true)
  useGame.setState({ phase: 'gameover', best, selectedId: null })
  sfx.lose()
}

/* ----------------------------- Boucle -------------------------------- */

export function update(dt) {
  if (!G.running || G.paused) return
  dt = Math.min(dt, 0.05)
  G.time += dt

  if (!G.tutorial && !G.demo) {
    G.waveTime -= dt
    if (G.waveTime <= 0) nextWave()
  }

  // Génération des paquets
  let cfg
  if (G.tutorial) cfg = { rate: 0.9, virus: 0, gold: 0.02 }
  else if (G.demo) cfg = { rate: 2.6, virus: 0.12, gold: 0.03 }
  else cfg = waveConfig()
  G.spawnAcc += cfg.rate * dt
  while (G.spawnAcc >= 1) {
    G.spawnAcc -= 1
    const r = Math.random()
    spawnPacket(r < cfg.virus ? 'virus' : r < cfg.virus + cfg.gold ? 'gold' : 'req')
  }
  if (G.tutorial && TUTORIAL[G.tutStep]?.trigger === 'virusKill' && !G.packets.some((p) => p.alive && p.type === 'virus')) {
    spawnPacket('virus', { speed: 1.6 })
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

  // Particules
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

  G.pulseCd = Math.max(0, G.pulseCd - dt)
  G.shake = Math.max(0, G.shake - dt * 2.5)
  if (!G.tutorial && !G.demo && G.rep <= 0) {
    gameOver()
    return
  }
  G.rep = Math.min(100, G.rep + 0.5 * dt)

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
    G.money += 40
    G.score += 50
    burst(p.pos, '#ffd84a', 24, 5)
    floater(p.pos, '+40 $', '#ffd84a')
    sfx.gold()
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
  } else {
    const item = SHOP.find((i) => i.key === key)
    if (!item || G.upgrades[key]) return
    if (G.money < item.cost) return sfx.error()
    G.money -= item.cost
    G.upgrades[key] = true
    sfx.buy()
    showBanner(`${item.name} installé`, item.desc, 'gold')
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
  sync()
}
