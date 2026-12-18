import { FictifBadge, Spinner } from './Avatar.jsx'
import { CloseIcon, ErrorMsg } from './FocusParts.jsx'
import { launchSummary, malusDisplay, whoAllHint } from './explain.js'

// Icône « cercle barré » d'un personnage qui ne peut pas recevoir l'ordre (ticket 111).
function NoIcon() {
  return (
    <svg className="no" aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="10" cy="10" r="8" />
      <path d="M4.5 15.5l11-11" />
    </svg>
  )
}

// Modale « Ordonner un test » (ticket 99) : en tête et pied fixes, seul le corps défile,
// le bouton « Transmettre l'ordre » reste toujours visible. Ticket 111 : une seule liste,
// les compétences de l'équipe en jeu ; les personnages sans la compétence sont grisés.
export default function LaunchModal({ vals }) {
  const canSend = !!vals.selectedSkill && vals.concernedCount > 0 && !vals.sendingRequest

  return (
    <div className="modal-overlay">
      <div className="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="h-launch-modal">
        <div className="modal-head">
          <h2 id="h-launch-modal">Ordonner un test</h2>
          <button type="button" className="close-x" onClick={vals.closeLaunch} aria-label="Fermer">
            <CloseIcon />
          </button>
        </div>
        <div className="modal-body">
          <fieldset className="field">
            <legend>
              <span className="n">1</span> Compétence à tester <span className="hint">Compétences de l'équipe en jeu.</span>
            </legend>
            {vals.skillGroups.length === 0 ? (
              <p className="whoall-hint">Aucun joueur en jeu, aucune compétence à proposer.</p>
            ) : (
              vals.skillGroups.map((group) => (
                <div key={group.characteristic} className="char-group">
                  <p className="pick-group">{group.characteristicName}</p>
                  <div className="chips">
                    {group.chips.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        className={`chipb${c.isActive ? ' on' : ''}`}
                        aria-pressed={c.isActive}
                        aria-label={`${c.name}, ${c.owners} joueur${c.owners > 1 ? 's' : ''} sur ${vals.connectedCount}`}
                        onClick={c.select}
                      >
                        {c.name}
                        <span className="cnt" aria-hidden="true">
                          {c.owners} sur {vals.connectedCount}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </fieldset>

          <fieldset className="field">
            <legend>
              <span className="n">2</span> Malus <span className="hint">Retiré au seuil de chaque joueur. Facultatif.</span>
            </legend>
            <div className="chips">
              {vals.malusOpts.map((m) => (
                <button key={m.label} type="button" className={`chipb${m.isActive ? ' on' : ''}`} aria-pressed={m.isActive} onClick={m.set}>
                  {malusDisplay(m.label)}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="field">
            <legend>
              <span className="n">3</span> Joueurs concernés
            </legend>
            <div className="chips">
              <button type="button" className={`chipb${vals.whoMode === 'all' ? ' on' : ''}`} aria-pressed={vals.whoMode === 'all'} onClick={vals.setWhoAll}>
                Toute l'équipe
              </button>
              <button type="button" className={`chipb${vals.whoMode === 'some' ? ' on' : ''}`} aria-pressed={vals.whoMode === 'some'} onClick={vals.setWhoSome}>
                Sélection
              </button>
            </div>
            {vals.whoMode === 'some' ? (
              vals.selectable.length === 0 ? (
                <p className="whoall-hint">Aucun joueur présent.</p>
              ) : (
                <div className="selectable-list">
                  {vals.selectable.map((p) =>
                    p.disabled ? (
                      <button key={p.id} type="button" className="selectable-row off" disabled aria-disabled="true" aria-describedby={`why-${p.id}`}>
                        <span className="checkbox off" aria-hidden="true">
                          <NoIcon />
                        </span>
                        <span className="selectable-label">{p.name}</span>
                        {p.fictional && <FictifBadge />}
                        <span className="why" id={`why-${p.id}`}>
                          N'a pas cette compétence
                        </span>
                      </button>
                    ) : (
                      <button key={p.id} type="button" className={`selectable-row ${p.isChosen ? 'chosen' : ''}`} aria-pressed={p.isChosen} onClick={p.toggle}>
                        <span className={`checkbox ${p.isChosen ? 'chosen' : ''}`} aria-hidden="true" />
                        <span className={`selectable-label ${p.isChosen ? 'chosen' : ''}`}>{p.name}</span>
                        {p.fictional && <FictifBadge />}
                      </button>
                    ),
                  )}
                </div>
              )
            ) : (
              <p className="whoall-hint">
                {whoAllHint({
                  ableCount: vals.connectedCount - vals.unableNames.length,
                  unableNames: vals.unableNames,
                  connectedCount: vals.connectedCount,
                  fictionalCount: vals.connectedFictionalCount,
                })}
              </p>
            )}
            {vals.uncheckNotice && (
              <p className="live-note" role="status">
                {vals.uncheckNotice}
              </p>
            )}
            {vals.concernedFictionalCount > 0 && <p className="whoall-hint">Les personnages fictifs lancent leur jet automatiquement.</p>}
          </fieldset>
        </div>
        <div className="modal-foot">
          <ErrorMsg>{vals.launchError}</ErrorMsg>
          <div className="foot-row">
            <p className="summary" aria-live="polite">
              {launchSummary({ skill: vals.selectedSkill, malus: vals.selectedMalus, count: vals.concernedCount, fictionalCount: vals.concernedFictionalCount })}
            </p>
            <button type="button" className="btn" disabled={!canSend} aria-busy={vals.sendingRequest || undefined} onClick={vals.sendRequest}>
              {vals.sendingRequest ? (
                <>
                  <Spinner />
                  Transmission en cours
                </>
              ) : (
                "Transmettre l'ordre"
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
