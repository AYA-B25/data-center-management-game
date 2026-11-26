import { useMemo } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'

/* =========================================================================
   Modèles 3D importés (glTF / .glb) — voir aussi l'écran « Crédits ».
   Pour utiliser le rack Sketchfab : déposer le fichier dans
   public/models/rack.glb — il est détecté automatiquement au démarrage.
   ========================================================================= */

const base = import.meta.env.BASE_URL
export const MODELS = {
  rackHD: `${base}models/rack.glb`,
  rackLow: `${base}models/rack-lowpoly.glb`,
  aircon: `${base}models/aircon.glb`,
  desk: `${base}models/desk.glb`,
  chair: `${base}models/chair.glb`,
  computer: `${base}models/computer.glb`,
  extinguisher: `${base}models/extinguisher.glb`,
  firealarm: `${base}models/firealarm.glb`,
}

export let RACK_URL = MODELS.rackLow

// Vérifie si public/models/rack.glb existe (modèle Sketchfab haute qualité)
export async function detectRack() {
  try {
    const r = await fetch(MODELS.rackHD, { method: 'HEAD' })
    const type = r.headers.get('content-type') || ''
    if (r.ok && !type.includes('text/html')) RACK_URL = MODELS.rackHD
  } catch {
    /* pas de rack HD : on garde le low-poly */
  }
  useGLTF.preload(RACK_URL)
  for (const k of ['aircon', 'desk', 'chair', 'computer', 'extinguisher', 'firealarm']) useGLTF.preload(MODELS[k])
  return RACK_URL
}

/**
 * Clone un modèle glTF, le met à l'échelle (hauteur OU largeur cible),
 * le centre en X/Z et le pose au sol (y = 0).
 * cloneMaterials : true pour pouvoir teinter chaque instance séparément.
 */
export function normalize(scene, { height, width, rotationY = 0, cloneMaterials = false }) {
  const root = scene.clone(true)
  root.rotation.y += rotationY
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  const size = box.getSize(new THREE.Vector3())
  const s = height ? height / size.y : width / Math.max(size.x, size.z)
  root.scale.multiplyScalar(s)
  root.updateMatrixWorld(true)
  const b2 = new THREE.Box3().setFromObject(root)
  const c = b2.getCenter(new THREE.Vector3())
  root.position.x -= c.x
  root.position.z -= c.z
  root.position.y -= b2.min.y
  const wrap = new THREE.Group()
  wrap.add(root)
  wrap.updateMatrixWorld(true)
  const materials = []
  wrap.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
    if (cloneMaterials) {
      o.material = o.material.clone()
      o.material.userData.baseColor = o.material.color.clone()
      materials.push(o.material)
    }
  })
  const finalSize = new THREE.Box3().setFromObject(wrap).getSize(new THREE.Vector3())
  return { object: wrap, size: finalSize, materials }
}

export function Model({ url, height, width, rotationY = 0, ...props }) {
  const { scene } = useGLTF(url)
  const obj = useMemo(() => normalize(scene, { height, width, rotationY }).object, [scene, height, width, rotationY])
  return <primitive object={obj} {...props} />
}
