import { useEffect, useState } from 'react'
import { useGame } from '../game/store'
import {
  SHOP, WAVE_LEN, LEVEL_BREAK, PULSE_CD, COOL_CD, MAX_LEVEL, upgradeCost,
  buy, pulse, coolServer, upgradeServer, rebootClick,
  togglePause, openGuide, TUTORIAL, dismissTip, toggleGuide,
} from '../game/engine'
import { Icon } from './Icons'

// Pièce dorée marquée $ : remplace le mot « coins » partout
export const Coin = ({ size = 16 }) => (
  <span className="coin-ico"><Icon name="coin" size={size} strokeWidth={2.2} /></span>
)

const blurAfter = (fn) => (e) => {
  e.currentTarget.blur()
  fn()
}

/* ---------- En haut au centre : la RÉPUTATION (l'info vitale) ----------
   Grande barre bien lisible, avec le budget juste à côté
   (même format). */
function TopBar({ snap, showLevel }) {
  const rep = Math.round(snap.rep)
  const [repColor, repState] =
    rep > 60 ? ['var(--green)', 'Excellente']
      : rep > 30 ? ['var(--yellow)', 'Fragile']
        : ['var(--red)', 'DANGER !']

  // Petite secousse quand la réputation baisse
  const [hit, setHit] = useState(0)
  const [prev, setPrev] = useState(rep)
  if (rep !== prev) {
    if (rep < prev) setHit((h) => h + 1)
    setPrev(rep)
  }

  return (
    <div className="topbar">
      {showLevel && <LevelBattery snap={snap} />}
      <div className={`rep-card ${rep <= 30 ? 'alarm' : ''} ${hit ? 'hit' : ''}`} key={hit}>
        <div className="rep-head">
          <span className="rep-heart" style={{ color: repColor }}><Icon name="heart" size={22} /></span>
          <span className="rep-label">Réputation</span>
          <span className="rep-state" style={{ color: repColor }}>{repState}</span>
          <span className="rep-num" style={{ color: repColor }}>{rep}<small>%</small></span>
        </div>
        <div className="rep-bar">
          <div className="rep-fill" style={{ width: `${snap.rep}%`, background: repColor }} />
          <i className="rep-mark" style={{ left: '30%' }} title="Zone de danger" />
          <i className="rep-mark" style={{ left: '60%' }} />
        </div>
      </div>
      <BudgetCard money={snap.money} />
    </div>
  )
}

/* ---------- Budget : même format que la réputation, à côté ----------
   Grosse pièce dorée + montant ; « +20 » s'affiche quand on gagne des pièces. */
function BudgetCard({ money }) {
  const coins = Math.floor(money)
  const [prev, setPrev] = useState(coins)
  const [gain, setGain] = useState(null)
  if (coins !== prev) {
    if (coins > prev) setGain({ n: coins - prev, id: Math.random() })
    setPrev(coins)
  }
  return (
    <div className="budget-card" title="Budget = pièces ramassées">
      <div className="rep-head">
        <span className="budget-coin" key={gain?.id}><Icon name="coin" size={30} /></span>
        <span className="rep-label">Budget</span>
      </div>
      <div className="budget-num num" key={`n${gain?.id}`}>
        {coins}
      </div>
      {gain && <span className="budget-gain num" key={`g${gain.id}`}>+{gain.n}</span>}
    </div>
  )
}

/* ---------- Niveau : batterie verticale qui se charge pendant le niveau ----------
   Pleine = niveau suivant. La couleur change avec la charge, comme une batterie. */
const BATTERY_SEGMENTS = 5
const BATTERY_COLORS = ['#e04848', '#ff7a1a', '#f2c230', '#9bd43c', '#3bb273']

function LevelBattery({ snap }) {
  const progress = Math.min(1, Math.max(0, 1 - snap.waveTime / WAVE_LEN))
  const lit = Math.min(BATTERY_SEGMENTS, Math.floor(progress * BATTERY_SEGMENTS) + 1)
  const color = BATTERY_COLORS[lit - 1]
  return (
    <div className="battery-wrap" style={{ '--bat': color }} title={`Niveau ${snap.wave + 1} quand la batterie est pleine`}>
      <div className="battery">
        <div className="battery-cap" />
        <div className="battery-body">
          {Array.from({ length: BATTERY_SEGMENTS }, (_, i) => {
            const idx = BATTERY_SEGMENTS - 1 - i // du haut vers le bas
            const on = idx < lit
            const partial = idx === lit - 1
            const fill = partial ? (progress * BATTERY_SEGMENTS - idx) * 100 : 100
            return (
              <div key={i} className={`seg ${on ? 'on' : ''} ${partial ? 'cur' : ''}`}>
                {on && <div className="seg-fill" style={{ height: `${Math.max(12, fill)}%` }} />}
              </div>
            )
          })}
        </div>
      </div>
      <div className="battery-info">
        <small>Niveau</small>
        <b>{snap.wave}</b>
        <span className="battery-time num">{Math.ceil(snap.waveTime)} s</span>
        {snap.event === 'DDOS' && <span className="badge danger">DDoS</span>}
        {snap.event === 'BLACK_FRIDAY' && <span className="badge gold">Black Friday</span>}
      </div>
    </div>
  )
}

/* ---------- Passage de niveau : juste « Niveau N », en grand, sans cadre ----------
   Le jeu marque une courte pause (LEVEL_BREAK) pendant l'affichage. */
export function LevelUp() {
  const lu = useGame((s) => s.levelUp)
  useEffect(() => {
    if (!lu) return
    const t = setTimeout(() => useGame.setState({ levelUp: null }), LEVEL_BREAK * 1000)
    return () => clearTimeout(t)
  }, [lu])
  if (!lu) return null
  return (
    <div className="levelup" key={lu.id}>
      Niveau {lu.to}
    </div>
  )
}

/* ---------- Guidage de la première partie : une main + « Clique ici » ----------
   Pour les boutons de l'interface. La main sur un objet 3D (pièce) est
   dessinée dans la scène (OnboardHand3D, ServerRack.jsx). */
export function Hand({ text = 'Clique ici' }) {
  return (
    <div className="hand">
      <span className="hand-ripple" />
      <span className="hand-ripple r2" />
      <span className="hand-icon" aria-hidden="true">👆</span>
      <span className="hand-text">{text}</span>
    </div>
  )
}

function HandGuide() {
  const target = useGame((s) => (s.phase === 'tutorial' ? TUTORIAL[s.tutStep]?.target : null))
  const rect = useTargetRect(target)
  if (!target || !rect) return null
  return (
    <div className="hand-anchor" style={{ left: rect.left + rect.width / 2, top: rect.top + rect.height / 2 }}>
      <Hand />
    </div>
  )
}

/* ---------- Boutique ---------- */
function Shop({ snap }) {
  return (
    <div className="panel shop">
      <div className="shop-head">
        <h2>Boutique</h2>
        <span className="shop-wallet num"><Coin size={20} /> {Math.floor(snap.money)}</span>
      </div>
      <div className="shop-list">
      {SHOP.map((item) => {
        const owned = item.key !== 'server' && snap.upgrades[item.key]
        const cost = item.key === 'server' ? snap.serverCost : item.cost
        const full = item.key === 'server' && snap.servers.length >= 8
        const can = !owned && !full && snap.money >= cost
        return (
          <button
            key={item.key}
            data-guide={`shop-${item.key}`}
            className={`shop-btn ${owned ? 'owned' : ''} ${can ? 'can' : ''}`}
            disabled={!can}
            onClick={blurAfter(() => buy(item.key))}
            title={item.desc}
            style={{ '--item': item.color }}
          >
            <span className="tile"><Icon name={item.icon} size={20} /></span>
            <b className="shop-name">{item.name}</b>
            <span className={`price num ${owned ? 'ok' : ''}`}>
              {owned ? '✓' : full ? 'Complet' : <>{cost} <Coin size={15} /></>}
            </span>
          </button>
        )
      })}
      </div>
    </div>
  )
}

/* ---------- Menu du serveur (affiché à côté du rack, voir ServerRack.jsx) ----------
   Nom au centre, peu de texte : des boutons dont la couleur au survol
   correspond à l'action (bleu = refroidir, or = améliorer, rouge = redémarrer).
   Tant que ce menu est ouvert, le jeu est figé. */
export function ServerMenu() {
  const sel = useGame((s) => s.selectedId)
  const snap = useGame((s) => s.snap)
  const s = snap.servers.find((v) => v.id === sel)
  if (!s) return null
  const down = s.status === 'down'
  const cost = upgradeCost(s)
  const maxed = s.level >= MAX_LEVEL
  const stop = (e) => e.stopPropagation()
  return (
    <div className={`srv-menu ${down ? 'down' : ''}`} onPointerDown={stop} onWheel={stop}>
      <button data-guide="srv-close" className="srv-menu-x" title="Fermer (Échap)" onClick={() => useGame.setState({ selectedId: null })}>
        <Icon name="close" size={14} />
      </button>
      <div className="srv-menu-paused"><Icon name="pause" size={11} /> Jeu en pause</div>
      <h3 className="srv-menu-name">{s.name}</h3>
      <div className="srv-menu-stars">{'★'.repeat(s.level)}{'☆'.repeat(MAX_LEVEL - s.level)}</div>
      {down ? (
        <>
          <button data-guide="reboot" className="act act-reboot" onClick={blurAfter(() => rebootClick(s.id))}>
            <Icon name="refresh" size={18} /> Redémarrer <kbd>R</kbd>
          </button>
          <div className="act-progress"><div style={{ width: `${s.reboot * 100}%` }} /></div>
        </>
      ) : (
        <>
          <button data-guide="cool" className="act act-cool" disabled={s.coolCd > 0} onClick={blurAfter(() => coolServer(s.id))}>
            <Icon name="snow" size={18} /> Refroidir <kbd>C</kbd>
            {s.coolCd > 0 && <span className="cd" style={{ width: `${(s.coolCd / COOL_CD) * 100}%` }} />}
          </button>
          <button
            data-guide="upgrade"
            className="act act-upgrade"
            disabled={maxed || snap.money < cost}
            onClick={blurAfter(() => upgradeServer(s.id))}
          >
            <Icon name="arrowUp" size={18} /> {maxed ? 'Niveau max' : 'Améliorer'}
            {!maxed && <span className="act-price num">{cost} <Coin size={14} /></span>}
            <kbd>U</kbd>
          </button>
        </>
      )}
    </div>
  )
}

function PulseButton({ snap }) {
  const ready = snap.pulseCd <= 0
  return (
    <button data-guide="pulse" className={`pulse ${ready ? 'ready' : ''}`} onClick={blurAfter(pulse)} disabled={!ready}>
      <Icon name="shield" size={22} />
      <b className="pulse-name">Pare-feu</b>
      {ready ? <kbd>ESPACE</kbd> : <span className="pulse-cd num">{Math.ceil(snap.pulseCd)} s</span>}
      {!ready && <span className="cd" style={{ width: `${(snap.pulseCd / PULSE_CD) * 100}%` }} />}
    </button>
  )
}

/* ---------- Guidage : flèche + bouton illuminé + phrase courte ---------- */
// Cherche le bouton qui porte data-guide="<target>" et suit sa position.
function useTargetRect(target) {
  const [rect, setRect] = useState(null)
  useEffect(() => {
    if (!target) {
      setRect(null)
      return
    }
    let raf
    let last = ''
    let scrolled = false
    let glowing = null // le bouton visé reçoit la classe guide-glow (animation)
    const tick = () => {
      const el = document.querySelector(`[data-guide="${target}"]`)
      if (el !== glowing) {
        glowing?.classList.remove('guide-glow')
        el?.classList.add('guide-glow')
        glowing = el
      }
      const r = el?.getBoundingClientRect()
      const ok = r && r.width > 0
      if (ok && !scrolled) {
        el.scrollIntoView({ block: 'nearest' })
        scrolled = true
      }
      const key = ok ? `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}` : ''
      if (key !== last) {
        last = key
        setRect(ok ? { left: r.left, top: r.top, width: r.width, height: r.height } : null)
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(raf)
      glowing?.classList.remove('guide-glow')
    }
  }, [target])
  return rect
}

export function GuidePointer() {
  const phase = useGame((s) => s.phase)
  const coachTip = useGame((s) => s.coachTip)
  const intro = useGame((s) => s.coachIntro)
  const guideOn = useGame((s) => s.guideOn)

  // En tutoriel, c'est la main (HandGuide) qui guide : pas de flèche ici.
  const tip = phase === 'tutorial' ? null : guideOn ? coachTip : null
  const rect = useTargetRect(tip?.target)
  if (!tip || intro) return null

  // Bulle sans cible (ex. « Bien joué ! ») : en haut, au centre
  if (!tip.target) {
    return (
      <div className="guide-float" key={tip.uid}>
        {tip.tag && <small>{tip.tag}</small>}
        <span>{tip.text}</span>
      </div>
    )
  }
  if (!rect) return null

  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  // Pare-feu : flèche sur le côté pour ne rien cacher au-dessus du bouton
  const side =
    tip.target === 'pulse' ? 'left'
      : cx > window.innerWidth * 0.6 ? 'left' : cy > window.innerHeight * 0.6 ? 'top' : 'right'
  const gap = 10
  const pos =
    side === 'left' ? { left: rect.left - gap, top: cy }
      : side === 'top' ? { left: cx, top: rect.top - gap }
        : { left: rect.left + rect.width + gap, top: cy }

  return (
    <>
      <div
        className="guide-ring"
        style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }}
      />
      <div className={`guide-tip ${side}`} style={pos} key={tip.uid}>
        <div className="guide-bubble">
          {tip.tag && <small>{tip.tag}</small>}
          <span>{tip.text}</span>
          {phase !== 'tutorial' && (
            <button className="guide-x" title="Fermer" onClick={dismissTip}>
              <Icon name="close" size={12} />
            </button>
          )}
        </div>
        <svg className="guide-arrow" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12h13M12 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </>
  )
}

export function Banner() {
  const banner = useGame((s) => s.banner)
  useEffect(() => {
    if (!banner) return
    const t = setTimeout(() => useGame.setState({ banner: null }), 2800)
    return () => clearTimeout(t)
  }, [banner])
  if (!banner) return null
  return (
    <div className={`banner ${banner.kind}`} key={banner.id}>
      <h2>{banner.title}</h2>
      {banner.sub && <p>{banner.sub}</p>}
    </div>
  )
}

export function HUD() {
  const snap = useGame((s) => s.snap)
  const phase = useGame((s) => s.phase)
  const paused = useGame((s) => s.paused)
  const muted = useGame((s) => s.muted)
  const showGuide = useGame((s) => s.showGuide)
  const guideOn = useGame((s) => s.guideOn)
  return (
    <>
      <TopBar snap={snap} showLevel={phase === 'playing'} />
      <LevelUp />
      <div className="topright">
        <button title="Pause (P)" onClick={blurAfter(() => togglePause())}>
          <Icon name={paused ? 'play' : 'pause'} size={18} />
        </button>
        <button title="Son" onClick={blurAfter(() => useGame.setState({ muted: !muted }))}>
          <Icon name={muted ? 'mute' : 'volume'} size={18} />
        </button>
        <button
          className={`guide-toggle ${guideOn ? 'on' : ''}`}
          title={guideOn ? 'Guidage activé (clique pour couper)' : 'Guidage coupé (clique pour activer)'}
          onClick={blurAfter(toggleGuide)}
        >
          <Icon name="cap" size={18} />
        </button>
        <button title="Guide (H)" onClick={blurAfter(openGuide)}>
          <Icon name="help" size={18} />
        </button>
      </div>
      {/* Colonne de droite : pare-feu en premier (bien visible), puis la boutique */}
      <div className="right-col">
        <PulseButton snap={snap} />
        <Shop snap={snap} />
      </div>
      <GuidePointer />
      <HandGuide />
      {paused && !showGuide && (
        <div className="pause-screen" onClick={() => togglePause(false)}>
          <h1>Pause</h1>
          <p>Clique ou appuie sur P pour reprendre</p>
        </div>
      )}
    </>
  )
}
