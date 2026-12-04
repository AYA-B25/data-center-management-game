import { create } from 'zustand'

// Store React (réactif) : ce que l'interface affiche.
// La simulation tourne dans engine.js (objet G mutable) et pousse
// un "snapshot" ici ~10 fois par seconde.

const loadBest = () => {
  try {
    return Number(localStorage.getItem('serverops-best')) || 0
  } catch {
    return 0
  }
}

export const saveBest = (v) => {
  try {
    localStorage.setItem('serverops-best', String(v))
  } catch {
    /* stockage indisponible : on ignore */
  }
}

export const EMPTY_SNAP = {
  money: 0,
  rep: 100,
  score: 0,
  wave: 1,
  waveTime: 25,
  combo: 0,
  mult: 1,
  pulseCd: 0,
  event: 'NORMAL',
  upgrades: {},
  stats: { served: 0, lost: 0, viruses: 0, crashes: 0 },
  servers: [],
  serverCost: 120,
}

export const useGame = create(() => ({
  phase: 'menu', // menu | tutorial | playing | gameover
  snap: EMPTY_SNAP,
  selectedId: null,
  banner: null,
  levelUp: null,
  showGuide: false,
  muted: false,
  silent: true, // pas de son pendant la démo du menu
  paused: false,
  tutStep: 0,
  best: loadBest(),
  coachTip: null, // flèche + phrase du guidage (première partie)
  coachIntro: false, // écran d'accueil du premier jeu
  guideOn: (() => {
    try {
      return localStorage.getItem('serverops-guide') !== 'off'
    } catch {
      return true
    }
  })(), // guidage (flèches) activé ?
}))
