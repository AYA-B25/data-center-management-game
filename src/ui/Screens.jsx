import { useState } from 'react'
import { useGame } from '../game/store'
import {
  TUTORIAL, startGame, startDemo, nextTutorial, skipTutorial, play, openGuide, closeGuide, closeCoachIntro, disableCoach,
} from '../game/engine'
import { Icon } from './Icons'

export function Menu() {
  const best = useGame((s) => s.best)
  return (
    <div className="screen menu">
      <div className="menu-card">
        <div className="logo">
          <div className="logo-icon"><i /><i /><i /></div>
          <div className="logo-text">Server<span>Ops</span></div>
        </div>
        <p className="tagline">
          Tu es l'admin du datacenter DC-01. Garde les serveurs en ligne, repousse les virus et survis au Black Friday.
        </p>
        <div className="menu-buttons">
          <button className="btn big primary" onClick={play}><Icon name="play" /> Jouer</button>
          <button className="btn big" onClick={() => startGame(true)}><Icon name="cap" /> Tutoriel <small>(recommandé)</small></button>
          <button className="btn big" onClick={() => openGuide()}><Icon name="book" /> Guide du joueur</button>
        </div>
        {best > 0 && <p className="best"><Icon name="trophy" /> Meilleur score : <b>{best}</b></p>}
        <div className="legend">
          <span><i className="dot blue" /> Requête</span>
          <span><i className="dot red" /> Virus (clique !)</span>
          <span><i className="dot gold" /> Bonus (clique !)</span>
        </div>
      </div>
    </div>
  )
}

/* ---------- Tutoriel : bandeau en haut, une phrase courte par étape ----------
   La main « Clique ici » montre l'endroit (HUD.jsx / Effects.jsx). */
export function Tutorial() {
  const step = useGame((s) => s.tutStep)
  const st = TUTORIAL[step]
  if (!st) return null
  return (
    <div className="tuto" key={step}>
      <div className="tuto-dots">
        {TUTORIAL.map((_, i) => (
          <i key={i} className={i < step ? 'done' : i === step ? 'current' : ''} />
        ))}
      </div>
      <div className="tuto-main">
        <span className="tuto-icon"><Icon name={st.icon || 'pointer'} size={22} /></span>
        <p>{st.text}</p>
      </div>
      {st.last ? (
        <button className="btn big primary tuto-play" onClick={skipTutorial}>
          <Icon name="play" /> Passer à jouer
        </button>
      ) : !st.trigger ? (
        <button className="btn primary" onClick={nextTutorial}>Suivant →</button>
      ) : null}
      {!st.last && (
        <button className="tuto-skip" onClick={skipTutorial}>Passer le tutoriel</button>
      )}
    </div>
  )
}

/* ---------- Écran d'accueil du premier jeu ---------- */
const INTRO = [
  ['server', 'Les requêtes arrivent sur tes serveurs.'],
  ['shield', 'Clique sur les virus rouges.'],
  ['arrowUp', 'Trop de trafic ? Ajoute ou améliore un serveur.'],
]

export function CoachIntro() {
  const show = useGame((s) => s.coachIntro)
  if (!show) return null
  return (
    <div className="screen modal intro">
      <div className="intro-card">
        <small className="intro-kicker">Premier service</small>
        <h2>Garde le datacenter en ligne</h2>
        <ul>
          {INTRO.map(([icon, text]) => (
            <li key={icon}>
              <span className="intro-icon"><Icon name={icon} size={18} /></span>
              {text}
            </li>
          ))}
        </ul>
        <p className="intro-note">Des flèches te montreront quoi faire.</p>
        <button className="btn big primary" onClick={closeCoachIntro}>C'est parti</button>
        <button
          className="skip"
          onClick={() => {
            disableCoach()
            closeCoachIntro()
          }}
        >
          Jouer sans guidage
        </button>
      </div>
    </div>
  )
}

// Grades obtenus en fin de partie selon le score (affichés aussi dans le guide)
export const RANKS = [
  { level: 1, name: 'Développeur junior', min: 0 },
  { level: 2, name: 'Admin Sys', min: 1500 },
  { level: 3, name: 'Ingénieur SRE', min: 4000 },
  { level: 4, name: 'Architecte Cloud', min: 8000 },
]
const rankFor = (score) => [...RANKS].reverse().find((r) => score > r.min) || RANKS[0]

export function GameOver() {
  const snap = useGame((s) => s.snap)
  const best = useGame((s) => s.best)
  const newRecord = snap.score >= best && snap.score > 0
  const rank = rankFor(snap.score)
  return (
    <div className="screen">
      <div className="menu-card gameover">
        <h1>💥 DATACENTER HORS LIGNE</h1>
        <p className="tagline">Ta réputation est tombée à zéro… les utilisateurs sont partis.</p>
        {newRecord && <div className="record">Nouveau record</div>}
        <div className="score-big">{snap.score}</div>
        <div className="rank"><span>Niveau {rank.level}</span>{rank.name}</div>
        <div className="stats-grid">
          <div><b>{snap.wave}</b><small>Vague atteinte</small></div>
          <div><b>{snap.stats.served}</b><small>Requêtes servies</small></div>
          <div><b>{snap.stats.viruses}</b><small>Virus détruits</small></div>
          <div><b>{snap.stats.crashes}</b><small>Crashs</small></div>
        </div>
        <div className="menu-buttons row">
          <button className="btn big primary" onClick={() => startGame(false)}><Icon name="refresh" /> Rejouer</button>
          <button className="btn big" onClick={startDemo}><Icon name="home" /> Menu</button>
        </div>
      </div>
    </div>
  )
}

const TABS = {
  Commandes: (
    <>
      <table>
        <tbody>
          <tr><td><kbd>Clic gauche + glisser</kbd></td><td>Tourner la caméra</td></tr>
          <tr><td><kbd>Molette</kbd></td><td>Zoom</td></tr>
          <tr><td><kbd>Clic</kbd> sur un serveur</td><td>Le sélectionner (ou le redémarrer s'il est HS)</td></tr>
          <tr><td><kbd>Clic</kbd> sur un virus / bonus</td><td>Le détruire / le ramasser</td></tr>
          <tr><td><kbd>Clic</kbd> sur un emplacement +</td><td>Acheter un serveur à cet endroit</td></tr>
          <tr><td><kbd>ESPACE</kbd></td><td>Impulsion du pare-feu (détruit tous les virus)</td></tr>
          <tr><td><kbd>1</kbd>…<kbd>8</kbd></td><td>Sélectionner un serveur</td></tr>
          <tr><td><kbd>C</kbd> / <kbd>U</kbd> / <kbd>R</kbd></td><td>Refroidir / Améliorer / Redémarrer</td></tr>
          <tr><td><kbd>P</kbd></td><td>Pause</td></tr>
          <tr><td><kbd>H</kbd></td><td>Ouvrir / fermer ce guide</td></tr>
          <tr><td><kbd>Échap</kbd></td><td>Désélectionner</td></tr>
        </tbody>
      </table>
    </>
  ),
  Légende: (
    <ul className="legend-list">
      <li><i className="dot blue" /> <b>Capsule bleue</b> : requête d'un utilisateur. Arrive sur un serveur = des points (pas d'argent).</li>
      <li><i className="dot red" /> <b>Mine rouge à pics</b> : virus. S'il touche un serveur : surchauffe + perte de réputation.</li>
      <li><i className="dot purple" /> <b>Mine violette</b> : ransomware (vague 5+), il faut 2 clics.</li>
      <li><i className="dot gold" /> <b>Pièce dorée ($)</b> : c'est ton budget ! Clique dessus pour +12 $ (sinon +3 $).</li>
      <li><b>LEDs vertes → orange → rouges</b> : charge du serveur.</li>
      <li><b>Barre du haut</b> au-dessus d'un rack = charge, <b>barre du bas</b> = température.</li>
      <li><b>Fumée + tremblement</b> : surchauffe, le serveur va planter à 100 °C !</li>
    </ul>
  ),
  'Concepts serveurs': (
    <ul className="legend-list">
      <li><b>Serveur</b> : machine qui répond aux requêtes. Sa capacité est limitée (charge CPU).</li>
      <li><b>Load balancer</b> : répartit le trafic entre plusieurs serveurs. Version « intelligente » = vers le moins chargé.</li>
      <li><b>Scalabilité horizontale</b> : ajouter des serveurs pour absorber plus de trafic.</li>
      <li><b>Scalabilité verticale</b> : rendre un serveur plus puissant (bouton Améliorer).</li>
      <li><b>Pare-feu</b> : filtre le trafic malveillant avant qu'il n'atteigne les serveurs.</li>
      <li><b>DDoS</b> : attaque qui inonde un service de requêtes pour le rendre indisponible.</li>
      <li><b>CDN / cache</b> : sert les contenus fréquents sans solliciter les serveurs.</li>
      <li><b>Uptime</b> : temps pendant lequel le service est disponible — ici ta réputation.</li>
    </ul>
  ),
  Astuces: (
    <ul className="legend-list">
      <li>Garde l'impulsion du pare-feu pour les vagues DDoS (toutes les 3 vagues).</li>
      <li>Le Load balancer intelligent est souvent le meilleur premier achat.</li>
      <li>Un serveur à 80 °C ? Refroidis-le (touche C).</li>
      <li>Black Friday : le trafic dépasse ta capacité. Ajoute un serveur, améliore-les ou installe le load balancer intelligent.</li>
      <li>Le budget vient uniquement des pièces : ramasse-les toutes, surtout pendant le Black Friday !</li>
      <li>Toutes les 25 requêtes sans perte, ton multiplicateur de combo augmente (jusqu'à ×3).</li>
      <li>Un serveur HS se redémarre en 4 clics rapides.</li>
    </ul>
  ),
  Grades: <Grades />,
  Crédits: <Credits />,
}

const CREDITS = [
  ['Data Center Server Rack', 'EntropyNine (Sketchfab)', 'CC-BY 4.0', 'https://sketchfab.com/3d-models/data-center-server-rack-01b49d9d1f694ba5b41e4b2b0e10d16e'],
  ['Server rack (version légère de secours)', 'Jeremy Eyring', 'CC-BY', 'https://poly.pizza/m/6ijQclm8jxw'],
  ['Air Conditioner', 'J-Toastie', 'CC-BY', 'https://poly.pizza/m/zvwMPbf7tN'],
  ['Desk', 'Quaternius', 'CC0', 'https://poly.pizza/m/V86Go2rlnq'],
  ['Office Chair', 'Quaternius', 'CC0', 'https://poly.pizza/m/UfKvrZBK6C'],
  ['Desktop computer', 'Poly by Google', 'CC-BY', 'https://poly.pizza/m/4Q4sEDTCk9X'],
  ['Fire Extinguisher', 'Jarlan Perez', 'CC-BY', 'https://poly.pizza/m/71rR7PaeXNN'],
  ['Fire alarm', 'Poly by Google', 'CC-BY', 'https://poly.pizza/m/8C_V3PSD5sw'],
]

function Grades() {
  return (
    <>
      <p className="tagline">À la fin de la partie, ton score te donne un grade :</p>
      <table>
        <tbody>
          {RANKS.map((r, i) => (
            <tr key={r.level}>
              <td><span className="rank-chip">Niveau {r.level}</span></td>
              <td><b>{r.name}</b></td>
              <td className="num muted">
                {RANKS[i + 1] ? `${r.min} – ${RANKS[i + 1].min} pts` : `plus de ${r.min} pts`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Credits() {
  return (
    <>
      <p className="tagline">Modèles 3D importés (glTF), téléchargés sur Sketchfab et Poly Pizza :</p>
      <ul className="legend-list">
        {CREDITS.map(([name, author, lic, url]) => (
          <li key={name}>
            <b>{name}</b> — {author} · {lic} ·{' '}
            <a href={url} target="_blank" rel="noreferrer">source</a>
          </li>
        ))}
      </ul>
      <p className="tagline">
        Construits en code avec three.js par l'équipe : load balancer (switch 24 ports), portique pare-feu et rideau laser,
        baie Internet, câbles, chemin de câbles, gyrophares, dalles d'aération, écran de supervision, paquets, particules,
        salle (murs, faux plancher, textures procédurales).
      </p>
      <p className="tagline">
        This work is based on "Data Center Server Rack" by EntropyNine, licensed under CC-BY-4.0. Textures réduites à
        1024 px et modèle converti en .glb par l'équipe.
      </p>
      <p className="tagline">CC-BY : Creative Commons Attribution 4.0 · CC0 : domaine public.</p>
    </>
  )
}

export function Guide() {
  const initial = useGame((s) => s.guideTab)
  const [tab, setTab] = useState(initial && TABS[initial] ? initial : Object.keys(TABS)[0])
  return (
    <div className="screen modal" onClick={closeGuide}>
      <div className="menu-card guide" onClick={(e) => e.stopPropagation()}>
        <div className="server-head">
          <h2>Guide du joueur</h2>
          <button className="close" title="Fermer" onClick={closeGuide}><Icon name="close" size={18} /></button>
        </div>
        <p className="tagline">
          <b>Objectif :</b> garder ta <b>réputation</b> au-dessus de 0 le plus longtemps possible en servant les requêtes, en
          repoussant les virus et en gérant la chaleur de tes serveurs.
        </p>
        <div className="tabs">
          {Object.keys(TABS).map((k) => (
            <button key={k} className={k === tab ? 'active' : ''} onClick={() => setTab(k)}>{k}</button>
          ))}
        </div>
        <div className="tab-body">{TABS[tab]}</div>
      </div>
    </div>
  )
}
