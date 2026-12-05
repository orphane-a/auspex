import * as db from './db.js'
import {
  COMBAT_END_TITLES,
  attackOutcomeLabel,
  combatOutcome,
  fighterKey,
  firstFighterIndex,
  initiativeOrder,
  nextFighterIndex,
  rollInitiative,
} from '../src/gameLogic.js'

// Combat en tours (ticket 107) : transitions de l'état `table_state.combat`. Les
// règles elles-mêmes (initiative, ordre, fin) vivent dans src/gameLogic.js ; ce
// module les applique à l'état persisté et tient le journal. Aucune requête HTTP
// ici : routes.js valide les entrées puis appelle ces fonctions.

const JOURNAL_MAX = 60

export function entityOf(fighter) {
  return fighter.type === 'npc' ? db.getNpc(fighter.id) : db.getCharacter(fighter.id)
}

// Combat en cours (en attente d'initiative ou en tours), ou null. Un combat
// terminé reste en base pour l'écran de fin, mais n'est plus « en cours ».
export function activeCombat() {
  const combat = db.getTableState().combat
  return combat && combat.phase !== 'ended' ? combat : null
}

export function activeFighter(combat) {
  if (!combat || combat.phase !== 'fighting' || combat.activeIndex == null) return null
  const key = combat.order[combat.activeIndex]
  return combat.fighters.find((f) => f.key === key) || null
}

function log(combat, text, kind = 'info') {
  const id = (combat.journal.at(-1)?.id ?? 0) + 1
  combat.journal = [...combat.journal, { id, round: combat.round, kind, text }].slice(-JOURNAL_MAX)
}

export function buildFighter(type, entity) {
  return {
    key: fighterKey(type, entity.id),
    type,
    id: entity.id,
    name: entity.name,
    agility: entity.characteristics?.Agi || 0,
    // PNJ et fictifs lancent seuls ; un vrai joueur clique son propre jet.
    auto: type === 'npc' || !!entity.fictional,
    initiative: null,
    dead: false,
  }
}

// Création (exigences 2 et 3) : les PNJ reçoivent leur initiative tout de suite,
// côté serveur. Les fictifs lancent un peu après (routes.js), les joueurs cliquent.
export function createCombat(fighters) {
  const combat = {
    id: Date.now(),
    phase: 'initiative',
    round: 0,
    fighters: fighters.map((f) => (f.type === 'npc' ? { ...f, initiative: rollInitiative(f.agility) } : f)),
    order: [],
    activeIndex: null,
    journal: [],
    result: null,
  }
  log(combat, 'Le combat est lancé. Jets d’initiative en cours.')
  startIfReady(combat)
  db.setCombat(combat)
  db.setAttack(null)
  return combat
}

// Le combat ne commence qu'une fois tous les jets faits (exigence 5). L'ordre est
// alors figé pour toute la durée du combat (exigence 6).
function startIfReady(combat) {
  if (combat.phase !== 'initiative') return
  if (combat.fighters.some((f) => !f.dead && !f.initiative)) return
  combat.order = initiativeOrder(combat.fighters)
  combat.round = 1
  combat.phase = 'fighting'
  combat.activeIndex = firstFighterIndex(combat.order, combat.fighters)
  const first = activeFighter(combat)
  log(combat, `Round 1. ${first ? `${first.name} joue en premier.` : ''}`.trim())
}

export function rollFighterInitiative(combat, key) {
  const fighter = combat.fighters.find((f) => f.key === key)
  const initiative = rollInitiative(fighter.agility)
  combat.fighters = combat.fighters.map((f) => (f.key === key ? { ...f, initiative } : f))
  startIfReady(combat)
  db.setCombat(combat)
  return initiative
}

// Morts (exigence 10 et question ouverte 5) : 0 PV, ou fiche retirée de la table.
// Un mort le reste jusqu'à la fin du combat, même si le MJ remonte ses PV.
function markDeaths(combat) {
  let changed = false
  combat.fighters = combat.fighters.map((f) => {
    if (f.dead) return f
    const entity = entityOf(f)
    if (entity && entity.pv.current > 0) return f
    changed = true
    log(combat, entity ? `${f.name} est mort.` : `${f.name} a quitté la table.`, 'death')
    return { ...f, dead: true }
  })
  return changed
}

function finishIfOver(combat) {
  const outcome = combatOutcome(combat.fighters)
  if (!outcome) return false
  endCombat(combat, outcome)
  return true
}

function endCombat(combat, result) {
  combat.phase = 'ended'
  combat.result = result
  combat.activeIndex = null
  log(combat, `${COMBAT_END_TITLES[result]}.`, 'end')
}

// Tour suivant (exigence 9) : prochain vivant dans l'ordre, nouveau round après
// le dernier.
function advanceTurn(combat) {
  const next = nextFighterIndex(combat.order, combat.fighters, combat.activeIndex ?? -1)
  if (!next) return endCombat(combat, combatOutcome(combat.fighters) || 'abandoned')
  if (next.wrapped) {
    combat.round += 1
    log(combat, `Round ${combat.round}.`, 'round')
  }
  combat.activeIndex = next.index
}

// Appelé quand une séquence d'attaque du combat se termine (raté, esquivé, touché).
export function afterAttackResolved(attack) {
  const combat = activeCombat()
  if (!combat || attack.combatId !== combat.id || combat.phase !== 'fighting') return
  const attacker = combat.fighters.find((f) => f.key === fighterKey(attack.attacker.type, attack.attacker.id))
  const defender = combat.fighters.find((f) => f.key === fighterKey(attack.defender.type, attack.defender.id))
  log(combat, `${attacker?.name ?? '?'} attaque ${defender?.name ?? '?'} : ${attackOutcomeLabel(attack)}.`, 'attack')
  combat.lastAttackId = attack.id
  markDeaths(combat)
  if (!finishIfOver(combat)) advanceTurn(combat)
  db.setCombat(combat)
}

// Filet après tout changement de la table (PV réglés à la main, fiche retirée) :
// marque les morts, termine le combat si un camp est tombé, saute le tour d'un
// actif mort quand aucune séquence d'attaque ne l'attend.
export function refreshCombat() {
  const combat = activeCombat()
  if (!combat) return false
  if (!markDeaths(combat)) return false
  if (!finishIfOver(combat)) {
    startIfReady(combat)
    const active = activeFighter(combat)
    const attack = db.getTableState().attack
    const pending = attack && attack.combatId === combat.id && ['pending-attack-roll', 'pending-dodge'].includes(attack.outcome)
    if (active?.dead && !pending) advanceTurn(combat)
  }
  db.setCombat(combat)
  return true
}

export function skipTurn(combat) {
  const active = activeFighter(combat)
  log(combat, `${active?.name ?? '?'} passe son tour.`, 'skip')
  advanceTurn(combat)
  db.setCombat(combat)
}

// Abandon (exigence 12) : une séquence d'attaque en cours est annulée sans
// appliquer de dégâts ; les PV déjà perdus restent perdus.
export function abandonCombat(combat) {
  const attack = db.getTableState().attack
  if (attack && attack.combatId === combat.id && ['pending-attack-roll', 'pending-dodge'].includes(attack.outcome)) db.setAttack(null)
  endCombat(combat, 'abandoned')
  db.setCombat(combat)
}
