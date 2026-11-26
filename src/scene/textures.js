import * as THREE from 'three'

/* Textures procédurales dessinées sur un <canvas> (aucune image à télécharger) */

function canvasTexture(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(...repeat)
  t.anisotropy = 4
  return t
}

let cache = {}
const once = (key, fn) => cache[key] || (cache[key] = fn())

// Faux plancher technique : dalles grises avec joints
export const floorTexture = () =>
  once('floor', () =>
    canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = '#3a414e'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#4a5261'
      g.fillRect(4, 4, w - 8, h - 8)
      // léger bruit pour éviter l'aspect « plastique »
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2)
      }
      g.strokeStyle = 'rgba(0,0,0,.35)'
      g.lineWidth = 3
      g.strokeRect(4, 4, w - 8, h - 8)
    }, [40, 40]),
  )

// Dalle perforée (soufflage d'air froid)
export const ventTexture = () =>
  once('vent', () =>
    canvasTexture(128, 128, (g, w, h) => {
      g.fillStyle = '#d8dde4'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#1a1e25'
      for (let y = 10; y < h - 6; y += 10) for (let x = 10; x < w - 6; x += 10) {
        g.beginPath()
        g.arc(x, y, 3, 0, Math.PI * 2)
        g.fill()
      }
    }),
  )

// Bandes jaunes / noires de sécurité
export const hazardTexture = () =>
  once('hazard', () =>
    canvasTexture(128, 128, (g, w, h) => {
      g.fillStyle = '#f2c230'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#1d1d1d'
      for (let i = -h; i < w; i += 32) {
        g.beginPath()
        g.moveTo(i, 0)
        g.lineTo(i + 16, 0)
        g.lineTo(i + 16 + h, h)
        g.lineTo(i + h, h)
        g.fill()
      }
    }, [1, 6]),
  )

// Mur peint avec bande de couleur de l'équipe et logo
export const wallTexture = (label) =>
  once('wall' + label, () =>
    canvasTexture(1024, 256, (g, w, h) => {
      g.fillStyle = '#c9ced6'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#b5bbc4'
      g.fillRect(0, h * 0.78, w, h * 0.22)
      g.fillStyle = '#ff7a1a'
      g.fillRect(0, h * 0.7, w, h * 0.06)
      if (label) {
        g.fillStyle = '#2b313c'
        g.font = 'bold 40px Inter, Arial, sans-serif'
        g.fillText(label, 40, h * 0.42)
        g.font = '18px Inter, Arial, sans-serif'
        g.fillStyle = '#5b6474'
        g.fillText('Salle serveurs — accès réservé au personnel autorisé', 42, h * 0.58)
      }
    }),
  )

// Petit panneau texte (enseigne)
export function signTexture(text, bg = '#2b313c', fg = '#ffffff') {
  return once('sign' + text + bg, () =>
    canvasTexture(512, 128, (g, w, h) => {
      g.fillStyle = bg
      g.fillRect(0, 0, w, h)
      g.fillStyle = fg
      g.font = 'bold 56px Inter, Arial, sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, w / 2, h / 2 + 4)
    }),
  )
}
