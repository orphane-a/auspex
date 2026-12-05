import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest'

// Combat en tours (ticket 107) : routes testées en HTTP réel, même convention que
// routes.test.js (DATA_DIR temporaire, import dynamique, closeDb en afterAll).
let db
let seed
let tmpDir
let server
let baseUrl
const connected = new Set()

beforeAll(async () => {
  tmpDir = mkdtempSync(path.join(tmpdir(), 'auspex-combat-test-'))
  process.env.DATA_DIR = tmpDir
  db = await import('./db.js')
  seed = await import('./seed.js')
  const { buildSnapshot } = await import('./state.js')
  const { createRoutes } = await import('./routes.js')
  const express = (await import('express')).default
  const presence = { isConnected: (id) => connected.has(Number(id)), broadcast: () => {} }
  const app = express()
  app.use(express.json())
  app.use('/api', createRoutes({ presence, buildSnapshot, autoRollDelayMs: 0 }))
  await new Promise((resolve) => {
    server = app.listen(0, resolve)
  })
  baseUrl = `http://127.0.0.1:${server.address().port}/api`
})

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
  db.closeDb()
  rmSync(tmpDir, { recursive: true, force: true })
})

const weapon = { name: 'Lame', mode: { melee: true }, damage: 5 }
const skills = [{ name: 'Esquive', characteristic: 'Agi', score: 10 }]
let anna, bruno, cultist, guard, marine

beforeEach(async () => {
  vi.restoreAllMocks()
  connected.clear()
  db.resetTable()
  db.setAttack(null)
  db.setCombat(null)
  for (const n of db.listNpcs()) db.removeNpc(n.id)
  anna = db.addCharacter({ name: 'Anna', skills, characteristics: { Dex: 50, Agi: 45 }, weapons: [weapon], pvBase: 20, pvCurrent: 20 })
  bruno = db.addCharacter({ name: 'Bruno', skills, characteristics: { Dex: 50, Agi: 32 }, weapons: [weapon], pvBase: 20, pvCurrent: 20 })
  cultist = db.addNpc({ name: 'Cultiste', characteristics: { Dex: 40, Agi: 20 }, weapons: [weapon], pvBase: 3, pvCurrent: 3 })
  guard = db.addNpc({ name: 'Garde', characteristics: { Dex: 40, Agi: 30 }, weapons: [weapon], pvBase: 10, pvCurrent: 10 })
  marine = db.addNpc({ name: 'Marine', characteristics: { Dex: 40, Agi: 30 }, weapons: [weapon], pvBase: 10, pvCurrent: 10 })
  connected.add(anna.id)
  connected.add(bruno.id)
})

async function call(method, url, body) {
  const res = await fetch(baseUrl + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, data: await res.json().catch(() => ({})) }
}

async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return
    await new Promise((r) => setTimeout(r, 10))
  }
  throw new Error('condition jamais atteinte')
}

const combat = () => db.getTableState().combat
const active = () => {
  const c = combat()
  return c.fighters.find((f) => f.key === c.order[c.activeIndex])
}
const start = (characterIds = [anna.id, bruno.id], npcIds = [cultist.id, guard.id]) => call('POST', '/table/combat', { characterIds, npcIds })

// Pose un combat en tours avec un ordre choisi, pour tester une situation précise.
function fighting(order, { round = 1, activeIndex = 0 } = {}) {
  const all = { anna: ['character', anna], bruno: ['character', bruno], cultist: ['npc', cultist], guard: ['npc', guard] }
  const fighters = order.map((name, i) => {
    const [type, e] = all[name]
    return { key: `${type}:${e.id}`, type, id: e.id, name: e.name, agility: 30, auto: type === 'npc', initiative: { die: 1, bonus: 0, total: 10 - i }, dead: false }
  })
  db.setCombat({ id: 42, phase: 'fighting', round, fighters, order: fighters.map((f) => f.key), activeIndex, journal: [], result: null })
}
const attackBody = (attacker, attackerType, defender, defenderType) => ({
  attackerType,
  attackerId: attacker.id,
  defenderType,
  defenderId: defender.id,
  weaponName: 'Lame',
  fireMode: 'melee',
})

describe('démarrage du combat', () => {
  it('lance l’initiative des PNJ tout de suite et attend celle des joueurs (critère 1)', async () => {
    const { status, data } = await start()
    expect(status).toBe(201)
    expect(data.combat.phase).toBe('initiative')
    const npcs = data.combat.fighters.filter((f) => f.type === 'npc')
    expect(npcs.every((f) => f.initiative && f.initiative.total >= 1)).toBe(true)
    expect(data.combat.fighters.filter((f) => f.type === 'character').every((f) => f.initiative === null)).toBe(true)
  })

  it('refuse sans PNJ coché (critère 10)', async () => {
    const { status, data } = await start([anna.id], [])
    expect(status).toBe(400)
    expect(data.error).toBe('Choisissez au moins un personnage joueur et un personnage non joueur.')
    expect(combat()).toBeNull()
  })

  it('refuse un joueur non connecté et un second combat', async () => {
    connected.delete(bruno.id)
    expect((await start()).status).toBe(400)
    connected.add(bruno.id)
    expect((await start()).status).toBe(201)
    expect((await start()).data.error).toBe('Un combat est déjà en cours.')
  })

  it('un fictif lance son initiative tout seul', async () => {
    await seed.addFictionalCharacters(null)
    const vex = db.listCharacters().find((c) => c.name === 'Vex')
    await start([vex.id], [guard.id])
    await waitFor(() => combat().phase === 'fighting')
    expect(combat().fighters.every((f) => f.initiative)).toBe(true)
  })
})

describe('initiative des joueurs', () => {
  it('ne démarre qu’après le dernier jet, puis trie et ouvre le round 1 (critères 2 et 3)', async () => {
    await start()
    const first = await call('POST', '/table/combat/initiative', { characterId: anna.id })
    expect(first.status).toBe(200)
    expect(first.data.combat.fighters.find((f) => f.id === anna.id && f.type === 'character').initiative.bonus).toBe(4)
    expect(first.data.combat.phase).toBe('initiative')

    const second = await call('POST', '/table/combat/initiative', { characterId: bruno.id })
    const c = second.data.combat
    expect(c.phase).toBe('fighting')
    expect(c.round).toBe(1)
    const totals = c.order.map((k) => c.fighters.find((f) => f.key === k).initiative.total)
    expect([...totals].sort((a, b) => b - a)).toEqual(totals)
    expect(c.activeIndex).toBe(0)
  })

  it('refuse qu’un joueur lance à la place d’un autre (critère 11)', async () => {
    await start()
    const r = await call('POST', '/table/combat/initiative', { characterId: bruno.id, forCharacterId: anna.id })
    expect(r.status).toBe(403)
    expect(r.data.error).toBe('Ce jet d’initiative appartient à un autre joueur.')
    expect(combat().fighters.find((f) => f.id === anna.id && f.type === 'character').initiative).toBeNull()
  })

  it('refuse un joueur hors du combat et un second jet', async () => {
    await start([anna.id], [guard.id])
    expect((await call('POST', '/table/combat/initiative', { characterId: bruno.id })).status).toBe(403)
    await call('POST', '/table/combat/initiative', { characterId: anna.id })
    expect((await call('POST', '/table/combat/initiative', { characterId: anna.id })).status).toBe(409)
  })
})

describe('tours de jeu', () => {
  it('refuse une attaque hors tour, sans rien changer (critère 4)', async () => {
    fighting(['cultist', 'anna', 'guard'])
    const before = combat()
    const r = await call('POST', '/table/attack', attackBody(anna, 'character', guard, 'npc'))
    expect(r.status).toBe(409)
    expect(r.data.error).toBe('Ce n’est pas le tour de ce combattant.')
    expect(combat()).toEqual(before)
    expect(db.getTableState().attack).toBeNull()
  })

  it('refuse une attaque hors combat', async () => {
    const r = await call('POST', '/table/attack', attackBody(guard, 'npc', anna, 'character'))
    expect(r.status).toBe(409)
  })

  it('refuse une cible hors du combat ou soi même', async () => {
    fighting(['guard', 'anna'])
    expect((await call('POST', '/table/attack', attackBody(guard, 'npc', bruno, 'character'))).status).toBe(400)
    expect((await call('POST', '/table/attack', attackBody(guard, 'npc', guard, 'npc'))).status).toBe(400)
  })

  it('passe au suivant après une attaque ratée (critère 5)', async () => {
    fighting(['anna', 'guard', 'bruno'])
    vi.spyOn(Math, 'random').mockReturnValue(0.99) // d100 = 100 : raté
    await call('POST', '/table/attack', attackBody(anna, 'character', guard, 'npc'))
    await call('POST', '/table/attack/roll', { characterId: anna.id })
    expect(db.getTableState().attack.outcome).toBe('miss')
    expect(active().name).toBe('Garde')
    expect(combat().journal.at(-1).text).toContain('Anna attaque Garde')
  })

  it('passe au suivant après une esquive, et ouvre un nouveau round après le dernier', async () => {
    fighting(['anna', 'guard'], { activeIndex: 1 })
    vi.spyOn(Math, 'random').mockReturnValue(0) // touche, puis esquive réussie
    await call('POST', '/table/attack', attackBody(guard, 'npc', anna, 'character'))
    expect(db.getTableState().attack.outcome).toBe('pending-dodge')
    expect(active().name).toBe('Garde')
    await call('POST', '/table/attack/dodge', { characterId: anna.id })
    expect(db.getTableState().attack.outcome).toBe('dodged')
    expect(active().name).toBe('Anna')
    expect(combat().round).toBe(2)
  })

  it('un PNJ à 3 PV qui subit 5 dégâts meurt, n’est plus ciblable et son tour est sauté (critères 6 et 12)', async () => {
    fighting(['anna', 'cultist', 'guard'])
    // d100 = 1 pour toucher, puis 100 pour rater l'esquive
    const rolls = [0, 0.99]
    vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.99)
    await call('POST', '/table/attack', attackBody(anna, 'character', cultist, 'npc'))
    await call('POST', '/table/attack/roll', { characterId: anna.id })
    await call('POST', '/table/attack/dodge', {})
    expect(db.getNpc(cultist.id).pv.current).toBe(0)
    const dead = combat().fighters.find((f) => f.name === 'Cultiste')
    expect(dead.dead).toBe(true)
    expect(active().name).toBe('Garde')

    // Tour du Garde, puis d'Anna : la cible morte est refusée et le tour ne change pas.
    await call('POST', '/table/combat/skip')
    expect(active().name).toBe('Anna')
    const r = await call('POST', '/table/attack', attackBody(anna, 'character', cultist, 'npc'))
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('Cultiste est mort : choisissez une autre cible.')
    expect(active().name).toBe('Anna')
    // Anna passe : le tour du mort est sauté.
    await call('POST', '/table/combat/skip')
    expect(active().name).toBe('Garde')
  })

  it('refuse de passer le tour pendant une séquence d’attaque', async () => {
    fighting(['anna', 'guard'])
    await call('POST', '/table/attack', attackBody(anna, 'character', guard, 'npc'))
    expect((await call('POST', '/table/combat/skip')).status).toBe(409)
  })

  it('passe le tour d’un joueur déconnecté dont on attend le jet, sans dégâts (exigence 16)', async () => {
    fighting(['anna', 'guard'])
    await call('POST', '/table/attack', attackBody(anna, 'character', guard, 'npc'))
    connected.delete(anna.id)
    const r = await call('POST', '/table/combat/skip')
    expect(r.status).toBe(200)
    expect(r.data.attack).toBeNull()
    expect(active().name).toBe('Garde')
    expect(db.getNpc(guard.id).pv.current).toBe(10)
  })
})

describe('fin du combat', () => {
  it('se termine en victoire à la mort du dernier PNJ (critère 7)', async () => {
    fighting(['anna', 'cultist'])
    const rolls = [0, 0.99]
    vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.99)
    await call('POST', '/table/attack', attackBody(anna, 'character', cultist, 'npc'))
    await call('POST', '/table/attack/roll', { characterId: anna.id })
    const { data } = await call('POST', '/table/attack/dodge', {})
    expect(data.combat.phase).toBe('ended')
    expect(data.combat.result).toBe('victory')
    expect(data.combat.journal.at(-1).text).toBe('Victoire, tous les ennemis sont morts.')
    // Un nouveau combat redevient possible, mais pas avec un PNJ mort.
    expect((await start([anna.id], [cultist.id])).status).toBe(400)
    expect((await start([anna.id], [guard.id, marine.id])).status).toBe(201)
  })

  it('se termine en défaite quand le dernier PJ tombe, même par un réglage de PV', async () => {
    fighting(['anna', 'guard'])
    await call('PATCH', `/characters/${anna.id}/pv`, { current: 0 })
    expect(combat().result).toBe('defeat')
  })

  it('l’abandon annule l’esquive en attente et garde les PV perdus (critère 8)', async () => {
    db.updateNpcPvCurrent(guard.id, 6)
    fighting(['anna', 'guard'])
    vi.spyOn(Math, 'random').mockReturnValue(0) // touche : esquive du Garde en attente
    await call('POST', '/table/attack', attackBody(anna, 'character', guard, 'npc'))
    await call('POST', '/table/attack/roll', { characterId: anna.id })
    expect(db.getTableState().attack.outcome).toBe('pending-dodge')
    const { status, data } = await call('POST', '/table/combat/abandon')
    expect(status).toBe(200)
    expect(data.combat.result).toBe('abandoned')
    expect(data.attack).toBeNull()
    expect(db.getNpc(guard.id).pv.current).toBe(6)
    expect((await call('POST', '/table/attack/dodge', {})).status).toBe(409)
  })
})

describe('suivi et persistance', () => {
  it('le snapshot de tous les clients porte les PV à jour du combat (critère 9)', async () => {
    fighting(['anna', 'guard'])
    await call('PATCH', `/npcs/${guard.id}/pv`, { current: 4 })
    const { data } = await call('GET', '/table')
    expect(data.combat.fighters.map((f) => f.name)).toEqual(['Anna', 'Garde'])
    expect(data.npcs.find((n) => n.id === guard.id).pv.current).toBe(4)
  })

  it('le combat est relu de la base au même round et au même actif (critère 13)', async () => {
    fighting(['anna', 'guard', 'bruno'], { round: 2, activeIndex: 1 })
    db.updateNpcPvCurrent(guard.id, 7)
    const { data } = await call('GET', '/table')
    expect(data.combat.round).toBe(2)
    expect(data.combat.order[data.combat.activeIndex]).toBe(`npc:${guard.id}`)
    expect(data.npcs.find((n) => n.id === guard.id).pv.current).toBe(7)
  })

  it('un mort reste mort même si le MJ remonte ses PV', async () => {
    fighting(['anna', 'cultist', 'guard'])
    await call('PATCH', `/npcs/${cultist.id}/pv`, { current: 0 })
    await call('PATCH', `/npcs/${cultist.id}/pv`, { current: 3 })
    expect(combat().fighters.find((f) => f.name === 'Cultiste').dead).toBe(true)
  })
})
