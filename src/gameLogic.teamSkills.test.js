import { describe, it, expect } from 'vitest'
import { hasSkill, teamSkills, firstTeamSkill, splitBySkill } from './gameLogic.js'

const sk = (name, characteristic, score = 30) => ({ name, characteristic, score })
const djoko = { id: 1, name: 'Djoko', connected: true, skills: [sk('Fouille', 'Per'), sk('Perception', 'Per'), sk('Esquive', 'Agi')] }
const kael = { id: 2, name: 'Kael', connected: true, skills: [sk('Perception', 'Per'), sk('Esquive', 'Agi', 0)] }
const tessa = { id: 3, name: 'Tessa', connected: true, fictional: true, skills: [sk('Charme', 'Soc')] }
const korvin = { id: 4, name: 'Korvin', connected: false, skills: [sk('Pilotage', 'Agi'), sk('Fouille', 'Per')] }
const table = [djoko, kael, tessa, korvin]

describe('teamSkills (ticket 111)', () => {
  it("est l'union des compétences des personnages connectés, fictifs compris", () => {
    expect(teamSkills(table).map((s) => s.name)).toEqual(['Charme', 'Esquive', 'Fouille', 'Perception'])
  })
  it("un déconnecté, seul à posséder une compétence, ne l'ajoute pas", () => {
    expect(teamSkills(table).some((s) => s.name === 'Pilotage')).toBe(false)
  })
  it('compte les personnages en jeu qui possèdent chaque compétence', () => {
    const owners = Object.fromEntries(teamSkills(table).map((s) => [s.name, s.owners]))
    expect(owners).toEqual({ Charme: 1, Esquive: 2, Fouille: 1, Perception: 2 })
  })
  it('liste vide si personne en jeu', () => {
    expect(teamSkills([korvin])).toEqual([])
    expect(teamSkills(undefined)).toEqual([])
    expect(firstTeamSkill([])).toBe('')
  })
  it('présélectionne la première puce affichée (groupement par caractéristique)', () => {
    // Agi < Per < Soc : Esquive vient avant Charme une fois groupée.
    expect(firstTeamSkill(teamSkills(table))).toBe('Esquive')
  })
})

describe('hasSkill et splitBySkill (ticket 111)', () => {
  it('possède une compétence quel que soit son score', () => {
    expect(hasSkill(kael, 'Esquive')).toBe(true)
    expect(hasSkill(kael, 'Fouille')).toBe(false)
  })
  it('grise les personnages en jeu sans la compétence, ignore les déconnectés', () => {
    const { able, unable } = splitBySkill(table, 'Fouille')
    expect(able.map((c) => c.name)).toEqual(['Djoko'])
    expect(unable.map((c) => c.name)).toEqual(['Kael', 'Tessa'])
  })
})
