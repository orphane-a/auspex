import { describe, it, expect } from 'vitest'
import { dragonScenario as scenario } from './dragon.js'
import { nextMove, advance, syncProgress, INITIAL_PROGRESS } from './guide.js'

const ALDRIC = 1
const YSOLDE = 2
const BRANNOC = 3
const DRAGON = 10

function table(overrides = {}) {
  return {
    characters: [
      { id: ALDRIC, name: 'Aldric', pv: { current: 40, max: 40 } },
      { id: YSOLDE, name: 'Ysolde', pv: { current: 32, max: 32 } },
      { id: BRANNOC, name: 'Brannoc', pv: { current: 26, max: 26 } },
    ],
    npcs: [{ id: DRAGON, name: 'Le dragon rouge', pv: { current: 30, max: 30 } }],
    request: null,
    rolls: {},
    combat: null,
    myCharacterId: null,
    ...overrides,
  }
}

const playTest = { ...INITIAL_PROGRESS, phase: 'play' }
const perception = { id: 7, skill: 'Perception', malus: null, concernedCharacterIds: [ALDRIC, YSOLDE, BRANNOC] }
const combat = { ...INITIAL_PROGRESS, step: 4, phase: 'play', baseCombatId: null }

describe('guide : étape de test', () => {
  it('commence par le texte à lire', () => {
    expect(nextMove({ scenario, progress: INITIAL_PROGRESS, mode: 'mj', solo: true, table: table() })).toMatchObject({ story: true })
  })

  it('côté MJ, montre le bouton pour ordonner le test', () => {
    const move = nextMove({ scenario, progress: playTest, mode: 'mj', solo: true, table: table() })
    expect(move.target).toEqual({ kind: 'launchTest', skill: 'Perception', malus: null })
    expect(move.auto).toBeUndefined()
  })

  it("côté joueur seul, le guide ordonne lui même le test à toute l'équipe", () => {
    const move = nextMove({ scenario, progress: playTest, mode: 'joueur', solo: true, table: table({ myCharacterId: ALDRIC }) })
    expect(move.auto).toMatchObject({ kind: 'createRequest', skill: 'Perception', ids: [ALDRIC, YSOLDE, BRANNOC] })
  })

  it("côté joueur à deux, attend l'ordre du MJ sans rien jouer", () => {
    const move = nextMove({ scenario, progress: playTest, mode: 'joueur', solo: false, table: table({ myCharacterId: ALDRIC }) })
    expect(move.auto).toBeUndefined()
    expect(move.target).toBeUndefined()
  })

  it('côté MJ seul, lance les dés des compagnons et du héros ; à deux, seulement des compagnons', () => {
    const t = table({ request: perception })
    expect(nextMove({ scenario, progress: playTest, mode: 'mj', solo: true, table: t }).auto.ids).toEqual([YSOLDE, BRANNOC, ALDRIC])
    expect(nextMove({ scenario, progress: playTest, mode: 'mj', solo: false, table: t }).auto.ids).toEqual([YSOLDE, BRANNOC])
  })

  it('côté joueur, montre le bouton LANCER tant que le héros n’a pas lancé', () => {
    const move = nextMove({ scenario, progress: playTest, mode: 'joueur', solo: true, table: table({ request: perception, myCharacterId: ALDRIC }) })
    expect(move.target).toEqual({ kind: 'playerRoll' })
  })

  it("donne la suite de l'histoire quand tout le monde a lancé", () => {
    const rolls = { [ALDRIC]: { status: 'fail' }, [YSOLDE]: { status: 'success' }, [BRANNOC]: { status: 'fail' } }
    const move = nextMove({ scenario, progress: playTest, mode: 'mj', solo: true, table: table({ request: perception, rolls }) })
    expect(move.result).toEqual({ ok: true, text: scenario.steps[0].success })
    expect(move.canContinue).toBe(true)
  })

  it("passe à l'étape suivante, de retour au texte à lire", () => {
    expect(advance({ scenario, progress: INITIAL_PROGRESS, table: table() })).toMatchObject({ phase: 'play' })
    expect(advance({ scenario, progress: playTest, table: table() })).toEqual({ ...INITIAL_PROGRESS, step: 1 })
  })
})

// Vue du combat telle que describeCombat la donne (src/combatView.js), réduite à
// ce que lit le guide.
const fighter = (type, id, name, extra = {}) => ({ key: `${type}:${id}`, type, id, name, isPc: type === 'character', dead: false, weapons: [{ name: 'Arme', mode: { melee: true } }], ...extra })
const F = {
  aldric: fighter('character', ALDRIC, 'Aldric'),
  ysolde: fighter('character', YSOLDE, 'Ysolde'),
  brannoc: fighter('character', BRANNOC, 'Brannoc'),
  dragon: fighter('npc', DRAGON, 'Le dragon rouge', { weapons: [{ name: 'Griffes', mode: { melee: true } }] }),
}
function view(overrides = {}) {
  return {
    id: 50,
    phase: 'fighting',
    ended: false,
    result: null,
    round: 1,
    fighters: [F.aldric, F.ysolde, F.brannoc, F.dragon],
    awaitingInitiative: [],
    active: F.aldric,
    pendingAttack: null,
    attacker: null,
    defender: null,
    endTitle: '',
    ...overrides,
  }
}
const move = (mode, solo, c, extra = {}) => nextMove({ scenario, progress: combat, mode, solo, table: table({ combat: c, myCharacterId: mode === 'joueur' ? ALDRIC : null, ...extra }) })

describe('guide : combat libre (ticket 107)', () => {
  it('côté MJ, montre « Lancer un combat » avec toute l’équipe et le dragon', () => {
    const m = move('mj', true, null)
    expect(m.target).toEqual({ kind: 'launchCombat', names: ['Aldric', 'Ysolde', 'Brannoc', 'Le dragon rouge'] })
  })

  it('côté joueur seul, le guide lance le combat ; à deux, il attend le MJ', () => {
    expect(move('joueur', true, null).auto).toMatchObject({ kind: 'startCombat', characterIds: [ALDRIC, YSOLDE, BRANNOC], npcIds: [DRAGON] })
    expect(move('joueur', false, null).auto).toBeUndefined()
  })

  it('lance l’initiative des compagnons, et laisse celle du héros au joueur', () => {
    const c = view({ phase: 'initiative', active: null, awaitingInitiative: [F.aldric, F.ysolde, F.brannoc] })
    expect(move('mj', false, c).auto).toMatchObject({ kind: 'initiative', ids: [YSOLDE, BRANNOC] })
    expect(move('mj', true, c).auto.ids).toEqual([ALDRIC, YSOLDE, BRANNOC])
    expect(move('joueur', true, c).auto.ids).toEqual([YSOLDE, BRANNOC])
    const heroOnly = view({ phase: 'initiative', active: null, awaitingInitiative: [F.aldric] })
    expect(move('joueur', true, heroOnly).target).toEqual({ kind: 'combatInitiative' })
  })

  it('côté MJ, laisse choisir librement la cible et l’arme de chaque tour', () => {
    expect(move('mj', true, view({ active: F.dragon })).target).toEqual({ kind: 'combatTurn' })
    expect(move('mj', true, view({ active: F.ysolde })).target).toEqual({ kind: 'combatTurn' })
  })

  it('côté joueur seul, le dragon attaque un héros et les héros attaquent le dragon', () => {
    const dragonTurn = move('joueur', true, view({ active: F.dragon }))
    expect(dragonTurn.auto.payload).toMatchObject({ attackerType: 'npc', defenderType: 'character', weaponName: 'Griffes', fireMode: 'melee' })
    expect(dragonTurn.scene).toBe(scenario.steps[4].combat.dragonAttack)
    expect(move('joueur', true, view({ active: F.brannoc })).auto.payload).toMatchObject({ attackerId: BRANNOC, defenderType: 'npc', defenderId: DRAGON })
  })

  it('simule les jets : attaque d’un compagnon, esquive du dragon ; le héros clique les siens côté joueur', () => {
    const atk = (attacker, outcome, defender = F.dragon) => view({ pendingAttack: { id: 9, outcome, attacker: { type: attacker.type, id: attacker.id } }, attacker, defender })
    expect(move('mj', false, atk(F.ysolde, 'pending-attack-roll')).auto).toMatchObject({ kind: 'attackRoll', characterId: YSOLDE })
    expect(move('mj', false, atk(F.aldric, 'pending-dodge')).auto).toMatchObject({ kind: 'npcDodge' })
    expect(move('joueur', true, atk(F.aldric, 'pending-attack-roll')).target).toEqual({ kind: 'combatAttackRoll' })
    expect(move('mj', true, atk(F.aldric, 'pending-attack-roll')).auto).toMatchObject({ kind: 'attackRoll', characterId: ALDRIC })
    expect(move('joueur', true, atk(F.dragon, 'pending-dodge', F.aldric)).target).toEqual({ kind: 'combatDodge' })
    expect(move('joueur', true, atk(F.dragon, 'pending-dodge', F.brannoc)).auto).toMatchObject({ kind: 'dodge', characterId: BRANNOC })
  })

  it('finit sur la victoire, la retraite ou la fuite selon l’issue du combat', () => {
    const ended = (result) => table({ combat: view({ phase: 'ended', ended: true, result, endTitle: 'fin' }) })
    expect(nextMove({ scenario, progress: combat, mode: 'mj', solo: true, table: ended('victory') })).toMatchObject({ result: { ok: true }, canContinue: true })
    expect(advance({ scenario, progress: combat, table: ended('victory') }).ending).toBe('victory')
    expect(advance({ scenario, progress: combat, table: ended('defeat') }).ending).toBe('retreat')
    expect(advance({ scenario, progress: combat, table: ended('abandoned') }).ending).toBe('escape')
  })

  it('ignore un combat déjà fini avant l’étape', () => {
    const old = table({ combat: view({ id: 3, phase: 'ended', ended: true, result: 'victory' }) })
    const entered = advance({ scenario, progress: { ...combat, phase: 'story' }, table: old })
    expect(entered.baseCombatId).toBe(3)
    expect(nextMove({ scenario, progress: entered, mode: 'mj', solo: true, table: old }).target.kind).toBe('launchCombat')
  })

  it("propose de rejoindre la table côté joueur, avec le héros", () => {
    const move = nextMove({ scenario, progress: combat, mode: 'joueur', solo: true, table: table() })
    expect(move.join.id).toBe(ALDRIC)
  })
})

describe('guide : la vue joueur rattrape le MJ (retour du 22/11)', () => {
  const discretion = { id: 8, skill: 'Discrétion', malus: '+10', concernedCharacterIds: [ALDRIC, YSOLDE, BRANNOC] }

  it("rejoint le test d'une étape plus loin, déjà ordonné par le MJ", () => {
    const synced = syncProgress({ scenario, progress: playTest, table: table({ request: discretion }) })
    expect(synced).toMatchObject({ step: 1, phase: 'play' })
  })

  it('ne bouge pas quand la table montre le test de son étape, ou rien', () => {
    expect(syncProgress({ scenario, progress: playTest, table: table({ request: perception }) })).toBe(playTest)
    expect(syncProgress({ scenario, progress: playTest, table: table() })).toBe(playTest)
  })

  it('ne revient jamais en arrière', () => {
    const later = { ...INITIAL_PROGRESS, step: 2, phase: 'play' }
    expect(syncProgress({ scenario, progress: later, table: table({ request: perception }) })).toBe(later)
  })

  it('rejoint le combat lancé par le MJ, mais pas un combat déjà fini', () => {
    expect(syncProgress({ scenario, progress: playTest, table: table({ combat: view() }) })).toMatchObject({ step: 4, phase: 'play' })
    expect(syncProgress({ scenario, progress: { ...combat, phase: 'story' }, table: table({ combat: view() }) })).toMatchObject({ step: 4, phase: 'play' })
    expect(syncProgress({ scenario, progress: playTest, table: table({ combat: view({ ended: true }) }) })).toBe(playTest)
  })
})
