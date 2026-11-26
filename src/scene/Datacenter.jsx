import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Html, Edges, useGLTF } from '@react-three/drei'
import { G, PORTAL, FIREWALL, BALANCER, SLOTS, buy, curveFor } from '../game/engine'
import { useGame } from '../game/store'
import { Model, MODELS, normalize } from './models'
import { floorTexture, wallTexture, hazardTexture, signTexture } from './textures'

// Étiquette HTML au-dessus d'un objet 3D (sous le HUD grâce au zIndexRange)
export function Label({ children, className = '', ...props }) {
  return (
    <Html center zIndexRange={[10, 0]} {...props}>
      <div className={`label3d ${className}`}>{children}</div>
    </Html>
  )
}

const setCursor = (c) => (document.body.style.cursor = c)

/* ------------------------------ La salle ------------------------------ */

function Room() {
  const floor = floorTexture()
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[27, 34]} />
        <meshStandardMaterial map={floor} roughness={0.85} metalness={0.15} />
      </mesh>
      {/* mur du fond */}
      <mesh position={[0, 3, -16.5]} receiveShadow>
        <planeGeometry args={[27, 6]} />
        <meshStandardMaterial map={wallTexture('SERVEROPS · DC-01')} roughness={0.9} />
      </mesh>
      {/* murs latéraux */}
      {[-13.5, 13.5].map((x) => (
        <mesh key={x} position={[x, 3, 0.5]} rotation-y={x < 0 ? Math.PI / 2 : -Math.PI / 2} receiveShadow>
          <planeGeometry args={[34, 6]} />
          <meshStandardMaterial map={wallTexture('')} roughness={0.9} />
        </mesh>
      ))}
      {/* plinthes */}
      <mesh position={[0, 0.08, -16.45]}>
        <boxGeometry args={[27, 0.16, 0.1]} />
        <meshStandardMaterial color="#2b313c" />
      </mesh>
    </>
  )
}

/* -------------------- Arrivée Internet (baie opérateur) -------------------- */

const PATCH_COLORS = ['#2f7de1', '#f2c230', '#e04848', '#3bb273', '#ffffff']

function UplinkCabinet() {
  const leds = useRef([])
  const ports = useMemo(() => {
    const list = []
    for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) list.push({ x: -0.72 + c * 0.16, y: 1.9 - r * 0.22, color: PATCH_COLORS[(r * 3 + c) % 5] })
    return list
  }, [])
  useFrame((st) => {
    const t = st.clock.elapsedTime
    leds.current.forEach((m, i) => m && (m.emissiveIntensity = Math.sin(t * (6 + i) + i * 2) > 0 ? 2.5 : 0.2))
  })
  return (
    <group position={[PORTAL.x, 0, PORTAL.z - 0.4]}>
      <mesh position={[0, 1.4, 0]} castShadow>
        <boxGeometry args={[2, 2.8, 0.7]} />
        <meshStandardMaterial color="#20252d" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* panneau de brassage : câbles colorés */}
      {ports.map((p, i) => (
        <mesh key={i} position={[p.x, p.y, 0.4]}>
          <boxGeometry args={[0.07, 0.07, 0.12]} />
          <meshStandardMaterial color={p.color} roughness={0.5} />
        </mesh>
      ))}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} position={[-0.7 + i * 0.12, 0.7, 0.36]}>
          <boxGeometry args={[0.05, 0.05, 0.02]} />
          <meshStandardMaterial ref={(m) => (leds.current[i] = m)} color="#113322" emissive="#33ff77" emissiveIntensity={1} />
        </mesh>
      ))}
      <mesh position={[0, 3.15, 0.36]}>
        <planeGeometry args={[1.8, 0.45]} />
        <meshBasicMaterial map={signTexture('INTERNET', '#ff7a1a')} toneMapped={false} />
      </mesh>
    </group>
  )
}

// Gros câble + chemin de câbles entre l'arrivée Internet et le load balancer
function Trunk() {
  const geo = useMemo(() => {
    const pts = curveFor(1).curve.getPoints(120).filter((p) => p.z <= BALANCER.z)
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.09, 8, false)
  }, [])
  const legs = useMemo(() => Array.from({ length: 5 }, (_, i) => PORTAL.z + 1.5 + i * 2.6), [])
  const len = BALANCER.z - PORTAL.z - 1
  return (
    <>
      <mesh geometry={geo} castShadow>
        <meshStandardMaterial color="#1f2329" roughness={0.6} />
      </mesh>
      <group position={[0, 1.22, (PORTAL.z + BALANCER.z - 1) / 2]}>
        <mesh>
          <boxGeometry args={[0.5, 0.04, len]} />
          <meshStandardMaterial color="#8a929e" metalness={0.8} roughness={0.35} />
        </mesh>
        {[-0.25, 0.25].map((x) => (
          <mesh key={x} position={[x, 0.08, 0]}>
            <boxGeometry args={[0.03, 0.16, len]} />
            <meshStandardMaterial color="#8a929e" metalness={0.8} roughness={0.35} />
          </mesh>
        ))}
      </group>
      {legs.map((z) => (
        <mesh key={z} position={[0, 0.6, z]} castShadow>
          <boxGeometry args={[0.06, 1.2, 0.06]} />
          <meshStandardMaterial color="#6d7580" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
    </>
  )
}

/* ------------------------ Portique du pare-feu ------------------------ */

const LASER_Y = [0.5, 0.9, 1.3, 1.7, 2.1, 2.5]

function Firewall() {
  const flash = useRef()
  const lasers = useRef()
  const hazard = hazardTexture()
  useFrame((st, dt) => {
    G.pulseFlash = Math.max(0, G.pulseFlash - dt * 1.5)
    flash.current.opacity = G.pulseFlash * 0.55
    const t = st.clock.elapsedTime
    lasers.current.children.forEach((m, i) => {
      m.material.opacity = 0.35 + 0.25 * Math.sin(t * 4 + i) + G.pulseFlash * 0.4
    })
  })
  return (
    <group position={[0, 0, FIREWALL.z]}>
      {[-1.7, 1.7].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 1.6, 0]} castShadow>
            <boxGeometry args={[0.35, 3.2, 0.35]} />
            <meshStandardMaterial map={hazard} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.05, 0]}>
            <boxGeometry args={[0.6, 0.1, 0.6]} />
            <meshStandardMaterial color="#2b313c" />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 3.35, 0]} castShadow>
        <boxGeometry args={[3.9, 0.4, 0.4]} />
        <meshStandardMaterial color="#2b313c" metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh position={[0, 3.35, 0.21]}>
        <planeGeometry args={[2.6, 0.32]} />
        <meshBasicMaterial map={signTexture('PARE-FEU', '#c0392b')} toneMapped={false} />
      </mesh>
      {/* rideau laser : s'illumine pendant l'impulsion */}
      <group ref={lasers}>
        {LASER_Y.map((y) => (
          <mesh key={y} position={[0, y, 0]}>
            <boxGeometry args={[3.05, 0.025, 0.025]} />
            <meshBasicMaterial color={[2.2, 0.35, 0.2]} transparent opacity={0.5} toneMapped={false} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 1.6, 0]}>
        <planeGeometry args={[3.05, 3.1]} />
        <meshBasicMaterial ref={flash} color="#ff8a3d" transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  )
}

/* -------------- Load balancer : switch réseau construit en code -------------- */

const PORT_COUNT = 24

function Balancer() {
  const ledsRef = useRef()
  const smart = useGame((s) => !!s.snap.upgrades.smartLB)
  const cdn = useGame((s) => !!s.snap.upgrades.cdn)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])

  useEffect(() => {
    const mesh = ledsRef.current
    for (let i = 0; i < PORT_COUNT; i++) {
      dummy.position.set(-0.52 + (i % 12) * 0.095, i < 12 ? 0.03 : -0.03, 0.31)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, col.set('#222'))
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [dummy, col])

  // LEDs des ports : clignotent selon le trafic qui passe
  useFrame(() => {
    const mesh = ledsRef.current
    if (!mesh?.instanceColor) return
    const traffic = Math.min(1, G.packets.length / 25)
    for (let i = 0; i < PORT_COUNT; i++) {
      const on = Math.random() < 0.15 + traffic * 0.6
      if (on) col.set(smart ? '#2cff8a' : i % 5 === 0 ? '#ffb020' : '#2cff8a').multiplyScalar(2.2)
      else col.set('#0b1a10')
      mesh.setColorAt(i, col)
    }
    mesh.instanceColor.needsUpdate = true
  })

  return (
    <group position={[BALANCER.x, 0, BALANCER.z]}>
      {/* petite baie */}
      <mesh position={[0, 0.6, 0]} castShadow>
        <boxGeometry args={[1.3, 1.2, 0.8]} />
        <meshStandardMaterial color="#2a303a" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* switch 1U */}
      <group position={[0, 1.38, 0]}>
        <mesh castShadow>
          <boxGeometry args={[1.25, 0.16, 0.6]} />
          <meshStandardMaterial color={smart ? '#1e5b45' : '#3a4250'} metalness={0.7} roughness={0.3} />
        </mesh>
        {/* ports RJ45 */}
        {Array.from({ length: PORT_COUNT }, (_, i) => (
          <mesh key={i} position={[-0.52 + (i % 12) * 0.095, i < 12 ? 0.03 : -0.03, 0.3]}>
            <boxGeometry args={[0.06, 0.04, 0.01]} />
            <meshStandardMaterial color="#0c0e12" />
          </mesh>
        ))}
        <instancedMesh ref={ledsRef} args={[null, null, PORT_COUNT]}>
          <boxGeometry args={[0.015, 0.015, 0.012]} />
          <meshBasicMaterial toneMapped={false} />
        </instancedMesh>
        {/* câbles qui sortent des ports */}
        {PATCH_COLORS.map((c, i) => (
          <mesh key={c} position={[-0.4 + i * 0.2, -0.02, 0.38]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.018, 0.018, 0.16, 6]} />
            <meshStandardMaterial color={c} />
          </mesh>
        ))}
      </group>
      {cdn && (
        <mesh position={[0, 1.58, -0.05]} castShadow>
          <boxGeometry args={[1.0, 0.18, 0.5]} />
          <meshStandardMaterial color="#c79a1c" metalness={0.6} roughness={0.35} />
        </mesh>
      )}
      <Label position={[0, 2.2, 0]}>
        Load balancer{smart ? ' · intelligent' : ''}
        {cdn ? ' · CDN' : ''}
      </Label>
    </group>
  )
}

/* ---------------------- Emplacements libres (achat) ---------------------- */

function Pad({ slot, cost, afford }) {
  const [hover, setHover] = useState(false)
  const [x, z] = SLOTS[slot]
  const mat = useRef()
  useFrame((st) => {
    mat.current.opacity = (hover ? 0.45 : 0.15) + Math.sin(st.clock.elapsedTime * 3 + slot) * 0.06
  })
  return (
    <group
      position={[x, 0.02, z]}
      onClick={(e) => {
        e.stopPropagation()
        if (e.delta > 6) return
        buy('server', slot)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHover(true)
        setCursor('pointer')
      }}
      onPointerOut={() => {
        setHover(false)
        setCursor('auto')
      }}
    >
      <mesh>
        <boxGeometry args={[1.8, 0.03, 1.4]} />
        <meshBasicMaterial ref={mat} color={afford ? '#3bb273' : '#c0392b'} transparent opacity={0.15} />
        <Edges color={afford ? '#3bb273' : '#c0392b'} />
      </mesh>
      <Label position={[0, 0.5, 0]} className={hover ? 'pad hover' : 'pad'}>
        {hover ? `+ Serveur — ${cost} $` : '+'}
      </Label>
    </group>
  )
}

function SlotPads() {
  const used = useGame((s) => s.snap.servers.map((x) => x.slot).join(','))
  const cost = useGame((s) => s.snap.serverCost)
  const afford = useGame((s) => s.snap.money >= s.snap.serverCost)
  const phase = useGame((s) => s.phase)
  if (phase !== 'playing' && phase !== 'tutorial') return null
  const usedSet = new Set(used ? used.split(',').map(Number) : [])
  return SLOTS.map((_, i) => (usedSet.has(i) ? null : <Pad key={i} slot={i} cost={cost} afford={afford} />))
}

/* --------------------------- Décor importé --------------------------- */

function AdminStation() {
  const desk = useGLTF(MODELS.desk)
  const computer = useGLTF(MODELS.computer)
  const d = useMemo(() => normalize(desk.scene, { width: 2.4 }), [desk.scene])
  const c = useMemo(() => normalize(computer.scene, { width: 1.5 }), [computer.scene])
  return (
    <group position={[-10.6, 0, 11]} rotation-y={Math.PI / 2}>
      <primitive object={d.object} />
      <primitive object={c.object} position={[0, d.size.y, -0.1]} />
      <Model url={MODELS.chair} height={1.3} position={[0.2, 0, 1.1]} rotation-y={Math.PI} />
      <Label position={[0, 2.4, 0]}>Poste admin</Label>
    </group>
  )
}

function Decor() {
  return (
    <>
      <AdminStation />
      {[-4, 3, 10].map((z) => (
        <Model key={'l' + z} url={MODELS.aircon} height={1.7} position={[-12.9, 0, z]} rotationY={Math.PI / 2} />
      ))}
      {[-4, 3, 10].map((z) => (
        <Model key={'r' + z} url={MODELS.aircon} height={1.7} position={[12.9, 0, z]} rotationY={-Math.PI / 2} />
      ))}
      <Model url={MODELS.extinguisher} height={0.8} position={[-12.9, 0, -13]} rotationY={Math.PI / 2} />
      <Model url={MODELS.extinguisher} height={0.8} position={[12.9, 0, 14]} rotationY={-Math.PI / 2} />
      <Model url={MODELS.firealarm} height={0.9} position={[10.5, 1.8, -16.4]} />
      <AlarmBeacon position={[10.5, 3.1, -16.3]} />
      <LiveScreen />
    </>
  )
}

/* ------- Gyrophare de l'alarme incendie : tourne pendant crash / DDoS ------- */

function AlarmBeacon(props) {
  const light = useRef()
  const dome = useRef()
  useFrame((st) => {
    const anyDown = G.servers.some((s) => s.status === 'down')
    const alert = (anyDown || G.event === 'DDOS') && G.running && !G.demo
    const t = st.clock.elapsedTime
    light.current.intensity = alert ? 6 + Math.sin(t * 12) * 5 : 0
    dome.current.material.emissiveIntensity = alert ? 1.5 + Math.sin(t * 12) : 0.1
  })
  return (
    <group {...props}>
      <mesh>
        <cylinderGeometry args={[0.12, 0.14, 0.08, 16]} />
        <meshStandardMaterial color="#333" />
      </mesh>
      <mesh ref={dome} position={[0, 0.1, 0]}>
        <sphereGeometry args={[0.12, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#c0392b" emissive="#ff2a1a" emissiveIntensity={0.1} transparent opacity={0.9} />
      </mesh>
      <pointLight ref={light} color="#ff3020" distance={14} intensity={0} position={[0, 0.2, 0.5]} />
    </group>
  )
}

/* ------- Écran mural : tableau de bord en direct (CanvasTexture) ------- */

function LiveScreen() {
  const { canvas, texture } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return { canvas, texture }
  }, [])
  const acc = useRef(1)
  useFrame((_, dt) => {
    acc.current += dt
    if (acc.current < 0.4) return
    acc.current = 0
    const g = canvas.getContext('2d')
    g.fillStyle = '#10151d'
    g.fillRect(0, 0, 640, 360)
    g.fillStyle = '#ff7a1a'
    g.fillRect(0, 0, 640, 44)
    g.fillStyle = '#10151d'
    g.font = 'bold 24px Inter, Arial'
    g.fillText('MONITORING · DC-01', 18, 30)
    g.fillStyle = '#dfe6ee'
    g.font = '20px monospace'
    g.fillText(`Uptime / réputation : ${Math.round(G.rep)} %`, 18, 80)
    g.fillText(`Requêtes servies   : ${G.stats.served}`, 18, 108)
    g.fillText(`Virus bloqués      : ${G.stats.viruses}`, 18, 136)
    g.fillText(`Vague              : ${G.wave}`, 18, 164)
    // graphique de charge des serveurs
    G.servers.forEach((s, i) => {
      const x = 18 + i * 76
      const h = (s.load / 100) * 120
      g.fillStyle = '#263040'
      g.fillRect(x, 200, 60, 120)
      g.fillStyle = s.status === 'down' ? '#c0392b' : s.load > 80 ? '#e67e22' : '#3bb273'
      g.fillRect(x, 320 - h, 60, h)
      g.fillStyle = '#9aa6b4'
      g.font = '14px monospace'
      g.fillText(s.name, x + 2, 345)
    })
    if (G.event === 'DDOS' && Math.floor(performance.now() / 400) % 2) {
      g.fillStyle = '#c0392b'
      g.fillRect(380, 64, 240, 44)
      g.fillStyle = '#fff'
      g.font = 'bold 22px Inter, Arial'
      g.fillText('⚠ ATTAQUE DDoS', 398, 94)
    }
    texture.needsUpdate = true
  })
  return (
    <group position={[5, 3.3, -16.4]}>
      <mesh castShadow>
        <boxGeometry args={[4.3, 2.5, 0.12]} />
        <meshStandardMaterial color="#111" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.07]}>
        <planeGeometry args={[4.0, 2.25]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  )
}

export function Datacenter() {
  return (
    <>
      <Room />
      <UplinkCabinet />
      <Trunk />
      <Firewall />
      <Balancer />
      <SlotPads />
      <Decor />
    </>
  )
}
