// Repères visuels du scénario guidé (ticket 97, retour du 22/11) : retrouve dans la
// page le vrai bouton d'Auspex sur lequel cliquer, sans rien changer à l'interface.
// Les boutons sont retrouvés par leur classe et leur texte, tels qu'Auspex les
// affiche ; si l'un d'eux change de libellé, le repère disparaît simplement et la
// consigne écrite reste.
//
// Ticket 99 : les modales sont découpées en champs numérotés (« 1 Compétence »,
// « 2 Malus »…), les choix sont des `.chipb` / `.pick` marqués `.on`, et les dés se
// lancent depuis le `.roll-zone` des écrans du joueur.
import { malusDisplay } from '../explain.js'

const text = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
const visible = (el) => !!el && el.getClientRects().length > 0 && !el.disabled
const isActive = (el) => el.classList.contains('on') || el.getAttribute('aria-pressed') === 'true'

function findButton(root, selector, predicate) {
  if (!root) return null
  return [...root.querySelectorAll(selector)].find((el) => visible(el) && predicate(text(el))) || null
}

function openModal(title) {
  return [...document.querySelectorAll('.modal-sheet')].find((m) => text(m.querySelector('.modal-head h2') || m).startsWith(title)) || null
}

// Champ numéroté d'une modale : la légende commence par son numéro (`.n`).
function field(modal, n) {
  return [...modal.querySelectorAll('fieldset.field')].find((f) => text(f.querySelector('legend .n') || f) === String(n)) || null
}

// Dans un champ de la modale d'attaque, les listes sont précédées de leur titre (« PNJ », « Joueurs »).
function pickInGroup(fieldset, groupTitle, name) {
  if (!fieldset) return null
  const label = [...fieldset.querySelectorAll('.pick-group')].find((l) => text(l) === groupTitle)
  const list = label?.nextElementSibling
  if (!list) return null
  return [...list.querySelectorAll('.pick')].find((b) => text(b.querySelector('.pick-name') || b).startsWith(name)) || null
}

function gmAction(label) {
  return findButton(document, '.actions .btn', (t) => t.includes(label))
}

function launchTestTarget({ skill, malus }) {
  const modal = openModal('Ordonner un test')
  if (!modal) {
    const open = gmAction('Ordonner un test')
    if (open) return { el: open, hint: 'Ordonner un test' }
    // Les résultats du test précédent sont encore affichés : on les referme d'abord.
    return { el: gmAction('Nouveau test'), hint: 'Nouveau test' }
  }
  const skills = field(modal, 1)
  const chip = findButton(skills, '.chipb', (t) => t === skill)
  if (!chip) {
    const all = findButton(skills, '.skill-tab', (t) => t === 'Toutes')
    if (all && !isActive(all)) return { el: all, hint: 'Toutes les compétences' }
  }
  if (chip && !isActive(chip)) return { el: chip, hint: skill }
  const malusField = field(modal, 2)
  const activeMalus = malusField && [...malusField.querySelectorAll('.chipb')].find(isActive)
  const wanted = malus ? malusDisplay(malus) : null
  if (wanted && (!activeMalus || text(activeMalus) !== wanted)) return { el: findButton(malusField, '.chipb', (t) => t === wanted), hint: `Malus ${wanted}` }
  if (!wanted && activeMalus) return { el: activeMalus, hint: 'Retirer le malus' }
  const all = findButton(field(modal, 3), '.chipb', (t) => t.startsWith("Toute l'équipe"))
  if (all && !isActive(all)) return { el: all, hint: "Toute l'équipe" }
  return { el: findButton(modal, '.modal-foot .btn', (t) => t.includes("Transmettre l'ordre")), hint: "Transmettre l'ordre" }
}

// Fenêtre de combat (ticket 107). Réduite, on montre le bandeau qui la rouvre.
function combatWindow() {
  return document.querySelector('.cw')
}
function reopenCombat() {
  const pill = findButton(document, '.cpill', () => true)
  return pill ? { el: pill, hint: 'Revenir au combat' } : null
}

function launchCombatTarget({ names }) {
  const cw = combatWindow()
  if (!cw) return reopenCombat() || { el: gmAction('Lancer un combat'), hint: 'Lancer un combat' }
  for (const name of names) {
    const box = [...cw.querySelectorAll('.cw-check')].find((l) => text(l.querySelector('.nm') || l).startsWith(name))
    if (box && !box.classList.contains('on') && !box.classList.contains('dis')) return { el: box, hint: name }
  }
  return { el: findButton(cw, '.cw-foot .btn', (t) => t.includes("Passer à l'initiative")), hint: "Passer à l'initiative" }
}

function combatButton(label) {
  const cw = combatWindow()
  if (!cw) return reopenCombat()
  return { el: findButton(cw, '.btn', (t) => t.startsWith(label)), hint: label }
}

function combatTurnTarget() {
  const cw = combatWindow()
  if (!cw) return reopenCombat()
  if (!cw.querySelector('.cw-tgt.on')) {
    const first = [...cw.querySelectorAll('.cw-tgt')].find((b) => b.getAttribute('aria-disabled') !== 'true')
    return first ? { el: cw.querySelector('.cw-targets'), hint: 'Choisissez une cible' } : null
  }
  return { el: findButton(cw, '.cw-launch', () => true), hint: "Lancer l'attaque" }
}

// Ticket 102 : marge autour du bouton visé, partagée par le cadre qui pulse et par la
// découpe du voile, pour qu'ils restent exactement superposés.
export const HOLE_MARGIN = 6

export function dimHole(rect, margin = HOLE_MARGIN) {
  if (!rect) return null
  const { top, left, width, height } = rect
  if (![top, left, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  return { top: top - margin, left: left - margin, width: width + margin * 2, height: height + margin * 2 }
}

export function resolveTarget(target) {
  if (!target) return null
  switch (target.kind) {
    case 'launchTest':
      return launchTestTarget(target)
    case 'launchCombat':
      return launchCombatTarget(target)
    case 'combatTurn':
      return combatTurnTarget()
    case 'combatInitiative':
      return combatButton('Lancer mon initiative')
    case 'combatAttackRoll':
      return combatButton("Lancer le jet d'attaque")
    case 'combatDodge':
      return combatButton('Lancer mon esquive')
    // Le même bouton sert au test (« Lancer le dé ») et à l'attaque (« Lancer l'attaque ») :
    // le repère reprend son libellé.
    case 'playerRoll': {
      const el = findButton(document, '.roll-zone .btn:not(.danger)', () => true)
      return { el, hint: el ? text(el) : 'Lancer le dé' }
    }
    case 'playerDodge':
      return { el: findButton(document, '.roll-zone .btn.danger', () => true), hint: "Lancer l'esquive" }
    default:
      return null
  }
}
