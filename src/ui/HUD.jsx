import { useEffect, useState } from 'react'
import { useGame } from '../game/store'
import {
  SHOP, WAVE_LEN, PULSE_CD, COOL_CD, MAX_LEVEL, upgradeCost,
  buy, pulse, coolServer, toggleMaintenance, upgradeServer, rebootClick,
  togglePause, openGuide, TUTORIAL, dismissTip, toggleGuide,
} from '../game/engine'
import { Icon } from './Icons'
import { CoachIntro } from './Screens'

const blurAfter = (fn) => (e) => {
  e.currentTarget.blur()
  fn()
}

/* ---------- Barre du haut : une seule bande, une icône colorée par stat ---------- */
function TopBar({ snap, tutorial }) {
  const repColor = snap.rep > 60 ? 'var(--green)' : snap.rep > 30 ? 'var(--yellow)' : 'var(--red)'
  return (
    <div className="topbar">
      <div className="stat">
        <Icon name="coin" size={18} className="c-yellow" />
        <div>
          <small>Budget</small>
          <b>{Math.floor(snap.money)} $</b>
        </div>
      </div>
      <div className={`stat rep ${snap.rep < 30 ? 'alarm' : ''}`}>
        <Icon name="heart" size={18} className="c-red" />
        <div className="grow">
          <small>Réputation <span className="num">{Math.round(snap.rep)} %</span></small>
          <div className="bar"><div style={{ width: `${snap.rep}%`, background: repColor }} /></div>
        </div>
      </div>
      <div className="stat">
        <Icon name="star" size={18} className="c-brand" />
        <div>
          <small>Score</small>
          <b>{snap.score}</b>
        </div>
      </div>
      {!tutorial && (
        <div className="stat wave">
          <Icon name="activity" size={18} className="c-blue" />
          <div className="grow">
            <small>
              Vague {snap.wave}
              {snap.event === 'DDOS' && <span className="badge danger">DDoS</span>}
              {snap.event === 'BLACK_FRIDAY' && <span className="badge gold">Black Friday</span>}
            </small>
            <div className="bar thin"><div style={{ width: `${(1 - snap.waveTime / WAVE_LEN) * 100}%`, background: 'var(--blue)' }} /></div>
          </div>
        </div>
      )}
      {snap.mult > 1 && <div className="combo" key={snap.mult}>Combo ×{snap.mult}</div>}
    </div>
  )
}

/* ---------- Boutique ---------- */
function Shop({ snap }) {
  return (
    <div className="panel shop">
      <div className="panel-title">
        <span>Boutique</span>
        <span className="num muted">{Math.floor(snap.money)} $ dispo</span>
      </div>
      {SHOP.map((item, i) => {
        const owned = item.key !== 'server' && snap.upgrades[item.key]
        const cost = item.key === 'server' ? snap.serverCost : item.cost
        const full = item.key === 'server' && snap.servers.length >= 8
        const can = !owned && !full && snap.money >= cost
        return (
          <div key={item.key}>
            {i === 1 && <div className="shop-sep">Améliorations</div>}
            <button
              data-guide={`shop-${item.key}`}
              className={`shop-item ${owned ? 'owned' : ''} ${can ? 'can' : ''}`}
              disabled={!can}
              onClick={blurAfter(() => buy(item.key))}
              title={item.desc}
              style={{ '--item': item.color }}
            >
              <span className="tile"><Icon name={item.icon} size={18} /></span>
              <span className="txt">
                <b>{item.name}</b>
                <small>{item.desc}</small>
              </span>
              <span className={`price ${owned ? 'ok' : ''}`}>{owned ? 'Installé' : full ? 'Complet' : `${cost} $`}</span>
            </button>
          </div>
        )
      })}
    </div>
  )
}

function Meter({ label, value, max = 100, color, unit = '%' }) {
  return (
    <div className="meter">
      <div className="meter-head"><span>{label}</span><span>{Math.round(value)} {unit}</span></div>
      <div className="bar"><div style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} /></div>
    </div>
  )
}

/* ---------- Panneau du serveur sélectionné ---------- */
function ServerPanel({ snap }) {
  const sel = useGame((s) => s.selectedId)
  const s = snap.servers.find((v) => v.id === sel)
  if (!s) {
    return (
      <div className="panel server hint">
        <Icon name="pointer" size={18} />
        <span>
          Clique sur un serveur pour le gérer
          <small>Touches 1 à 8 pour sélectionner</small>
        </span>
      </div>
    )
  }
  const loadColor = s.load < 50 ? 'var(--green)' : s.load < 80 ? 'var(--yellow)' : 'var(--red)'
  const tempColor = s.temp < 60 ? '#4fb3d9' : s.temp < 80 ? 'var(--yellow)' : 'var(--red)'
  const [statusText, statusClass] =
    s.status === 'down' ? ['Hors service', 'red']
      : s.maintenance ? ['Maintenance', 'blue']
        : s.temp > 80 ? ['Surchauffe', 'yellow']
          : ['En ligne', 'green']
  return (
    <div className={`panel server ${s.status === 'down' ? 'down' : ''}`}>
      <div className="server-head">
        <h3>
          <Icon name="server" size={16} /> {s.name}
          <span className="stars">{'★'.repeat(s.level)}{'☆'.repeat(MAX_LEVEL - s.level)}</span>
        </h3>
        <button className="close" title="Fermer" onClick={() => useGame.setState({ selectedId: null })}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className={`status s-${statusClass}`}><i />{statusText}</div>
      {s.status === 'down' ? (
        <>
          <p className="small">Le serveur a planté. Clique vite pour le redémarrer.</p>
          <button data-guide="reboot" className="btn big danger" onClick={blurAfter(() => rebootClick(s.id))}>
            <Icon name="refresh" /> Redémarrer <kbd>R</kbd>
          </button>
          <div className="bar"><div style={{ width: `${s.reboot * 100}%`, background: '#7cc4ff' }} /></div>
        </>
      ) : (
        <>
          <Meter label="Charge CPU" value={s.load} color={loadColor} />
          <Meter label="Température" value={s.temp} color={tempColor} unit="°C" />
          <div className="actions">
            <button data-guide="cool" className="btn cool" disabled={s.coolCd > 0} onClick={blurAfter(() => coolServer(s.id))}>
              <Icon name="snow" /> Refroidir <kbd>C</kbd>
              {s.coolCd > 0 && <span className="cd" style={{ width: `${(s.coolCd / COOL_CD) * 100}%` }} />}
            </button>
            <button className="btn maint" onClick={blurAfter(() => toggleMaintenance(s.id))}>
              <Icon name={s.maintenance ? 'play' : 'wrench'} /> {s.maintenance ? 'Remettre en ligne' : 'Maintenance'} <kbd>M</kbd>
            </button>
            <button
              data-guide="upgrade"
              className="btn gold"
              disabled={s.level >= MAX_LEVEL || snap.money < upgradeCost(s)}
              onClick={blurAfter(() => upgradeServer(s.id))}
            >
              <Icon name="arrowUp" /> {s.level >= MAX_LEVEL ? 'Niveau max' : `Améliorer · ${upgradeCost(s)} $`} <kbd>U</kbd>
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function PulseButton({ snap }) {
  const ready = snap.pulseCd <= 0
  return (
    <button data-guide="pulse" className={`pulse ${ready ? 'ready' : ''}`} onClick={blurAfter(pulse)} disabled={!ready}>
      <Icon name="shield" size={18} /> Pare-feu {ready ? 'prêt' : `${Math.ceil(snap.pulseCd)} s`} <kbd>ESPACE</kbd>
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
  const tutStep = useGame((s) => s.tutStep)
  const coachTip = useGame((s) => s.coachTip)
  const intro = useGame((s) => s.coachIntro)
  const guideOn = useGame((s) => s.guideOn)

  // En tutoriel, le texte est dans le panneau : la flèche dit juste « ici ».
  const st = phase === 'tutorial' ? TUTORIAL[tutStep] : null
  const tip = st ? (st.target ? { target: st.target, text: 'Clique ici', tag: st.tag, uid: tutStep } : null) : guideOn ? coachTip : null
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
      <TopBar snap={snap} tutorial={phase === 'tutorial'} />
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
      <Shop snap={snap} />
      <ServerPanel snap={snap} />
      <PulseButton snap={snap} />
      <GuidePointer />
      {phase === 'playing' && <CoachIntro />}
      {paused && !showGuide && (
        <div className="pause-screen" onClick={() => togglePause(false)}>
          <h1>Pause</h1>
          <p>Clique ou appuie sur P pour reprendre</p>
        </div>
      )}
    </>
  )
}
