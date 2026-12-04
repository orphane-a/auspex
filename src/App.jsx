import { useEffect, useState } from 'react'
import { useTableState } from './useTableState'
import GmView from './GmView.jsx'
import PlayerView from './PlayerView.jsx'
import MjHome from './screens/MjHome.jsx'
import JoinTable from './screens/JoinTable.jsx'
import SplitScreen from './SplitScreen.jsx'
import DiceHelp from './DiceHelp.jsx'
import CombatWindow, { CombatResumePill } from './CombatWindow.jsx'
import { useScenario } from './useScenario'
import DemoGuide from './demo/DemoGuide.jsx'
import DemoHome from './demo/DemoHome.jsx'
import { api, getSocket } from './api.js'
import { appliquerAmbiance } from './ambianceDom.js'

const ROUTES = { '/mj': 'mj', '/joueur': 'joueur' }
// Dans une iframe de l'écran partagé, le bandeau « ouvrir l'autre vue » est inutile.
const isEmbedded = window.self !== window.top

export default function App() {
  // La racine affiche les deux vues côte à côte ; /mj et /joueur restent des vues seules.
  if (window.location.pathname === '/') return <Root />
  return <TableApp />
}

// En démo, la racine laisse choisir son côté de la table (ticket 97, retour du
// 22/11) : on peut jouer seul côté MJ ou côté joueur, ou à deux côte à côte.
function Root() {
  const { loading, scenario } = useScenario()
  useAmbianceDeLaTable()
  if (loading) return null
  const bothViews = new URLSearchParams(window.location.search).get('vues') === 'deux'
  return scenario && !bothViews ? <DemoHome scenario={scenario} /> : <SplitScreen />
}

// La racine n'a pas l'état complet de la table : elle ne lit que l'ambiance, pour que
// ses en-têtes de panneaux suivent la table comme les deux vues qu'elle encadre.
function useAmbianceDeLaTable() {
  useEffect(() => {
    const socket = getSocket()
    const onUpdate = (data) => appliquerAmbiance(data?.ambiance, { memoriser: true })
    socket.on('state:update', onUpdate)
    api.getTable().then(onUpdate, () => {})
    return () => socket.off('state:update', onUpdate)
  }, [])
}

function TableApp() {
  const routeView = ROUTES[window.location.pathname]
  const [view, setView] = useState(routeView ?? 'mj')
  const [mjSubView, setMjSubView] = useState(null) // null = decide from data; 'home' | 'dashboard' once the MJ picks
  const vals = useTableState()
  const { loading: scenarioLoading, scenario } = useScenario()
  const activeView = routeView ?? view
  // Connexion joueur (ticket 100) : l'écran reste en Cyber tant que le code tapé ne
  // correspond pas à la table, puis prend l'ambiance de la table.
  const [joinCodeOk, setJoinCodeOk] = useState(false)
  const onJoinScreen = activeView === 'joueur' && !vals.myCharacter && !scenario
  const ambianceAffichee = onJoinScreen && !joinCodeOk ? 'cyber' : vals.ambiance
  useEffect(() => {
    // Ticket 101 : on attend aussi de savoir si c'est la démo, sinon l'écran de
    // connexion joueur forcerait Cyber un instant avant de passer en Médiéval.
    if (vals.loading || scenarioLoading) return
    appliquerAmbiance(ambianceAffichee, { memoriser: ambianceAffichee === vals.ambiance })
  }, [vals.loading, scenarioLoading, ambianceAffichee, vals.ambiance])

  // En démo, une table vide reste sur la vue MJ : la popin du guide propose alors
  // de recommencer la démo plutôt que d'importer des fiches.
  const showMjHome = mjSubView === 'home' || (mjSubView === null && vals.characters.length === 0 && !scenario)

  // Ticket 101 : rien n'est dessiné tant qu'on ne sait pas si c'est la démo, comme à
  // la racine. Un navigateur neuf ne voit donc jamais l'en-tête en Cyber avant que
  // la démo passe en Médiéval.
  if (scenarioLoading) return null

  // Fenêtre de combat (ticket 107) : pilotée côté MJ, suivie par tout joueur connecté.
  const combatRole = vals.loading ? null : activeView === 'mj' ? 'mj' : vals.myCharacter ? 'joueur' : null
  const subtitle = activeView === 'mj' ? 'Maître de jeu' : vals.myCharacter ? `Joueur, table ${vals.tableCode}` : 'Joueur'
  const otherPath = routeView === 'mj' ? '/joueur' : '/mj'

  return (
    <div className="app-shell">
      <header className="stage-header">
        <div className="brand">
          <svg className="brand-mark" aria-hidden="true" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="3" style={{ color: 'var(--accent)' }}>
            <rect x="10" y="10" width="36" height="36" transform="rotate(45 28 28)" />
            <circle cx="28" cy="28" r="7" />
          </svg>
          <div>
            <h1 className="brand-title" style={{ margin: 0 }}>AUSPEX</h1>
            <div className="brand-subtitle">{subtitle}</div>
          </div>
        </div>
        {!routeView && (
          <div className="view-tabs" role="group" aria-label="Choix de la vue">
            <button className={`view-tab ${view === 'mj' ? 'active' : ''}`} aria-pressed={view === 'mj'} onClick={() => setView('mj')}>
              Vue MJ
            </button>
            <button className={`view-tab ${view === 'joueur' ? 'active' : ''}`} aria-pressed={view === 'joueur'} onClick={() => setView('joueur')}>
              Vue Joueur
            </button>
          </div>
        )}
        <div className="top-right">
          {combatRole && <CombatResumePill cw={vals.cw} role={combatRole} />}
          {/* Lien vers l'autre vue, en petit dans la barre plutôt qu'un bandeau qui coûtait de la hauteur. */}
          {routeView && !isEmbedded && (
            <a className="route-link" href={otherPath} target="_blank" rel="noreferrer">
              Ouvrir la {routeView === 'mj' ? 'vue Joueur' : 'vue MJ'}
            </a>
          )}
          {scenario && (
            <span className="demo-chip" title="Table de démonstration, distincte de la vraie table">
              Démo
            </span>
          )}
          <DiceHelp />
          <span className="online-chip">
            <span className="status-dot" aria-hidden="true" />
            En ligne
          </span>
        </div>
      </header>

      <main className="app-main">
        {vals.loading ? (
          <div className="helper-text">Connexion au serveur…</div>
        ) : activeView === 'mj' ? (
          showMjHome ? (
            <div className="screen-scroll">
              <MjHome vals={vals} ambianceInitiale={scenario?.ambiance} onGoToDashboard={() => setMjSubView('dashboard')} onStayHome={() => setMjSubView('home')} />
            </div>
          ) : (
            <GmView vals={vals} demo={!!scenario} onManageCharacters={() => setMjSubView('home')} />
          )
        ) : vals.myCharacter ? (
          <PlayerView vals={vals} />
        ) : (
          <div className="screen-scroll">
            <JoinTable vals={vals} lockedCode={scenario ? vals.tableCode : null} onCodeStatus={setJoinCodeOk} />
          </div>
        )}
      </main>

      {combatRole && <CombatWindow key={combatRole} cw={vals.cw} role={combatRole} />}

      {scenario && !vals.loading && <DemoGuide key={activeView} vals={vals} scenario={scenario} mode={activeView} embedded={isEmbedded} />}
    </div>
  )
}
