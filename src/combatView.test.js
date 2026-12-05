import { describe, expect, it } from 'vitest'
import { combatPillText, describeCombat } from './combatView.js'

const characters = [
  { id: 1, name: 'Djoko', connected: true, fictional: false, pv: { current: 20, max: 20 }, characteristics: { Dex: 40, Agi: 48 }, weapons: [] },
  { id: 2, name: 'Vex', connected: true, fictional: true, pv: { current: 10, max: 20 }, characteristics: { Dex: 40, Agi: 41 }, weapons: [] },
]
const npcs = [{ id: 9, name: 'Cultiste', pv: { current: 0, max: 12 }, characteristics: { Dex: 30, Agi: 30 }, weapons: [] }]
const f = (key, type, id, name, total, extra = {}) => ({ key, type, id, name, agility: 30, auto: type === 'npc', initiative: total == null ? null : { die: 5, bonus: 3, total }, dead: false, ...extra })

describe('describeCombat (ticket 107)', () => {
  it('trie l’ordre provisoire au fil des jets, les attendus à la fin', () => {
    const combat = { id: 1, phase: 'initiative', round: 0, order: [], activeIndex: null, journal: [], fighters: [f('character:1', 'character', 1, 'Djoko', null), f('npc:9', 'npc', 9, 'Cultiste', 11)] }
    const view = describeCombat({ combat, characters, npcs, myCharacterId: 1 })
    expect(view.fighters.map((x) => x.name)).toEqual(['Cultiste', 'Djoko'])
    expect(view.receivedCount).toBe(1)
    expect(view.myInitiativePending).toBe(true)
    expect(view.needsMe).toBe(true)
    expect(combatPillText(view)).toBe('Combat en cours, initiative 1 sur 2')
  })

  it('suit l’actif, le mort et l’attaque en attente pour le joueur visé', () => {
    const combat = {
      id: 3,
      phase: 'fighting',
      round: 2,
      order: ['npc:9', 'character:1', 'character:2'],
      activeIndex: 2,
      journal: [{ id: 1, round: 1, text: 'Round 1.' }],
      fighters: [f('character:1', 'character', 1, 'Djoko', 8), f('character:2', 'character', 2, 'Vex', 7), f('npc:9', 'npc', 9, 'Cultiste', 11, { dead: true })],
    }
    const attack = { id: 5, combatId: 3, attacker: { type: 'character', id: 2 }, defender: { type: 'character', id: 1 }, outcome: 'pending-dodge', fireMode: 'single' }
    const view = describeCombat({ combat, attack, characters, npcs, myCharacterId: 1 })
    expect(view.active.name).toBe('Vex')
    expect(view.fighters[0]).toMatchObject({ name: 'Cultiste', dead: true, pvStatusKey: 'horsCombat' })
    expect(view.myDodge).toBe(true)
    expect(view.defender.name).toBe('Djoko')
    expect(combatPillText(view)).toBe('Combat en cours, round 2, tour de Vex')
  })

  it('ignore une attaque d’un autre combat et décrit la dernière attaque résolue', () => {
    const combat = { id: 3, phase: 'ended', result: 'victory', round: 3, order: ['character:1', 'npc:9'], activeIndex: null, journal: [], fighters: [f('character:1', 'character', 1, 'Djoko', 8), f('npc:9', 'npc', 9, 'Cultiste', 7, { dead: true })] }
    const other = describeCombat({ combat, attack: { id: 1, combatId: 99, outcome: 'pending-dodge', attacker: {}, defender: {} }, characters, npcs })
    expect(other.pendingAttack).toBeNull()
    const hit = { id: 2, combatId: 3, attacker: { type: 'character', id: 1 }, defender: { type: 'npc', id: 9 }, outcome: 'miss', degrees: 2 }
    const view = describeCombat({ combat, attack: hit, characters, npcs })
    expect(view.endTitle).toBe('Victoire, tous les ennemis sont morts')
    expect(view.lastAttackText).toBe('Djoko attaque Cultiste : Attaque ratée (2 degrés d’échec)')
    expect(view.recap).toEqual({ rounds: 3, npcDead: 1, npcTotal: 1, pcDead: 0, pcTotal: 1 })
  })

  it('signale au MJ un joueur déconnecté dont c’est le tour', () => {
    const offline = [{ ...characters[0], connected: false }, characters[1]]
    const combat = { id: 4, phase: 'fighting', round: 1, order: ['character:1', 'npc:9'], activeIndex: 0, journal: [], fighters: [f('character:1', 'character', 1, 'Djoko', 8), f('npc:9', 'npc', 9, 'Cultiste', 7)] }
    expect(describeCombat({ combat, characters: offline, npcs }).waitingOn.name).toBe('Djoko')
    expect(describeCombat({ combat, characters, npcs }).waitingOn).toBeNull()
  })
})
