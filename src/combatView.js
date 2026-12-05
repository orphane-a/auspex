import { COMBAT_END_TITLES, FIRE_MODE_LABELS, attackOutcomeLabel, initiativeOrder, pvStatus, rankLabel } from './gameLogic.js'

// Lecture du combat pour l'interface (ticket 107) : fonction pure, partagée par la
// vue MJ et la vue Joueur. Les chiffres de caractéristiques et d'initiative sont
// rangés à part (`gm`) : la vue Joueur ne les affiche jamais.

const PENDING = ['pending-attack-roll', 'pending-dodge']

function entityFor(fighter, characters, npcs) {
  return fighter.type === 'npc' ? npcs.find((n) => n.id === fighter.id) : characters.find((c) => c.id === fighter.id)
}

export function describeCombat({ combat, attack, characters = [], npcs = [], myCharacterId = null }) {
  if (!combat) return null
  const fighting = combat.phase === 'fighting'
  const ended = combat.phase === 'ended'
  const activeKey = fighting && combat.activeIndex != null ? combat.order[combat.activeIndex] : null

  // Pendant l'initiative, ordre provisoire trié au fil des jets ; ensuite, ordre figé.
  const orderKeys =
    combat.order.length > 0
      ? combat.order
      : [...initiativeOrder(combat.fighters.filter((f) => f.initiative)), ...combat.fighters.filter((f) => !f.initiative).map((f) => f.key)]

  const fighters = orderKeys
    .map((key) => combat.fighters.find((f) => f.key === key))
    .filter(Boolean)
    .map((f, i) => {
      const entity = entityFor(f, characters, npcs)
      const pv = entity?.pv ?? { current: 0, max: 0 }
      const isPc = f.type === 'character'
      return {
        key: f.key,
        type: f.type,
        id: f.id,
        name: entity?.name ?? f.name,
        isPc,
        rank: f.initiative ? i + 1 : null,
        rankText: f.initiative ? rankLabel(i + 1) : '',
        dead: !!f.dead,
        isActive: f.key === activeKey,
        isMe: isPc && f.id === myCharacterId,
        fictional: isPc && !!entity?.fictional,
        // Un fictif est toujours présent ; un PNJ n'a jamais de client à attendre.
        offline: isPc && !entity?.fictional && !entity?.connected,
        auto: f.auto,
        hasInitiative: !!f.initiative,
        pvCurrent: pv.current,
        pvMax: pv.max,
        pvRatio: pv.max > 0 ? Math.max(0, Math.min(1, pv.current / pv.max)) : 0,
        pvStatusKey: f.dead ? 'horsCombat' : pvStatus(pv).key,
        weapons: entity?.weapons ?? [],
        gm: {
          agility: f.agility,
          dexterity: entity?.characteristics?.Dex || 0,
          initiative: f.initiative,
        },
      }
    })

  const byKey = (key) => fighters.find((f) => f.key === key) || null
  const sideKey = (side) => (side ? `${side.type}:${side.id}` : null)
  const combatAttack = attack && attack.combatId === combat.id ? attack : null
  const pendingAttack = combatAttack && PENDING.includes(combatAttack.outcome) ? combatAttack : null
  const lastAttack = combatAttack && !pendingAttack ? combatAttack : null
  const active = byKey(activeKey)
  const me = fighters.find((f) => f.isMe) || null
  const awaitingInitiative = combat.phase === 'initiative' ? fighters.filter((f) => !f.hasInitiative && !f.dead) : []

  const attacker = pendingAttack ? byKey(sideKey(pendingAttack.attacker)) : null
  const defender = pendingAttack ? byKey(sideKey(pendingAttack.defender)) : null
  const lastAttacker = lastAttack ? byKey(sideKey(lastAttack.attacker)) : null
  const lastDefender = lastAttack ? byKey(sideKey(lastAttack.defender)) : null

  // Joueur dont l'action est attendue, pour le message « déconnecté » du MJ.
  let waitingOn = null
  if (combat.phase === 'initiative') waitingOn = awaitingInitiative.find((f) => f.offline) || null
  else if (pendingAttack?.outcome === 'pending-attack-roll') waitingOn = attacker?.offline ? attacker : null
  else if (pendingAttack?.outcome === 'pending-dodge') waitingOn = defender?.isPc && defender.offline ? defender : null
  else if (active?.offline) waitingOn = active

  const myInitiativePending = !!me && combat.phase === 'initiative' && !me.hasInitiative && !me.dead
  const myAttackRoll = !!me && pendingAttack?.outcome === 'pending-attack-roll' && attacker?.key === me.key
  const myDodge = !!me && pendingAttack?.outcome === 'pending-dodge' && defender?.key === me.key
  const myTurn = !!me && active?.key === me.key

  const npcsAll = fighters.filter((f) => !f.isPc)
  const pcsAll = fighters.filter((f) => f.isPc)

  return {
    id: combat.id,
    phase: combat.phase,
    fighting,
    ended,
    round: combat.round,
    result: combat.result,
    endTitle: ended ? COMBAT_END_TITLES[combat.result] ?? 'Combat terminé' : '',
    fighters,
    active,
    me,
    awaitingInitiative,
    receivedCount: fighters.filter((f) => f.hasInitiative || f.dead).length,
    pendingAttack,
    attacker,
    defender,
    fireModeLabel: pendingAttack ? FIRE_MODE_LABELS[pendingAttack.fireMode] ?? '' : '',
    lastAttack,
    lastAttackText: lastAttack ? `${lastAttacker?.name ?? '?'} attaque ${lastDefender?.name ?? '?'} : ${attackOutcomeLabel(lastAttack)}` : '',
    journal: [...(combat.journal ?? [])].reverse(),
    waitingOn,
    myInitiativePending,
    myAttackRoll,
    myDodge,
    myTurn,
    // Le joueur doit agir : la fenêtre se rouvre d'elle même et le bandeau passe en plein.
    needsMe: myInitiativePending || myAttackRoll || myDodge,
    targets: active ? fighters.filter((f) => f.key !== active.key) : [],
    recap: {
      rounds: combat.round,
      npcDead: npcsAll.filter((f) => f.dead).length,
      npcTotal: npcsAll.length,
      pcDead: pcsAll.filter((f) => f.dead).length,
      pcTotal: pcsAll.length,
    },
  }
}

// Phrase du bandeau quand la fenêtre est réduite.
export function combatPillText(view) {
  if (!view) return ''
  if (view.phase === 'initiative') return `Combat en cours, initiative ${view.receivedCount} sur ${view.fighters.length}`
  if (view.ended) return view.endTitle
  return `Combat en cours, round ${view.round}${view.active ? `, tour de ${view.active.name}` : ''}`
}
