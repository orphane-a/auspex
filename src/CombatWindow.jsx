import { useEffect, useRef } from 'react'
import { FictifBadge, Spinner } from './Avatar.jsx'
import { ErrorMsg } from './FocusParts.jsx'
import { FIRE_MODE_LABELS } from './gameLogic.js'

// Fenêtre de combat (ticket 107) : tout le tunnel (participants, initiative, tours,
// fin) dans une seule popin, au dessus de la vue MJ ou Joueur. « Réduire » ou
// Échap la ferme sans arrêter le combat ; un bandeau permet d'y revenir.
// Règle de confidentialité : la vue Joueur n'affiche jamais de chiffre de
// caractéristique, de seuil ni de total d'initiative. Le MJ voit tout.

const STEPS = ['Participants', 'Initiative', 'Combat']

function SwordIcon({ size = 22 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
      <path d="m13 19 6-6M16 16l4 4M19 21l2-2" />
    </svg>
  )
}

function Stepper({ step }) {
  return (
    <ol className="cw-stepper" aria-label="Étapes du combat">
      {STEPS.map((label, i) => {
        const n = i + 1
        return (
          <li key={label} className={n < step ? 'done' : n === step ? 'now' : ''} aria-current={n === step ? 'step' : undefined}>
            <span className="n">{n}</span>
            {label}
          </li>
        )
      })}
    </ol>
  )
}

function MiniPv({ f }) {
  return (
    <div className="cw-pv">
      <div
        className="cw-pv-track"
        role="progressbar"
        aria-label={`Points de vie de ${f.name}`}
        aria-valuemin={0}
        aria-valuemax={f.pvMax}
        aria-valuenow={f.pvCurrent}
        aria-valuetext={`${f.pvCurrent} sur ${f.pvMax}`}
      >
        <div className={`cw-pv-fill pv-${f.pvStatusKey}`} style={{ width: `${Math.round(f.pvRatio * 100)}%` }} />
      </div>
      <span className="cw-pv-val">
        {f.pvCurrent}
        <span> / {f.pvMax}</span>
      </span>
    </div>
  )
}

function Camp({ f }) {
  return <span className={`cw-camp${f.isPc ? '' : ' pnj'}`}>{f.isPc ? 'PJ' : 'PNJ'}</span>
}

function initiativeDetail(f) {
  const ini = f.gm.initiative
  if (!ini) return `Agilité ${f.gm.agility}, bonus de ${Math.floor(f.gm.agility / 10)}`
  return `${f.auto ? 'Automatique. ' : ''}Dé ${ini.die}, plus ${ini.bonus} pour l'Agilité ${f.gm.agility}`
}

function FighterRow({ f, gm, phase }) {
  const cls = ['cw-fighter', f.isActive && 'active', f.dead && 'dead', !f.hasInitiative && phase === 'initiative' && 'waiting'].filter(Boolean).join(' ')
  return (
    <li className={cls} aria-current={f.isActive ? 'true' : undefined}>
      <span className="rank">{f.rank ?? '.'}</span>
      <div className="who">
        <span className="name">
          <span className="nm">{f.name}</span>
          <Camp f={f} />
          {f.fictional && <FictifBadge />}
          {f.isMe && <span className="cw-mine">Vous</span>}
          {f.isActive && <span className="cw-now">À son tour</span>}
          {f.dead && <span className="cw-dead">Mort</span>}
          {f.offline && !f.dead && <span className="cw-off">Hors ligne</span>}
        </span>
        {gm && phase === 'initiative' && <span className="meta">{initiativeDetail(f)}</span>}
        {f.dead && phase !== 'initiative' && <span className="meta">Son tour sera sauté</span>}
      </div>
      {phase === 'initiative' ? (
        f.hasInitiative ? (
          gm ? (
            <span className="cw-ini">
              Initiative <strong>{f.gm.initiative.total}</strong>
            </span>
          ) : (
            <span className="cw-ini">Jet fait</span>
          )
        ) : (
          <span className="cw-wait">
            <Spinner />
            {f.auto ? 'Jet automatique…' : 'Jet attendu'}
          </span>
        )
      ) : (
        <div className="side">
          {gm && f.gm.initiative && (
            <span className="cw-ini">
              Initiative <strong>{f.gm.initiative.total}</strong>
            </span>
          )}
          <MiniPv f={f} />
        </div>
      )}
    </li>
  )
}

function Order({ view, gm }) {
  return (
    <div className="cw-pane">
      <h3 className="cw-pane-title">
        {view.phase === 'initiative' ? 'Ordre provisoire' : 'Ordre de jeu'}
        {view.phase === 'initiative' && (
          <span className="live-tag" role="status">
            <span className="live-dot" aria-hidden="true" />
            {view.receivedCount} sur {view.fighters.length}
          </span>
        )}
      </h3>
      <ol className="cw-order" aria-label={view.phase === 'initiative' ? 'Ordre provisoire' : 'Ordre de jeu'}>
        {view.fighters.map((f) => (
          <FighterRow key={f.key} f={f} gm={gm} phase={view.phase} />
        ))}
      </ol>
      {view.phase !== 'initiative' && <Journal view={view} />}
    </div>
  )
}

function Journal({ view }) {
  if (view.journal.length === 0) return null
  return (
    <div className="cw-journal-wrap">
      <h3 className="cw-pane-title">Journal du combat</h3>
      <ul className="cw-journal" aria-label="Journal du combat" aria-live="polite">
        {view.journal.slice(0, 30).map((line) => (
          <li key={line.id} className={line.kind}>
            <span className="r">{line.round > 0 ? `Round ${line.round}` : 'Début'}</span>
            <span>{line.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function LastAttack({ view }) {
  if (!view.lastAttackText) return null
  return (
    <p className="cw-last" role="status">
      <span className="k">Dernière attaque</span>
      {view.lastAttackText}
    </p>
  )
}

// ── Étape 1 : participants (MJ) ─────────────────────────────────────────────
function Setup({ cw }) {
  const noNpc = cw.npcOptions.length === 0
  const missing = cw.setupError ? { pc: cw.chosenPcCount === 0, npc: cw.chosenNpcCount === 0 } : {}
  const Column = ({ title, options, type, shortcut, empty, error }) => (
    <fieldset className={`cw-col${error ? ' invalid' : ''}`}>
      <legend>
        {title}{' '}
        <span className="hint">
          {options.filter((o) => o.checked).length} sur {options.length} cochés
        </span>
      </legend>
      {options.length === 0 ? (
        <p className="whoall-hint">{empty}</p>
      ) : (
        <>
          <button type="button" className="btn ghost sm" onClick={() => cw.checkAll(type)}>
            {shortcut}
          </button>
          <div className="cw-checks">
            {options.map((o) => (
              <label key={o.key} className={`cw-check${o.checked ? ' on' : ''}${o.disabled ? ' dis' : ''}`}>
                <input type="checkbox" checked={o.checked} disabled={o.disabled} onChange={() => cw.toggle(o.key)} />
                <span>
                  <span className="nm">
                    {o.name}
                    {o.fictional && <FictifBadge />}
                  </span>
                  <span className="sub">{o.reason || `Agilité ${o.agility}, ${o.pvCurrent} sur ${o.pvMax} points de vie`}</span>
                </span>
              </label>
            ))}
          </div>
        </>
      )}
    </fieldset>
  )
  return (
    <>
      <div className="cw-body two-cols">
        {Column({ title: 'Personnages joueurs', options: cw.pcOptions, type: 'character', shortcut: 'Cocher tous les joueurs connectés', empty: "Aucun personnage à la table. Importez une fiche depuis l'écran Personnages.", error: missing.pc })}
        {Column({ title: 'PNJ', options: cw.npcOptions, type: 'npc', shortcut: 'Cocher tous les PNJ', empty: "Aucun PNJ en jeu. Importez des PNJ depuis l'écran Personnages pour lancer un combat.", error: missing.npc })}
      </div>
      <div className="cw-foot column">
        <ErrorMsg>{cw.setupError}</ErrorMsg>
        <div className="cw-foot-row">
          <p className="summary" aria-live="polite">
            {cw.chosenPcCount > 0 || cw.chosenNpcCount > 0
              ? `${cw.chosenPcCount} personnage${cw.chosenPcCount > 1 ? 's' : ''} joueur${cw.chosenPcCount > 1 ? 's' : ''} contre ${cw.chosenNpcCount} PNJ. Les PNJ lancent leur initiative tout de suite, chaque joueur lance la sienne.`
              : 'Cochez les combattants des deux camps.'}
          </p>
          <div className="cw-foot-actions">
            <button type="button" className="btn ghost" onClick={cw.close}>
              Annuler
            </button>
            <button type="button" className="btn" onClick={cw.startCombat} disabled={cw.busy || noNpc}>
              Passer à l'initiative
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

// ── Étape 2 : initiative ────────────────────────────────────────────────────
function InitiativeAction({ view, cw, gm }) {
  if (gm) {
    const next = view.awaitingInitiative.find((f) => !f.auto) || view.awaitingInitiative[0]
    return (
      <div className="cw-act">
        <p className="cw-act-step">Étape 2 sur 3, initiative</p>
        <h3>{next ? `${next.name} doit lancer son initiative` : 'Tous les jets sont faits'}</h3>
        <p className="lead">
          Les PNJ ont lancé automatiquement. Le combat démarre tout seul au dernier jet. Initiative : un dé à 10 faces, plus le chiffre des dizaines de l'Agilité.
        </p>
        <WaitingNotice view={view} cw={cw} />
      </div>
    )
  }
  if (!view.me) {
    return (
      <div className="cw-act idle">
        <h3>Jets d'initiative en cours</h3>
        <p className="lead">Vous ne participez pas à ce combat. Vous pouvez le suivre ici.</p>
      </div>
    )
  }
  if (view.myInitiativePending) {
    return (
      <div className="cw-act">
        <p className="cw-act-step">À vous de jouer</p>
        <h3>Lancez votre initiative</h3>
        <p className="lead">Un dé à 10 faces, plus un bonus lié à votre agilité. Plus le total est haut, plus vous jouez tôt.</p>
        <div className="roll-zone">
          <span className={`die${cw.busy ? ' rolling' : ''}`} aria-hidden="true">
            d10
          </span>
          {cw.busy ? (
            <p className="inline-status" role="status">
              Le dé roule…
            </p>
          ) : (
            <button type="button" className="btn big" onClick={cw.rollInitiative}>
              Lancer mon initiative
            </button>
          )}
        </div>
        <ErrorMsg>{cw.actionError}</ErrorMsg>
      </div>
    )
  }
  return (
    <div className="cw-act idle">
      <h3>Initiative lancée</h3>
      {cw.myInitiative && <p className="lead">Votre dé : {cw.myInitiative.die}</p>}
      {view.me.rank && <p className="lead">Vous êtes en {view.me.rankText} position pour l'instant.</p>}
      <p className="lead">Le combat commence dès que tout le monde a lancé.</p>
    </div>
  )
}

function WaitingNotice({ view, cw }) {
  const f = view.waitingOn
  if (!f || cw.waitAcknowledged) return null
  const isTurn = view.phase === 'fighting' && view.active?.key === f.key
  const text =
    view.phase === 'initiative'
      ? `${f.name} est déconnecté et son jet d'initiative est attendu. Le combat est en pause jusqu'à son retour.`
      : isTurn
        ? `${f.name} est déconnecté et c'est son tour. Le combat est en pause jusqu'à son retour.`
        : `${f.name} est déconnecté et doit lancer son esquive. Le combat est en pause jusqu'à son retour.`
  return (
    <div className="cw-warn" role="alert">
      <strong>{text}</strong>
      <div className="cw-warn-actions">
        <button type="button" className="btn ghost sm" onClick={cw.acknowledgeWait}>
          Attendre son retour
        </button>
        {view.phase === 'fighting' && view.active && (
          <button type="button" className="btn ghost sm" onClick={cw.skipTurn} disabled={cw.busy}>
            {view.pendingAttack ? `Annuler l'attaque et passer le tour de ${view.active.name}` : 'Passer son tour'}
          </button>
        )}
        <button type="button" className="btn danger-ghost sm" onClick={cw.askAbandon}>
          Abandonner le combat
        </button>
      </div>
    </div>
  )
}

// ── Étape 3 : tours ─────────────────────────────────────────────────────────
function TargetPicker({ view, cw }) {
  return (
    <fieldset className="cw-field">
      <legend>
        <span className="n">1</span> Cible
      </legend>
      <div className="cw-targets" role="radiogroup" aria-label="Cible">
        {view.targets.map((t) => {
          const refusal = cw.targetRefusal(t)
          const on = cw.targetKey === t.key
          return (
            <button
              key={t.key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={!!refusal}
              className={`cw-tgt${on ? ' on' : ''}${t.dead ? ' dead' : ''}${refusal && !t.dead ? ' off' : ''}`}
              onClick={() => (refusal ? cw.refuseTarget(refusal) : cw.selectTarget(t.key))}
            >
              <span className="name">
                {t.name} <Camp f={t} />
                {t.dead && <span className="cw-dead">Mort</span>}
                {t.offline && !t.dead && <span className="cw-off">Hors ligne</span>}
              </span>
              <MiniPv f={t} />
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function WeaponPicker({ view, cw }) {
  const weapons = view.active.weapons
  return (
    <fieldset className="cw-field">
      <legend>
        <span className="n">2</span> Arme et mode de tir
      </legend>
      {weapons.length === 0 ? (
        <p className="whoall-hint">{view.active.name} n'a aucune arme utilisable. Passez son tour.</p>
      ) : (
        <>
          <div className="chips" role="group" aria-label="Arme">
            {weapons.map((w) => (
              <button key={w.name} type="button" className={`chipb${cw.weaponName === w.name ? ' on' : ''}`} aria-pressed={cw.weaponName === w.name} onClick={() => cw.selectWeapon(w.name)}>
                {w.name}, {w.damage} dégâts
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Mode de tir">
            {cw.weaponModes.map((m) => (
              <button key={m.key} type="button" className={`chipb${cw.fireMode === m.key ? ' on' : ''}`} aria-pressed={cw.fireMode === m.key} onClick={() => cw.setFireMode(m.key)}>
                {m.label}
              </button>
            ))}
          </div>
        </>
      )}
    </fieldset>
  )
}

function SequenceSteps({ outcome }) {
  const step = outcome === 'pending-attack-roll' ? 1 : outcome === 'pending-dodge' ? 2 : 3
  return (
    <ol className="steps" aria-label="Étapes de l'attaque">
      {['Attaque', 'Esquive', 'Dégâts'].map((label, i) => (
        <li key={label} className={i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''} aria-current={i + 1 === step ? 'step' : undefined}>
          {i + 1} {label}
        </li>
      ))}
    </ol>
  )
}

function nextAliveName(view) {
  const list = view.fighters
  const i = list.findIndex((f) => f.isActive)
  for (let k = 1; k <= list.length; k++) {
    const f = list[(i + k) % list.length]
    if (!f.dead && !f.isActive) return f.name
  }
  return null
}

function GmTurn({ view, cw }) {
  const active = view.active
  const a = view.pendingAttack
  if (!active) return null
  if (a) {
    const next = nextAliveName(view)
    return (
      <div className="cw-act">
        <p className="cw-act-step">Round {view.round}, attaque en cours</p>
        <h3>
          {view.attacker?.name} attaque {view.defender?.name}
        </h3>
        <SequenceSteps outcome={a.outcome} />
        <p className="lead">
          {a.weaponName}, {view.fireModeLabel.toLowerCase()}.{' '}
          {a.attackRoll != null ? `Jet d'attaque ${a.attackRoll} sur un seuil de ${view.attacker?.gm.dexterity}.` : `Seuil d'attaque : Dextérité ${view.attacker?.gm.dexterity}.`}
        </p>
        {a.outcome === 'pending-attack-roll' &&
          (view.attacker?.auto ? (
            <p className="inline-status auto-roll" role="status">
              <Spinner />
              Jet d'attaque automatique de {view.attacker.name}…
            </p>
          ) : (
            <p className="inline-status" role="status">
              <Spinner />
              En attente du jet d'attaque de {view.attacker?.name}
            </p>
          ))}
        {a.outcome === 'pending-dodge' &&
          (view.defender?.isPc ? (
            <p className="inline-status" role="status">
              <Spinner />
              {view.defender.auto ? `Esquive automatique de ${view.defender.name}…` : `Touché. En attente de l'esquive de ${view.defender.name}`}
            </p>
          ) : (
            <button type="button" className="btn" onClick={cw.npcDodge} disabled={cw.busy}>
              Lancer l'esquive de {view.defender?.name}
            </button>
          ))}
        {next && <p className="kbd-hint">Le tour passera tout seul à {next} une fois l'attaque résolue.</p>}
        <WaitingNotice view={view} cw={cw} />
        <ErrorMsg>{cw.actionError}</ErrorMsg>
      </div>
    )
  }
  return (
    <div className="cw-act">
      <p className="cw-act-step">
        Round {view.round}, Dextérité {active.gm.dexterity}
      </p>
      <h3>Tour de {active.name}</h3>
      <WaitingNotice view={view} cw={cw} />
      <TargetPicker view={view} cw={cw} />
      <WeaponPicker view={view} cw={cw} />
      <ErrorMsg>{cw.actionError}</ErrorMsg>
      <button type="button" className="btn big cw-launch" onClick={cw.launchTurnAttack} disabled={cw.busy || active.weapons.length === 0}>
        {active.isPc && !active.auto ? `Demander le jet d'attaque à ${active.name}` : `Lancer l'attaque de ${active.name}`}
      </button>
    </div>
  )
}

function PlayerTurn({ view, cw }) {
  const a = view.pendingAttack
  if (view.myAttackRoll) {
    return (
      <div className="cw-act">
        <p className="cw-act-step">À vous de jouer</p>
        <h3>Attaquez {view.defender?.name}</h3>
        <div className="cw-chosen">
          <span className="k">Choisi par le Maître de Jeu</span>
          {a.weaponName}, {(FIRE_MODE_LABELS[a.fireMode] || '').toLowerCase()}
        </div>
        <p className="lead">Si vous touchez, {view.defender?.name} tente d'esquiver.</p>
        <button type="button" className="btn big" onClick={cw.rollAttack} disabled={cw.busy}>
          Lancer le jet d'attaque
        </button>
        <ErrorMsg>{cw.actionError}</ErrorMsg>
      </div>
    )
  }
  if (view.myDodge) {
    return (
      <div className="cw-act danger">
        <p className="cw-act-step">À vous de jouer</p>
        <h3>{view.attacker?.name} vous a touché</h3>
        <p className="lead">Lancez votre esquive pour éviter les dégâts.</p>
        <button type="button" className="btn big danger" onClick={cw.rollDodge} disabled={cw.busy}>
          Lancer mon esquive
        </button>
        <ErrorMsg>{cw.actionError}</ErrorMsg>
      </div>
    )
  }
  if (view.myTurn) {
    return (
      <div className="cw-act">
        <p className="cw-act-step">Round {view.round}</p>
        <h3>À vous de jouer</h3>
        <p className="lead">Le Maître de Jeu choisit votre cible et votre arme. Votre bouton d'attaque apparaîtra ici.</p>
      </div>
    )
  }
  return (
    <div className="cw-act idle">
      <p className="cw-act-step">Round {view.round}</p>
      <h3>{view.active ? `Tour de ${view.active.name}` : 'Combat en cours'}</h3>
      {a ? (
        <p className="inline-status" role="status">
          <Spinner />
          {view.attacker?.name} attaque {view.defender?.name}.
        </p>
      ) : null}
      {!view.me && <p className="lead">Vous ne participez pas à ce combat. Vous pouvez le suivre ici.</p>}
      {view.me?.dead && <p className="lead">Votre personnage est mort. Vous pouvez suivre la fin du combat.</p>}
    </div>
  )
}

// ── Fin ─────────────────────────────────────────────────────────────────────
function CombatEnd({ view, cw }) {
  const r = view.recap
  return (
    <div className="cw-body single">
      <div className="cw-end">
        <h3 className={`focus-title ${view.result === 'victory' ? 'ok' : view.result === 'defeat' ? 'ko' : ''}`} role="status">
          {view.endTitle}
        </h3>
        <ul className="cw-recap">
          <li>
            <strong>{r.rounds}</strong> round{r.rounds > 1 ? 's' : ''}
          </li>
          <li>
            <strong>{r.npcDead}</strong> ennemi{r.npcDead > 1 ? 's' : ''} mort{r.npcDead > 1 ? 's' : ''} sur {r.npcTotal}
          </li>
          <li>
            <strong>{r.pcDead}</strong> allié{r.pcDead > 1 ? 's' : ''} mort{r.pcDead > 1 ? 's' : ''} sur {r.pcTotal}
          </li>
        </ul>
        <LastAttack view={view} />
        <Journal view={view} />
        <button type="button" className="btn big" onClick={cw.close}>
          Fermer
        </button>
      </div>
    </div>
  )
}

function AbandonConfirm({ view, cw }) {
  const keep = useRef(null)
  useEffect(() => keep.current?.focus(), [])
  const dodgePending = view.pendingAttack?.outcome === 'pending-dodge'
  return (
    <div className="cw-confirm">
      <div className="cw-confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="h-abandon" aria-describedby="p-abandon">
        <h3 id="h-abandon">Abandonner le combat ?</h3>
        <p id="p-abandon">
          Le combat se termine pour tout le monde.
          {view.pendingAttack ? (dodgePending ? " L'attaque en cours et son esquive en attente seront annulées, sans dégâts." : " L'attaque en cours sera annulée, sans dégâts.") : ''} Les points de vie déjà perdus restent perdus.
        </p>
        <ErrorMsg>{cw.actionError}</ErrorMsg>
        <div className="cw-foot-actions">
          <button type="button" className="btn danger" onClick={cw.abandon} disabled={cw.busy}>
            Abandonner
          </button>
          <button type="button" className="btn ghost" ref={keep} onClick={cw.cancelAbandon}>
            Continuer le combat
          </button>
        </div>
      </div>
    </div>
  )
}

export default function CombatWindow({ cw, role }) {
  const gm = role === 'mj'
  const view = cw.view
  const ref = useRef(null)
  const bodyRef = useRef(null)
  // Sur téléphone, l'action change en haut de la fenêtre : on y remonte à chaque étape.
  const actionKey = `${view?.phase}:${view?.active?.key}:${view?.pendingAttack?.outcome ?? ''}:${view?.round}`
  useEffect(() => {
    bodyRef.current?.scrollTo?.({ top: 0 })
  }, [actionKey])

  useEffect(() => {
    if (!cw.windowOpen) return
    ref.current?.focus()
    function onKey(e) {
      if (e.key !== 'Escape' || cw.confirmAbandon) return
      cw.close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [cw.windowOpen, cw.confirmAbandon, view?.phase])

  if (!cw.windowOpen) return null
  if (cw.showSetup && !gm) return null

  const setup = cw.showSetup
  const step = setup ? 1 : view?.phase === 'initiative' ? 2 : 3
  const title = setup ? 'Nouveau combat' : 'Combat'

  return (
    <div className="cw-layer">
      <div className="cw" role="dialog" aria-modal="true" aria-labelledby="h-combat" tabIndex={-1} ref={ref}>
        <div className="cw-head">
          <h2 id="h-combat">
            <SwordIcon />
            {title}
          </h2>
          {!view?.ended && <Stepper step={step} />}
          {view?.fighting && <span className="round-chip">Round {view.round}</span>}
          <span className="grow" />
          {!gm && view && !view.ended && <span className="cw-role">{view.me ? (view.me.dead ? 'Mort' : 'Combattant') : 'Spectateur'}</span>}
          {!setup && !view?.ended && (
            <button type="button" className="icon-btn" onClick={cw.close} aria-label="Réduire la fenêtre de combat">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M3 12h10" />
              </svg>
              Réduire
            </button>
          )}
        </div>

        {setup ? (
          <Setup cw={cw} />
        ) : view.ended ? (
          <CombatEnd view={view} cw={cw} />
        ) : (
          <>
            <div className="cw-body" ref={bodyRef}>
              <div className="cw-pane cw-action-pane">
                {view.phase === 'initiative' ? (
                  <InitiativeAction view={view} cw={cw} gm={gm} />
                ) : gm ? (
                  <GmTurn view={view} cw={cw} />
                ) : (
                  <PlayerTurn view={view} cw={cw} />
                )}
                <LastAttack view={view} />
              </div>
              <Order view={view} gm={gm} />
            </div>
            {gm && (
              <div className="cw-foot">
                <button type="button" className="btn danger-ghost sm" onClick={cw.askAbandon}>
                  Abandonner le combat
                </button>
                {view.fighting && view.active && (
                  <button type="button" className="btn ghost sm" onClick={cw.skipTurn} disabled={cw.busy || (!!view.pendingAttack && !view.waitingOn)}>
                    Passer le tour de {view.active.name}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {cw.confirmAbandon && view && !view.ended && <AbandonConfirm view={view} cw={cw} />}
      </div>
    </div>
  )
}

// Bandeau d'en tête quand la fenêtre est réduite ; barre fixe en bas sur téléphone.
export function CombatResumePill({ cw, role }) {
  if (!cw.showPill) return null
  const mine = role !== 'mj' && cw.pillMine
  return (
    <button type="button" className={`cpill${mine ? ' me' : ''}`} onClick={cw.restore}>
      <SwordIcon size={18} />
      <span className="txt">{mine ? 'À vous de jouer' : cw.pillText}</span>
      <span className="go">{role === 'mj' ? 'Revenir au combat' : 'Suivre le combat'}</span>
    </button>
  )
}
