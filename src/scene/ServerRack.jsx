import { Fragment, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Edges, Html, useGLTF } from '@react-three/drei'
import { G, SLOTS, BALANCER, curveFor, selectServer } from '../game/engine'
import { useGame } from '../game/store'
import { ServerMenu } from '../ui/HUD'
import { RACK_URL, MODELS, normalize } from './models'
import { ventTexture } from './textures'

const GREEN = new THREE.Color('#2ecc71')
const ORANGE = new THREE.Color('#f39c12')
const RED = new THREE.Color('#e74c3c')
const BLUE = new THREE.Color('#3498db')
const DEAD = new THREE.Color('#1a0d0d')
const COOL_AIR = new THREE.Color('#9fd3ff')
const HOT_AIR = new THREE.Color('#ff6a2a')
const MAINT_TINT = new THREE.Color('#5d8fd6')

// Couleurs réelles des câbles réseau (une par emplacement)
const CABLE_COLORS = ['#2f7de1', '#f2c230', '#3bb273', '#e67e22', '#8e44ad', '#2f7de1', '#f2c230', '#3bb273']

// Le rack Sketchfab est une baie 42U fine et profonde : on le fait un peu plus grand
const rackHeight = () => (RACK_URL === MODELS.rackHD ? 3 : 2.4)
const findServer = (id) => G.servers.find((v) => v.id === id)

// Couleur selon la charge : vert -> orange -> rouge
function loadColor(s, out) {
  if (s.status === 'down') return out.copy(DEAD)
  if (s.maintenance) return out.copy(BLUE)
  const l = s.load / 100
  if (l < 0.5) return out.copy(GREEN).lerp(ORANGE, l * 2)
  return out.copy(ORANGE).lerp(RED, (l - 0.5) * 2)
}

/* Prépare une copie du modèle de rack pour une instance :
   matériaux clonés (teinte individuelle) + pièce « tiroir » animable */
function useRack() {
  const { scene } = useGLTF(RACK_URL)
  return useMemo(() => {
    const r = normalize(scene, { height: rackHeight(), cloneMaterials: true })
    let drawer = null
    const doorParts = []
    r.object.traverse((o) => {
      if (!o.isMesh) return
      if (/door/i.test(o.name)) doorParts.push(o)
      else if (!drawer && /server_\d|servers_\d|1u|2u|nas/i.test(o.name)) drawer = o
    })

    // Porte : on rattache ses pièces à un pivot placé sur la charnière (bord gauche, face avant)
    let door = null
    if (doorParts.length) {
      const box = new THREE.Box3()
      doorParts.forEach((m) => box.expandByObject(m))
      door = new THREE.Group()
      door.position.set(box.min.x, 0, box.max.z)
      r.object.add(door)
      r.object.updateMatrixWorld(true)
      doorParts.forEach((m) => door.attach(m))
    }
    if (drawer) {
      const p = drawer.parent
      const a = p.worldToLocal(new THREE.Vector3(0, 0, 0))
      const b = p.worldToLocal(new THREE.Vector3(0, 0, 0.55))
      drawer.userData.delta = b.sub(a)
      drawer.userData.orig = drawer.position.clone()
    }
    return { ...r, drawer, door }
  }, [scene])
}

function ServerRack({ id, slot }) {
  const [x, z] = SLOTS[slot]
  const rack = useRack()
  const { size } = rack
  const front = size.z / 2

  const group = useRef()
  const beaconLight = useRef()
  const beaconDome = useRef()
  const beaconSpin = useRef()
  const vent = useRef()
  const anim = useRef({ y: 9, vy: 0, drawer: 0 })
  const col = useMemo(() => new THREE.Color(), [])
  const tmp = useMemo(() => new THREE.Color(), [])
  const ledMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), [])
  const stripMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), [])
  const ventMat = useMemo(() => new THREE.MeshStandardMaterial({ map: ventTexture(), roughness: 0.7 }), [])

  const selected = useGame((s) => s.selectedId === id)
  const info = useGame((s) => {
    const v = s.snap.servers.find((q) => q.id === id)
    if (!v) return 'ok|1|SRV|0|0|25'
    const st = v.status === 'down' ? 'down' : v.temp > 82 ? 'hot' : v.maintenance ? 'maint' : 'ok'
    return `${st}|${v.level}|${v.name}|${Math.round(v.reboot * 4)}|${Math.round(v.load)}|${Math.round(v.temp)}`
  })
  const [state, levelStr, name, rebootClicks, loadStr, tempStr] = info.split('|')
  const level = Number(levelStr)
  const cpu = Number(loadStr)
  const temp = Number(tempStr)
  const cpuColor = cpu < 50 ? 'var(--green)' : cpu < 80 ? 'var(--yellow)' : 'var(--red)'
  const tempColor = temp < 60 ? '#4fb3d9' : temp < 80 ? 'var(--yellow)' : 'var(--red)'

  useFrame((st, dt) => {
    const s = findServer(id)
    if (!s || !group.current) return
    const t = st.clock.elapsedTime
    const a = anim.current

    // 1. Arrivée : le rack tombe et rebondit
    if (a.y > 0 || a.vy !== 0) {
      a.vy -= 35 * dt
      a.y += a.vy * dt
      if (a.y <= 0) {
        a.y = 0
        a.vy = Math.abs(a.vy) > 3 ? -a.vy * 0.35 : 0
      }
    }
    const shake = s.status === 'ok' && s.temp > 78 ? ((s.temp - 78) / 22) * 0.05 : 0
    group.current.position.set(x + (Math.random() - 0.5) * shake, a.y, z + (Math.random() - 0.5) * shake)

    // 2. Teinte du modèle importé : chauffe (rougeoie), panne (sombre), maintenance (bleuté)
    const heat = s.status === 'ok' ? Math.max(0, (s.temp - 65) / 35) : 0
    for (const m of rack.materials) {
      const base = m.userData.baseColor
      if (s.status === 'down') m.color.copy(base).multiplyScalar(0.3)
      else if (s.maintenance) m.color.copy(base).lerp(MAINT_TINT, 0.35)
      else m.color.copy(base)
      if (m.emissive) m.emissive.setRGB(heat * 0.55 * (1 + 0.2 * Math.sin(t * 8)), heat * 0.1, 0)
    }

    // 3. Sélection : la porte s'ouvre, puis un serveur sort comme un tiroir
    const open = selected && s.status === 'ok' ? 1 : 0
    a.door = (a.door ?? 0) + (open - (a.door ?? 0)) * Math.min(1, dt * 5)
    if (rack.door) rack.door.rotation.y = -a.door * 1.9
    const drawerTarget = rack.door ? Math.max(0, (a.door - 0.5) * 2) * open : open
    if (rack.drawer) {
      a.drawer += (drawerTarget - a.drawer) * Math.min(1, dt * 6)
      rack.drawer.position.copy(rack.drawer.userData.orig).addScaledVector(rack.drawer.userData.delta, a.drawer)
    }

    // 4. LEDs + barre lumineuse (couleur = charge, rythme = activité)
    loadColor(s, col)
    const blink = s.status === 'down' ? (Math.sin(t * 10) > 0 ? 1.5 : 0.1) : 1 + Math.sin(t * (3 + s.load / 8) + id) * 0.5
    ledMat.color.copy(col).multiplyScalar(1.6 * blink)
    stripMat.color.copy(col).multiplyScalar(1.3)

    // 5. Température (pour la dalle d'aération)
    const tp = Math.max(0.001, (s.temp - 25) / 75)

    // 6. Dalle d'aération : bleue (air froid) -> orange (air chaud)
    ventMat.color.copy(tmp.set('#ffffff')).lerp(tp > 0.5 ? HOT_AIR : COOL_AIR, 0.35 + tp * 0.5)
    ventMat.emissive.copy(tp > 0.55 ? HOT_AIR : COOL_AIR).multiplyScalar(0.08 + tp * 0.25)

    // 7. Gyrophare : orange en surchauffe, rouge en panne
    const alarm = s.status === 'down' ? 2 : s.temp > 80 ? 1 : 0
    beaconSpin.current.rotation.y += dt * (alarm ? 8 : 0)
    beaconLight.current.intensity = alarm ? 5 : 0
    beaconLight.current.color.set(alarm === 2 ? '#ff2a1a' : '#ff9a1a')
    beaconDome.current.emissive.set(alarm === 2 ? '#ff2a1a' : '#ff9a1a')
    beaconDome.current.emissiveIntensity = alarm ? 2 + Math.sin(t * 14) : 0.05
  })

  const onClick = (e) => {
    e.stopPropagation()
    if (e.delta > 6) return
    selectServer(id)
  }

  return (
    <group
      ref={group}
      position={[x, 9, z]}
      onClick={onClick}
      onPointerOver={(e) => {
        e.stopPropagation()
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => (document.body.style.cursor = 'auto')}
    >
      {/* Modèle 3D importé */}
      <primitive object={rack.object} />

      {/* Barre lumineuse sur le haut de la façade */}
      <mesh position={[0, size.y - 0.04, front + 0.01]} material={stripMat}>
        <boxGeometry args={[size.x * 0.7, 0.04, 0.02]} />
      </mesh>
      {/* Colonne de LEDs d'activité */}
      {[0.3, 0.55, 0.8, 1.05, 1.3, 1.55, 1.8].map((y) => (
        <mesh key={y} position={[-size.x / 2 + 0.07, y, front + 0.01]} material={ledMat}>
          <boxGeometry args={[0.05, 0.05, 0.02]} />
        </mesh>
      ))}
      {/* Niveau d'amélioration : pastilles dorées */}
      {Array.from({ length: level }, (_, i) => (
        <mesh key={i} position={[-0.25 + i * 0.25, size.y + 0.03, front - 0.15]}>
          <cylinderGeometry args={[0.07, 0.07, 0.04, 16]} />
          <meshStandardMaterial color="#d4a017" metalness={0.8} roughness={0.25} />
        </mesh>
      ))}

      {/* Gyrophare */}
      <group position={[size.x / 2 - 0.25, size.y, 0]}>
        <mesh position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.1, 0.11, 0.06, 16]} />
          <meshStandardMaterial color="#2b2b2b" />
        </mesh>
        <mesh position={[0, 0.12, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.14, 16]} />
          <meshStandardMaterial ref={beaconDome} color="#e67e22" emissive="#ff9a1a" emissiveIntensity={0.05} transparent opacity={0.85} />
        </mesh>
        <group ref={beaconSpin} position={[0, 0.12, 0]}>
          <pointLight ref={beaconLight} position={[0.3, 0, 0]} distance={4} intensity={0} />
        </group>
      </group>

      {/* Dalle perforée devant le rack */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, front + 0.55]} material={ventMat} receiveShadow>
        <planeGeometry args={[Math.min(1.4, size.x), 0.6]} />
      </mesh>

      {/* Au-dessus du serveur : nom + CPU + température */}
      <Html center position={[0, size.y + 0.8, 0]} zIndexRange={[10, 0]}>
        <div className={`srv-card ${state} ${selected ? 'sel' : ''}`}>
          <div className="srv-card-name">
            {state === 'down' ? `${name} HS — clique ! (${rebootClicks}/4)` : name}
          </div>
          {state !== 'down' && (
            <>
              <div className="srv-gauge">
                <i>CPU</i>
                <span className="mini"><b style={{ width: `${cpu}%`, background: cpuColor }} /></span>
                <em style={{ color: cpuColor }}>{cpu}%</em>
              </div>
              <div className="srv-gauge">
                <i>TEMP</i>
                <span className="mini"><b style={{ width: `${Math.max(0, (temp - 25) / 75) * 100}%`, background: tempColor }} /></span>
                <em style={{ color: tempColor }}>{temp}°C</em>
              </div>
            </>
          )}
        </div>
      </Html>

      {/* Sélection : contour au sol */}
      {selected && (
        <mesh position={[0, 0.03, 0.25]}>
          <boxGeometry args={[size.x + 0.4, 0.02, size.z + 1.1]} />
          <meshBasicMaterial transparent opacity={0.12} color="#ff7a1a" />
          <Edges color="#ff7a1a" />
        </mesh>
      )}
    </group>
  )
}

/* Câble réseau coloré : du load balancer jusqu'à l'arrière du rack.
   Il « s'allume » légèrement avec la charge du serveur. */
function Cable({ id, slot }) {
  const mat = useRef()
  const base = useMemo(() => new THREE.Color(CABLE_COLORS[slot]), [slot])
  const geo = useMemo(() => {
    const pts = curveFor(slot).curve.getPoints(100).filter((p) => p.z >= BALANCER.z)
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.035, 6, false)
  }, [slot])
  useFrame((st) => {
    const s = findServer(id)
    if (!s || !mat.current) return
    const m = mat.current
    if (s.status === 'down') {
      m.color.copy(base).multiplyScalar(0.25)
      m.emissive.setRGB(0, 0, 0)
    } else {
      m.color.copy(base)
      m.emissive.copy(base).multiplyScalar((s.load / 100) * (0.4 + 0.2 * Math.sin(st.clock.elapsedTime * 6)))
    }
  })
  return (
    <mesh geometry={geo} castShadow>
      <meshStandardMaterial ref={mat} color={CABLE_COLORS[slot]} roughness={0.5} />
    </mesh>
  )
}

/* Menu du serveur sélectionné : il apparaît juste à côté de son rack
   (à droite, ou à gauche pour les racks du côté droit de la salle). */
function SelectedMenu() {
  const sel = useGame((s) => s.selectedId)
  const slot = useGame((s) => s.snap.servers.find((v) => v.id === s.selectedId)?.slot)
  const phase = useGame((s) => s.phase)
  if (sel == null || slot == null || (phase !== 'playing' && phase !== 'tutorial')) return null
  const [x, z] = SLOTS[slot]
  const side = x > 0 ? 'left' : 'right'
  return (
    <Html position={[x + (side === 'right' ? 0.9 : -0.9), 1.6, z]} zIndexRange={[19, 19]}>
      <div className={`srv-menu-anchor ${side}`}>
        <ServerMenu />
      </div>
    </Html>
  )
}

export function Racks() {
  const key = useGame((s) => s.snap.servers.map((v) => `${v.id}:${v.slot}`).join('|'))
  const list = key ? key.split('|').map((k) => k.split(':').map(Number)) : []
  return (
    <>
      {list.map(([id, slot]) => (
        <Fragment key={id}>
          <ServerRack id={id} slot={slot} />
          <Cable id={id} slot={slot} />
        </Fragment>
      ))}
      <SelectedMenu />
    </>
  )
}
