// Déroulé du scénario guidé (ticket 97, retour du 22/11) : logique pure, sans
// interface ni accès réseau. À partir de la progression gardée dans le navigateur et
// du snapshot de la table, `nextMove` dit au guide :
//   - `say`     : la consigne à afficher dans la popin ;
//   - `target`  : le bouton d'Auspex à montrer du doigt (repère visuel) ;
//   - `auto`    : l'action que le guide joue lui même pour l'autre côté de la table
//                 quand on joue seul (jets des compagnons, ordres du MJ, etc.) ;
//   - `result`  : le texte de suite une fois l'action résolue, avec `canContinue`.
// Le guide ne passe que par les routes REST existantes, comme une vraie table.
import { stepOutcome } from './index.js'
import { malusDisplay } from '../explain.js'

export const INITIAL_PROGRESS = { step: 0, phase: 'story', baseCombatId: null, ending: null }

// Les identifiants changent à chaque remise à zéro : on retrouve tout par le nom.
export function castOf(scenario, table) {
  const members = scenario.characters.map((sc) => ({ ...sc, entity: table.characters.find((c) => c.name === sc.name) || null }))
  const hero = members.find((m) => m.played) || null
  const companions = members.filter((m) => !m.played && m.entity)
  const dragon = table.npcs.find((n) => n.name === scenario.npc.name) || null
  return { members, hero, companions, dragon }
}

function malusLabel(malus) {
  return malus ? `malus ${malusDisplay(malus)}` : 'sans malus'
}

function testMove({ step, mode, solo, table, cast }) {
  const { skill, malus } = step.test
  const present = cast.members.filter((m) => m.entity)
  const request = table.request && table.request.skill === skill ? table.request : null

  if (!request) {
    if (mode === 'mj') {
      return {
        say: `Ordonnez un test de ${skill} (${malusLabel(malus)}) à toute l'équipe.`,
        target: { kind: 'launchTest', skill, malus },
      }
    }
    if (solo) {
      return {
        say: `Le MJ demande un test de ${skill} à toute l'équipe…`,
        auto: { kind: 'createRequest', key: `request:${step.title}`, skill, malus, ids: present.map((m) => m.entity.id) },
      }
    }
    return { say: `Attendez que le MJ ordonne le test de ${skill}.` }
  }

  const concerned = present.filter((m) => request.concernedCharacterIds.includes(m.entity.id))
  const rolls = concerned.map((m) => ({ member: m, roll: table.rolls[m.entity.id] || null }))
  const pending = rolls.filter((r) => !r.roll).map((r) => r.member)

  if (pending.length === 0 && rolls.length > 0) {
    const outcome = stepOutcome(rolls.map((r) => r.roll))
    return {
      rolls,
      result: { ok: outcome === 'success', text: outcome === 'success' ? step.success : step.failure },
      canContinue: true,
    }
  }

  const heroPending = pending.find((m) => m.played)
  const companionsPending = pending.filter((m) => !m.played)
  const companionIds = companionsPending.map((m) => m.entity.id)

  if (mode === 'mj') {
    // Les compagnons sont joués par le MJ : le guide lance leurs dés. Le héros aussi
    // quand on joue seul ; sinon on attend la vue joueur.
    const ids = [...companionIds, ...(solo && heroPending ? [heroPending.entity.id] : [])]
    return {
      rolls,
      say: heroPending && !solo ? `Les compagnons lancent les dés. En attente du jet de ${heroPending.name} sur la vue joueur.` : 'Les dés roulent…',
      auto: ids.length ? { kind: 'roll', key: `roll:${request.id}:${ids.join(',')}`, ids } : null,
    }
  }

  if (heroPending && heroPending.entity.id === table.myCharacterId) {
    return { rolls, say: `Cliquez sur « Lancer le dé » pour le test de ${skill}.`, target: { kind: 'playerRoll' } }
  }
  return {
    rolls,
    say: solo ? 'Vos compagnons lancent les dés…' : 'En attente des jets des compagnons, lancés par le MJ.',
    auto: solo && companionIds.length ? { kind: 'roll', key: `roll:${request.id}:${companionIds.join(',')}`, ids: companionIds } : null,
  }
}

// Combat libre (ticket 107) : le guide s'appuie sur le vrai tunnel de combat
// d'Auspex (`table.combat`, lu avec describeCombat). Le MJ choisit librement les
// cibles et les armes ; les dés de tous ceux que l'utilisateur ne joue pas sont
// lancés par le guide, jusqu'à la mort du dragon ou de toute l'équipe.
const ENDINGS = { victory: 'victory', defeat: 'retreat', abandoned: 'escape' }

// Le combat de la démo : celui en cours, ou fini depuis le début de l'étape.
function demoCombat(progress, table) {
  const c = table.combat
  return c && c.id !== progress.baseCombatId ? c : null
}

function combatMove({ step, progress, mode, solo, table, cast }) {
  const heroId = cast.hero?.entity?.id ?? null
  const isHero = (f) => !!f && f.isPc && f.id === heroId
  // Dés lancés par ce guide : tout sauf le héros côté joueur ; à deux, la vue MJ
  // laisse le héros à la vue joueur et la vue joueur laisse le reste au MJ.
  const guideRolls = (f) => (mode === 'mj' ? !isHero(f) || solo : solo && !isHero(f))
  const mjRolls = mode === 'mj' || solo
  const c = demoCombat(progress, table)

  if (!c) {
    const names = [...cast.members.filter((m) => m.entity).map((m) => m.name), cast.dragon?.name].filter(Boolean)
    if (mode === 'mj') {
      return {
        say: `Lancez le combat : « Lancer un combat », cochez ${names.join(', ')}, puis passez à l'initiative.`,
        target: { kind: 'launchCombat', names },
      }
    }
    if (solo && cast.dragon) {
      return {
        say: 'Le MJ lance le combat…',
        auto: {
          kind: 'startCombat',
          key: `combat:${progress.baseCombatId}`,
          characterIds: cast.members.filter((m) => m.entity).map((m) => m.entity.id),
          npcIds: [cast.dragon.id],
        },
      }
    }
    return { say: 'Attendez que le MJ lance le combat.' }
  }

  if (c.ended) {
    const ok = c.result === 'victory'
    return { result: { ok, text: c.endTitle }, canContinue: true, round: c.round }
  }

  if (c.phase === 'initiative') {
    const pending = c.awaitingInitiative.filter((f) => f.isPc)
    const mine = pending.filter(guideRolls)
    if (mine.length) {
      return { say: 'Les compagnons lancent leur initiative…', auto: { kind: 'initiative', key: `ini:${c.id}:${mine.map((f) => f.id).join(',')}`, ids: mine.map((f) => f.id) } }
    }
    const hero = pending.find(isHero)
    if (hero && mode === 'joueur') return { say: 'Cliquez sur « Lancer mon initiative » : elle fixe votre place dans l’ordre de jeu.', target: { kind: 'combatInitiative' } }
    return { say: hero ? `En attente de l'initiative de ${hero.name} sur la vue joueur.` : "Tout le monde a lancé : le combat commence." }
  }

  const a = c.pendingAttack
  const base = { round: c.round }
  if (a) {
    const scene = a.attacker.type === 'npc' ? step.combat.dragonAttack : step.combat.heroAttack
    const at = { ...base, scene }
    if (a.outcome === 'pending-attack-roll') {
      const f = c.attacker
      if (isHero(f) && mode === 'joueur') return { ...at, say: "Cliquez sur « Lancer le jet d'attaque ».", target: { kind: 'combatAttackRoll' } }
      if (guideRolls(f)) return { ...at, say: `${f.name} lance son jet d'attaque…`, auto: { kind: 'attackRoll', key: `atk:${a.id}`, characterId: f.id } }
      return { ...at, say: `En attente du jet d'attaque de ${f?.name} sur la vue joueur.` }
    }
    const d = c.defender
    if (!d?.isPc) {
      if (mjRolls) return { ...at, say: `Touché ! ${d?.name} tente d'esquiver…`, auto: { kind: 'npcDodge', key: `npcDodge:${a.id}` } }
      return { ...at, say: `Touché ! Le MJ lance l'esquive de ${d?.name}.` }
    }
    if (isHero(d) && mode === 'joueur') return { ...at, say: 'Vous êtes touché ! Cliquez sur « Lancer mon esquive ».', target: { kind: 'combatDodge' } }
    if (guideRolls(d)) return { ...at, say: `${d.name} tente d'esquiver…`, auto: { kind: 'dodge', key: `dodge:${a.id}`, characterId: d.id } }
    return { ...at, say: `En attente de l'esquive de ${d.name} sur la vue joueur.` }
  }

  const active = c.active
  if (!active) return { ...base, say: 'Le combat continue…' }
  const scene = active.isPc ? step.combat.heroAttack : step.combat.dragonAttack
  const at = { ...base, scene }
  if (mode === 'mj') {
    return {
      ...at,
      say: `Tour de ${active.name} : choisissez une cible et une arme, puis lancez l'attaque. Les dés sont lancés pour vous.`,
      target: { kind: 'combatTurn' },
    }
  }
  if (solo) {
    const alive = c.fighters.filter((f) => !f.dead && f.key !== active.key && f.isPc !== active.isPc)
    // Le dragon vise chacun à son tour ; les héros visent toujours le dragon.
    const target = alive[(c.round - 1) % Math.max(1, alive.length)]
    const weapon = active.weapons[0]
    if (!target || !weapon) return { ...at, say: 'Le combat continue…' }
    return {
      ...at,
      say: `${active.name} attaque ${target.name}…`,
      auto: {
        kind: 'launchAttack',
        key: `launch:${c.id}:${c.round}:${active.key}`,
        payload: { attackerType: active.type, attackerId: active.id, defenderType: target.type, defenderId: target.id, weaponName: weapon.name, fireMode: weaponFireMode(weapon) },
      },
    }
  }
  if (isHero(active)) return { ...at, say: 'À vous de jouer : le MJ choisit votre cible et votre arme.' }
  return { ...at, say: `Tour de ${active.name} : le MJ choisit son attaque.` }
}

function weaponFireMode(weapon) {
  if (weapon.mode.melee) return 'melee'
  if (weapon.mode.single) return 'single'
  if (weapon.mode.semiCapacity != null) return 'semi'
  return 'auto'
}

export function nextMove({ scenario, progress, mode, solo, table }) {
  const cast = castOf(scenario, table)
  if (cast.members.every((m) => !m.entity)) return { empty: true }
  if (mode === 'joueur' && !table.myCharacterId) {
    return { say: `Rejoignez la table en jouant ${cast.hero?.name}.`, join: cast.hero?.entity || null }
  }
  if (progress.ending) return { ending: scenario.endings[progress.ending] }
  const step = scenario.steps[progress.step]
  if (progress.phase === 'story') return { story: true, canContinue: true }
  if (step.test) return testMove({ step, mode, solo, table, cast })
  return combatMove({ step, progress, mode, solo, table, cast })
}

// Rattrapage (retour du 22/11) : à deux, chaque vue avance à son rythme et le MJ
// peut passer à la suite avant le joueur. Le joueur rejoint alors ce que la table
// montre déjà : le test d'une étape plus loin, ou le combat lancé par le MJ.
// Jamais de retour en arrière ; rend la même progression si rien ne change.
export function syncProgress({ scenario, progress, table }) {
  if (progress.ending) return progress

  const request = table.request
  if (request) {
    const later = scenario.steps.findIndex((s, i) => i > progress.step && s.test?.skill === request.skill)
    if (later !== -1) return { ...INITIAL_PROGRESS, step: later, phase: 'play' }
  }

  const c = table.combat
  if (!c || c.ended) return progress
  const combatIndex = scenario.steps.findIndex((s) => s.combat)
  if (combatIndex === -1) return progress
  if (progress.step < combatIndex) return { ...INITIAL_PROGRESS, step: combatIndex, phase: 'play' }
  if (progress.step === combatIndex && progress.phase === 'story') return { ...progress, phase: 'play', baseCombatId: null }
  return progress
}

// Progression après « Suite ». Au combat, la fin dépend de son issue : victoire,
// défaite de toute l'équipe, ou abandon par le MJ (le dragon s'envole).
export function advance({ scenario, progress, table }) {
  const step = scenario.steps[progress.step]
  if (progress.phase === 'story') {
    // Un combat déjà fini sur la table n'est pas celui de cette étape.
    const baseCombatId = step.combat && table.combat?.ended ? table.combat.id : null
    return { ...progress, phase: 'play', baseCombatId }
  }
  if (step.test) {
    if (progress.step + 1 >= scenario.steps.length) return { ...progress, ending: 'escape' }
    return { ...INITIAL_PROGRESS, step: progress.step + 1 }
  }
  const c = demoCombat(progress, table)
  return { ...progress, ending: ENDINGS[c?.result] ?? 'escape' }
}
