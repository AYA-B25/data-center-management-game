import { useEffect } from 'react'
import { useProgress } from '@react-three/drei'
import Scene from './scene/Scene'
import { HUD, Banner } from './ui/HUD'
import { Menu, Tutorial, GameOver, Guide } from './ui/Screens'
import { useGame } from './game/store'
import {
  G, startDemo, pulse, coolServer, toggleMaintenance, upgradeServer, rebootClick,
  selectServer, togglePause, openGuide, closeGuide,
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
      {showGuide && <Guide />}
      <LoadingScreen />
    </div>
  )
}
