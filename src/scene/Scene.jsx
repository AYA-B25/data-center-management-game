import { Suspense, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Environment, Lightformer } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import { G, update, emit } from '../game/engine'
import { useGame } from '../game/store'
import { Datacenter } from './Datacenter'
import { Racks } from './ServerRack'
import { Packets, Particles, Floaters, OnboardHand3D } from './Effects'

// Fait avancer la simulation à chaque image
function GameLoop() {
  useFrame((_, dt) => update(dt))
  return null
}

// Tremblement de caméra (crash, virus, pare-feu)
function Shake({ children }) {
  const ref = useRef()
  useFrame(() => {
    const s = G.shake * 0.2
    ref.current.position.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s)
  })
  return <group ref={ref}>{children}</group>
}

/* Éclairage de la salle. Pendant une attaque DDoS la lumière vire au rouge
   et clignote : la salle « réagit » à ce qui se passe. */
function Lights() {
  const main = useRef()
  const hemi = useRef()
  const normal = useMemo(() => new THREE.Color('#fff4e6'), [])
  const alert = useMemo(() => new THREE.Color('#ff6b5a'), [])
  useFrame((st) => {
    const ddos = G.event === 'DDOS' && G.running && !G.demo
    const k = ddos ? 0.55 + 0.25 * Math.sin(st.clock.elapsedTime * 5) : 0
    main.current.color.copy(normal).lerp(alert, k)
    hemi.current.intensity = 0.9 - k * 0.4
  })
  return (
    <>
      <hemisphereLight ref={hemi} args={['#e8f0ff', '#3a3530', 0.9]} />
      <directionalLight
        ref={main}
        position={[6, 14, 9]}
        intensity={1.8}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0005}
      >
        <orthographicCamera attach="shadow-camera" args={[-16, 16, 18, -18, 1, 40]} />
      </directionalLight>
      {/* plafonniers (lumière chaude au-dessus des allées) */}
      <pointLight position={[-4.5, 5, 6]} color="#ffe2b8" intensity={18} distance={12} />
      <pointLight position={[4.5, 5, 6]} color="#ffe2b8" intensity={18} distance={12} />
      <pointLight position={[0, 5, -8]} color="#d6e6ff" intensity={14} distance={14} />
      {/* reflets sur le métal, sans charger d'image HDR */}
      <Environment resolution={128}>
        <Lightformer form="rect" intensity={2} position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={1} color="#ffd9b0" position={[-6, 2, 4]} rotation-y={Math.PI / 2} scale={[6, 2, 1]} />
        <Lightformer form="rect" intensity={1} color="#b8d4ff" position={[6, 2, -4]} rotation-y={-Math.PI / 2} scale={[6, 2, 1]} />
      </Environment>
    </>
  )
}

export default function Scene() {
  const phase = useGame((s) => s.phase)
  return (
    <Canvas className="canvas" shadows dpr={[1, 1.75]} camera={{ position: [0, 12, 18], fov: 48 }}>
      <color attach="background" args={['#20262f']} />
      <fog attach="fog" args={['#20262f', 32, 60]} />
      <Lights />
      <GameLoop />
      <Suspense fallback={null}>
        <Shake>
          <Datacenter />
          <Racks />
          <Packets />
          <OnboardHand3D />
          <Particles />
        </Shake>
      </Suspense>
      <Floaters />

      <OrbitControls
        makeDefault
        target={[0, 0.5, 1]}
        enablePan={false}
        minDistance={7}
        maxDistance={30}
        maxPolarAngle={Math.PI / 2.25}
        autoRotate={phase === 'menu'}
        autoRotateSpeed={0.5}
        onStart={() => emit('camera')}
      />
      {/* bloom léger : seules les LEDs et les lasers brillent */}
      <EffectComposer>
        <Bloom mipmapBlur intensity={0.55} luminanceThreshold={1} />
      </EffectComposer>
    </Canvas>
  )
}
