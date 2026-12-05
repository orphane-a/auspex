import { io } from 'socket.io-client'

async function request(path, options) {
  const res = await fetch(`/api${path}`, {
    headers: options?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || `Erreur ${res.status}`)
    err.status = res.status
    throw err
  }
  return data
}

export const api = {
  getTable: () => request('/table'),
  // Mode démo (ticket 97) : { scenario: 'dragon' } ou { scenario: null }.
  getScenario: () => request('/scenario'),
  // Ambiance de la nouvelle table (ticket 100) ; absente, le serveur prend cyber.
  resetTable: (ambiance) => request('/table/reset', { method: 'POST', body: JSON.stringify(ambiance ? { ambiance } : {}) }),
  endTest: () => request('/table/end-test', { method: 'POST' }),
  createRequest: (body) => request('/table/request', { method: 'POST', body: JSON.stringify(body) }),
  rollDice: (characterId) => request('/table/roll', { method: 'POST', body: JSON.stringify({ characterId }) }),
  joinTable: (code, characterId) => request('/table/join', { method: 'POST', body: JSON.stringify({ code, characterId }) }),
  uploadCharacter: (formData) => request('/characters', { method: 'POST', body: formData }),
  removeFictional: () => request('/characters/fictional', { method: 'DELETE' }),
  addFictional: () => request('/characters/fictional', { method: 'POST' }),
  deleteCharacter: (id) => request(`/characters/${id}`, { method: 'DELETE' }),
  updateSkillScore: (characterId, skillName, score) =>
    request(`/characters/${characterId}/skills/${encodeURIComponent(skillName)}`, {
      method: 'PATCH',
      body: JSON.stringify({ score }),
    }),
  updatePv: (characterId, current) => request(`/characters/${characterId}/pv`, { method: 'PATCH', body: JSON.stringify({ current }) }),
  updateArmor: (characterId, armor) => request(`/characters/${characterId}/armor`, { method: 'PATCH', body: JSON.stringify({ armor }) }),
  updatePvBase: (characterId, value) => request(`/characters/${characterId}/pv-base`, { method: 'PATCH', body: JSON.stringify({ value }) }),
  addPvBonus: (characterId, label, amount) =>
    request(`/characters/${characterId}/pv-bonuses`, { method: 'POST', body: JSON.stringify({ label, amount }) }),
  removePvBonus: (characterId, index) => request(`/characters/${characterId}/pv-bonuses/${index}`, { method: 'DELETE' }),
  updateDodgeBonus: (characterId, value) =>
    request(`/characters/${characterId}/dodge-bonus`, { method: 'PATCH', body: JSON.stringify({ value }) }),
  uploadNpc: (formData) => request('/npcs', { method: 'POST', body: formData }),
  deleteNpc: (id) => request(`/npcs/${id}`, { method: 'DELETE' }),
  updateNpcDodgeBonus: (npcId, value) => request(`/npcs/${npcId}/dodge-bonus`, { method: 'PATCH', body: JSON.stringify({ value }) }),
  launchAttack: ({ attackerType, attackerId, defenderType, defenderId, weaponName, fireMode }) =>
    request('/table/attack', { method: 'POST', body: JSON.stringify({ attackerType, attackerId, defenderType, defenderId, weaponName, fireMode }) }),
  // Le personnage attaquant lance lui-même son jet d'attaque (V3 §5 v2) —
  // symétrique de rollDodge côté défenseur.
  rollAttack: (characterId) => request('/table/attack/roll', { method: 'POST', body: JSON.stringify({ characterId }) }),
  rollDodge: (characterId) => request('/table/attack/dodge', { method: 'POST', body: JSON.stringify({ characterId }) }),
  // MJ triggers an NPC defender's dodge in its place (V3 §3/§5) — no identity check
  // server-side since an NPC never has its own client to verify against.
  rollNpcDodge: () => request('/table/attack/dodge', { method: 'POST', body: JSON.stringify({}) }),
  // Filet de sécurité MJ pour débloquer une séquence coincée, sans réinitialiser
  // toute la table (V3 §5 v2).
  cancelAttack: () => request('/table/attack/cancel', { method: 'POST' }),
  // Combat en tours (ticket 107).
  startCombat: (characterIds, npcIds) => request('/table/combat', { method: 'POST', body: JSON.stringify({ characterIds, npcIds }) }),
  rollInitiative: (characterId) => request('/table/combat/initiative', { method: 'POST', body: JSON.stringify({ characterId }) }),
  skipCombatTurn: () => request('/table/combat/skip', { method: 'POST' }),
  abandonCombat: () => request('/table/combat/abandon', { method: 'POST' }),
}

let socket = null
export function getSocket() {
  if (!socket) socket = io({ path: '/socket.io' })
  return socket
}
