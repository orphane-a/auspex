import { describe, expect, it, vi, afterEach } from 'vitest'
import {
  combatOutcome,
  firstFighterIndex,
  initiativeBonus,
  initiativeOrder,
  nextFighterIndex,
  rankLabel,
  rollD10,
  rollInitiative,
} from './gameLogic.js'

const f = (key, type, name, total, agility, dead = false) => ({ key, type, name, agility, dead, initiative: total == null ? null : { total } })

afterEach(() => vi.restoreAllMocks())

describe('initiative (ticket 107)', () => {
  it('ajoute le chiffre des dizaines de l’Agilité au d10', () => {
    expect(initiativeBonus(34)).toBe(3)
    expect(initiativeBonus(9)).toBe(0)
    expect(initiativeBonus(undefined)).toBe(0)
    expect(rollInitiative(42, 7)).toEqual({ die: 7, bonus: 4, total: 11 })
  })

  it('lance un vrai d10 de 1 à 10', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(rollD10()).toBe(1)
    Math.random.mockReturnValue(0.999)
    expect(rollD10()).toBe(10)
    expect(rollInitiative(30)).toEqual({ die: 10, bonus: 3, total: 13 })
  })
})

describe('ordre de jeu', () => {
  it('trie par initiative décroissante', () => {
    const order = initiativeOrder([f('a', 'npc', 'A', 5, 30), f('b', 'character', 'B', 12, 30), f('c', 'npc', 'C', 9, 30)])
    expect(order).toEqual(['b', 'c', 'a'])
  })

  it('départage par Agilité, puis PJ avant PNJ, puis alphabet', () => {
    const order = initiativeOrder([
      f('npc-z', 'npc', 'Zorg', 10, 30),
      f('pj-low', 'character', 'Bob', 10, 20),
      f('pj-hi', 'character', 'Ana', 10, 45),
      f('npc-a', 'npc', 'Abel', 10, 30),
      f('pj-same', 'character', 'Yan', 10, 30),
    ])
    expect(order).toEqual(['pj-hi', 'pj-same', 'npc-a', 'npc-z', 'pj-low'])
  })
})

describe('passage de tour', () => {
  const fighters = [f('a', 'character', 'A', 9, 30), f('b', 'npc', 'B', 8, 30), f('c', 'npc', 'C', 7, 30)]
  const order = ['a', 'b', 'c']

  it('passe au suivant, puis revient au premier avec un nouveau round', () => {
    expect(nextFighterIndex(order, fighters, 0)).toEqual({ index: 1, wrapped: false })
    expect(nextFighterIndex(order, fighters, 2)).toEqual({ index: 0, wrapped: true })
  })

  it('saute les morts', () => {
    const withDead = fighters.map((x) => (x.key === 'b' ? { ...x, dead: true } : x))
    expect(nextFighterIndex(order, withDead, 0)).toEqual({ index: 2, wrapped: false })
    const firstDead = fighters.map((x) => (x.key === 'a' ? { ...x, dead: true } : x))
    expect(nextFighterIndex(order, firstDead, 2)).toEqual({ index: 1, wrapped: true })
    expect(firstFighterIndex(order, firstDead)).toBe(1)
  })

  it('renvoie null si plus personne n’est vivant', () => {
    expect(nextFighterIndex(order, fighters.map((x) => ({ ...x, dead: true })), 0)).toBeNull()
  })
})

describe('fin du combat', () => {
  it('victoire quand tous les PNJ sont morts', () => {
    expect(combatOutcome([f('a', 'character', 'A', 1, 1), f('b', 'npc', 'B', 1, 1, true)])).toBe('victory')
  })
  it('défaite quand tous les PJ sont tombés', () => {
    expect(combatOutcome([f('a', 'character', 'A', 1, 1, true), f('b', 'npc', 'B', 1, 1)])).toBe('defeat')
  })
  it('continue tant que les deux camps ont un vivant', () => {
    expect(combatOutcome([f('a', 'character', 'A', 1, 1), f('b', 'npc', 'B', 1, 1, true), f('c', 'npc', 'C', 1, 1)])).toBeNull()
  })
  it('écrit le rang en toutes lettres courtes', () => {
    expect(rankLabel(1)).toBe('1re')
    expect(rankLabel(3)).toBe('3e')
  })
})
