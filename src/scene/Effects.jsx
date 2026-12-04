import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { G, clickPacket, TUTORIAL, SLOTS } from '../game/engine'
import { useGame } from '../game/store'
import { Hand } from '../ui/HUD'

const MAX = 400
const MAX_PARTICLES = 900

function useInstanceColor(ref, max) {
  useLayoutEffect(() => {
    ref.current.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3)
  }, [ref, max])
}

function finish(mesh, n) {
  mesh.count = n
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  // Les instances bougent : on force le recalcul des volumes pour le raycast (clic)
  mesh.boundingSphere = null
  mesh.boundingBox = null
}

/* Paquets de données (requêtes, virus, paquets dorés) en InstancedMesh */
export function Packets() {
  const req = useRef()
  const vir = useRef()
  const gold = useRef()
  const map = useRef({ virus: [], gold: [] })
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const cVirus = useMemo(() => new THREE.Color('#e53935'), [])
  const cRansom = useMemo(() => new THREE.Color('#9b30d9'), [])
  useInstanceColor(vir, MAX)

  useFrame((st) => {
    const t = st.clock.elapsedTime
    let nr = 0
    let nv = 0
    let ng = 0
    const m = map.current
    for (const p of G.packets) {
      if (!p.alive) continue
      dummy.position.copy(p.pos)
      if (p.type === 'req') {
        if (nr >= MAX) continue
        dummy.rotation.set(Math.PI / 2, 0, 0)
        dummy.scale.setScalar(1)
        dummy.updateMatrix()
        req.current.setMatrixAt(nr++, dummy.matrix)
      } else if (p.type === 'virus') {
        if (nv >= MAX) continue
        dummy.rotation.set(t * 2 + p.spin, t * 3 + p.spin, 0)
        dummy.scale.setScalar((p.hp > 1 ? 1.35 : 1) * (1 + Math.sin(t * 10 + p.spin) * 0.1))
        dummy.updateMatrix()
        vir.current.setMatrixAt(nv, dummy.matrix)
        vir.current.setColorAt(nv, p.hp > 1 ? cRansom : cVirus)
        m.virus[nv++] = p.id
      } else {
        if (ng >= MAX) continue
        dummy.position.y += Math.sin(t * 5 + p.spin) * 0.15
        dummy.rotation.set(Math.PI / 2, 0, t * 4)
        dummy.scale.setScalar(1)
        dummy.updateMatrix()
        gold.current.setMatrixAt(ng, dummy.matrix)
        m.gold[ng++] = p.id
      }
    }
    finish(req.current, nr)
    finish(vir.current, nv)
    finish(gold.current, ng)
  })

  const handler = (kind) => (e) => {
    e.stopPropagation()
    const id = map.current[kind][e.instanceId]
    if (id) clickPacket(id)
  }
  const over = (e) => {
    e.stopPropagation()
    document.body.style.cursor = 'crosshair'
  }
  const out = () => (document.body.style.cursor = 'auto')

  return (
    <>
      <instancedMesh ref={req} args={[null, null, MAX]} frustumCulled={false}>
        <capsuleGeometry args={[0.08, 0.16, 4, 10]} />
        <meshStandardMaterial color="#5ab4ff" emissive="#1f78d1" emissiveIntensity={0.9} roughness={0.3} />
      </instancedMesh>
      <instancedMesh
        ref={vir}
        args={[null, null, MAX]}
        frustumCulled={false}
        onPointerDown={handler('virus')}
        onPointerOver={over}
        onPointerOut={out}
      >
        <icosahedronGeometry args={[0.34, 0]} />
        <meshStandardMaterial emissive="#7a0a0a" emissiveIntensity={1} roughness={0.4} metalness={0.3} flatShading />
      </instancedMesh>
      <instancedMesh
        ref={gold}
        args={[null, null, MAX]}
        frustumCulled={false}
        onPointerDown={handler('gold')}
        onPointerOver={over}
        onPointerOut={out}
      >
        <cylinderGeometry args={[0.46, 0.46, 0.11, 32]} />
        <meshStandardMaterial color="#ffd23f" emissive="#c98a00" emissiveIntensity={1.1} metalness={0.8} roughness={0.2} toneMapped={false} />
      </instancedMesh>
    </>
  )
}

/* Particules : étincelles, fumée, explosions, givre */
export function Particles() {
  const ref = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])
  useInstanceColor(ref, MAX_PARTICLES)
  useFrame(() => {
    const mesh = ref.current
    let n = 0
    for (const p of G.particles) {
      if (n >= MAX_PARTICLES) break
      dummy.position.copy(p.p)
      dummy.scale.setScalar(p.size * Math.max(0.05, p.life / p.max))
      dummy.rotation.set(p.life * 5, p.life * 3, 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(n, dummy.matrix)
      mesh.setColorAt(n, p.color)
      n++
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[null, null, MAX_PARTICLES]} frustumCulled={false} raycast={() => null}>
      <boxGeometry args={[0.08, 0.08, 0.08]} />
      <meshBasicMaterial toneMapped={false} transparent opacity={0.9} />
    </instancedMesh>
  )
}

/* Textes flottants (+25, CRASH, ...) : divs HTML projetées depuis la 3D */
const POOL = 30
export function Floaters() {
  const { camera, size } = useThree()
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const root = document.getElementById('floaters')
    if (!root) return
    while (root.children.length < POOL) {
      const d = document.createElement('div')
      d.className = 'floater'
      root.appendChild(d)
    }
    for (let i = 0; i < POOL; i++) {
      const el = root.children[i]
      const f = G.floaters[i]
      if (!f) {
        el.style.display = 'none'
        continue
      }
      const age = 1 - f.life / f.max
      v.copy(f.pos)
      v.y += 0.8 + age * 1.4
      v.project(camera)
      if (v.z > 1) {
        el.style.display = 'none'
        continue
      }
      const x = (v.x * 0.5 + 0.5) * size.width
      const y = (-v.y * 0.5 + 0.5) * size.height
      const pop = 0.7 + 0.5 * Math.min(1, age * 8)
      el.style.display = 'block'
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${pop})`
      el.style.opacity = String(Math.min(1, (f.life / f.max) * 2.5))
      el.style.color = f.color
      if (el.textContent !== f.text) el.textContent = f.text
    }
  })
  return null
}

/* Tutoriel : la main « Clique ici » suit l'objet 3D à cliquer
   (pièce, virus, ou le serveur montré) */
export function OnboardHand3D() {
  const target = useGame((s) => (s.phase === 'tutorial' ? TUTORIAL[s.tutStep]?.target3d : null))
  const ref = useRef()
  useFrame(() => {
    if (!target || !ref.current) return
    if (target === 'rack') {
      const s = G.servers.find((v) => v.id === G.tutRack) || G.servers[0]
      if (s) ref.current.position.set(SLOTS[s.slot][0], 1.4, SLOTS[s.slot][1] + 0.6)
      return
    }
    const type = target === 'coin' ? 'gold' : 'virus'
    const pk = G.packets.find((q) => q.alive && q.type === type)
    if (pk) ref.current.position.copy(pk.pos)
  })
  if (!target) return null
  return (
    <group ref={ref}>
      <Html center zIndexRange={[19, 19]} style={{ pointerEvents: 'none' }}>
        <Hand />
      </Html>
    </group>
  )
}
