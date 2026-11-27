import { useEffect } from 'react'
import { useProgress } from '@react-three/drei'
import Scene from './scene/Scene'
import { HUD, Banner } from './ui/HUD'
import { Menu, Tutorial, GameOver, Guide } from './ui/Screens'
import { useGame } from './game/store'
import {
  G, startDemo, pulse, coolServer, toggleMaintenance, upgradeServer, rebootClick,
  selectServer, togglePause, openGuide, closeGuide,
  buy, upgradeServer as upgrade, dismissTip, disableCoach,
} from './game/engine'
 
// Raccourcis clavier
function useKeyboard() {
  useEffect(() => {
    const onKey = (e) => {
      const st = useGame.getState()
      const k = e.key.toLowerCase()
      if (k === 'h' || k === '?') {
        if (st.showGuide) closeGuide()
        else openGuide()
        return
      }
      if (st.showGuide) {
        if (k === 'escape') closeGuide()
        return
      }
      if (st.phase !== 'playing' && st.phase !== 'tutorial') return
      if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur()
 
      if (e.code === 'Space') {
        e.preventDefault()
        pulse()
        return
      }
      if (k === 'p') return togglePause()
      if (k === 'escape') return useGame.setState({ selectedId: null })
      if (k >= '1' && k <= '8') {
        const s = G.servers[Number(k) - 1]
        if (s) selectServer(s.id)
        return
      }
      const id = st.selectedId
      if (!id) return
      if (k === 'c') coolServer(id)
      else if (k === 'm') toggleMaintenance(id)
      else if (k === 'u') upgradeServer(id)
      else if (k === 'r') rebootClick(id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
 
function LoadingScreen() {
  const { active, progress } = useProgress()
  if (!active) return null
  return (
    <div className="loading">
      <div className="loading-box">
        <b>Chargement des modèles 3D…</b>
        <div className="bar"><div style={{ width: `${progress}%` }} /></div>
        <small>{Math.round(progress)} %</small>
      </div>
    </div>
  )
}
 
// Carte de conseil du coach (première partie). Styles en ligne pour ne
// toucher à aucun fichier CSS : modifie-les librement.
const TIP_COLORS = {
  info: '#2f7de1',
  warn: '#f29a30',
  danger: '#e04848',
  gold: '#f2c230',
  success: '#3bb273',
}
 
function CoachTip() {
  const tip = useGame((s) => s.coachTip)
  const phase = useGame((s) => s.phase)
  if (!tip || phase !== 'playing') return null
  const color = TIP_COLORS[tip.kind] || TIP_COLORS.info
 
  const doAction = () => {
    const a = tip.action
    if (!a) return
    if (a.type === 'buyServer') buy('server')
    else if (a.type === 'shop') buy(a.key)
    else if (a.type === 'upgrade') {
      useGame.setState({ selectedId: a.serverId })
      upgrade(a.serverId)
    } else if (a.type === 'cool') {
      useGame.setState({ selectedId: a.serverId })
      coolServer(a.serverId)
    }
    dismissTip()
  }
 
  const btn = {
    border: 'none',
    borderRadius: 8,
    padding: '6px 12px',
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: 13,
  }
 
  return (
    <div
      key={tip.uid}
      style={{
        position: 'fixed',
        left: '50%',
        bottom: 24,
        transform: 'translateX(-50%)',
        width: 'min(460px, calc(100vw - 32px))',
        background: 'rgba(12, 18, 30, 0.92)',
        color: '#e8eef8',
        borderLeft: `5px solid ${color}`,
        borderRadius: 12,
        padding: '12px 14px',
        boxShadow: '0 8px 30px rgba(0,0,0,0.45)',
        fontFamily: 'inherit',
        zIndex: 50,
        pointerEvents: 'auto',
      }}
    >
      <div style={{ fontSize: 11, opacity: 0.6, textTransform: 'uppercase', letterSpacing: 1 }}>Conseil du coach</div>
      <div style={{ fontWeight: 700, fontSize: 15, margin: '2px 0 4px', color }}>{tip.title}</div>
      <div style={{ fontSize: 13, lineHeight: 1.45 }}>{tip.text}</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        {tip.action && (
          <button style={{ ...btn, background: color, color: '#0c121e' }} onClick={doAction}>
            {tip.action.label}
          </button>
        )}
        <button style={{ ...btn, background: 'rgba(255,255,255,0.12)', color: '#e8eef8' }} onClick={dismissTip}>
          Compris
        </button>
        <button
          style={{ ...btn, background: 'transparent', color: '#e8eef8', opacity: 0.6, marginLeft: 'auto' }}
          onClick={disableCoach}
        >
          Ne plus afficher
        </button>
      </div>
    </div>
  )
}
 
export default function App() {
  const phase = useGame((s) => s.phase)
  const showGuide = useGame((s) => s.showGuide)
  useKeyboard()
  useEffect(() => {
    startDemo()
  }, [])
 
  return (
    <div className="app">
      <Scene />
      <div id="floaters" className="floaters" />
      {(phase === 'playing' || phase === 'tutorial') && <HUD />}
      {phase === 'tutorial' && <Tutorial />}
      {phase === 'menu' && <Menu />}
      {phase === 'gameover' && <GameOver />}
      <Banner />
      <CoachTip />
      {showGuide && <Guide />}
      <LoadingScreen />
    </div>
  )
}
 