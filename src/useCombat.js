import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { FIRE_MODE_LABELS } from './gameLogic'
import { combatPillText, describeCombat } from './combatView'

// État local de la fenêtre de combat (ticket 107) : ouverte ou réduite, choix des
// participants, cible et arme du tour, confirmation d'abandon. L'état du combat
// lui-même vient du snapshot partagé (`combat`), jamais d'ici.

const CLOSED_KEY = 'auspex.combatFerme'
const SERVER_DOWN = 'Le serveur ne répond pas. Le combat est conservé, réessayez dans un instant.'

function readClosed() {
  try {
    return Number(localStorage.getItem(CLOSED_KEY)) || null
  } catch {
    return null
  }
}

function errorText(err) {
  return err instanceof TypeError || !err?.status ? SERVER_DOWN : err.message
}

function defaultFireMode(weapon) {
  if (!weapon) return null
  if (weapon.mode.melee) return 'melee'
  if (weapon.mode.single) return 'single'
  if (weapon.mode.semiCapacity != null) return 'semi'
  if (weapon.mode.autoCapacity != null) return 'auto'
  return null
}

export function weaponModes(weapon) {
  if (!weapon) return []
  return [
    weapon.mode.melee && 'melee',
    weapon.mode.single && 'single',
    weapon.mode.semiCapacity != null && 'semi',
    weapon.mode.autoCapacity != null && 'auto',
  ]
    .filter(Boolean)
    .map((key) => ({ key, label: FIRE_MODE_LABELS[key] }))
}

export function useCombat({ snapshot, myCharacterId }) {
  const combat = snapshot?.combat ?? null
  const characters = snapshot?.characters ?? []
  const npcs = snapshot?.npcs ?? []
  const view = describeCombat({ combat, attack: snapshot?.attack ?? null, characters, npcs, myCharacterId })

  const [setupOpen, setSetupOpen] = useState(false)
  const [chosen, setChosen] = useState({})
  const [setupError, setSetupError] = useState('')
  const [minimized, setMinimized] = useState(false)
  const [closedId, setClosedId] = useState(readClosed)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [targetKey, setTargetKey] = useState(null)
  const [weaponName, setWeaponName] = useState(null)
  const [fireMode, setFireMode] = useState(null)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [waitAck, setWaitAck] = useState(null)
  const [myInitiative, setMyInitiative] = useState(null)

  // Nouveau combat ou fin de combat : la fenêtre s'ouvre chez tout le monde.
  const phaseKey = combat ? `${combat.id}:${combat.phase === 'ended' ? 'end' : 'live'}` : null
  const firstPhase = useRef(true)
  useEffect(() => {
    if (firstPhase.current) {
      if (!snapshot) return
      firstPhase.current = false
      // Un combat déjà fini à l'ouverture de la page appartient au passé : pas d'écran de fin.
      if (combat?.phase === 'ended') setClosedId(combat.id)
      return
    }
    if (phaseKey) setMinimized(false)
  }, [phaseKey, !!snapshot])

  // Le joueur dont on attend l'action voit la fenêtre se rouvrir d'elle même.
  const needsMe = !!view?.needsMe
  useEffect(() => {
    if (needsMe) setMinimized(false)
  }, [needsMe])

  // Nouveau tour : cible et arme repartent de zéro, erreur effacée.
  const activeKey = view?.active?.key ?? null
  useEffect(() => {
    setTargetKey(null)
    const first = view?.active?.weapons[0] ?? null
    setWeaponName(first?.name ?? null)
    setFireMode(defaultFireMode(first))
    setActionError('')
  }, [activeKey, view?.round])

  useEffect(() => {
    setActionError('')
    setMyInitiative(null)
    setConfirmAbandon(false)
  }, [combat?.id])

  const live = !!view && !view.ended
  const hiddenEnd = !!view && view.ended && closedId === view.id
  const windowOpen = (setupOpen && !live) || (!!view && !hiddenEnd && !minimized && !(setupOpen && view.ended))

  async function run(fn) {
    if (busy) return
    setBusy(true)
    setActionError('')
    try {
      return await fn()
    } catch (err) {
      setActionError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  function openSetup() {
    if (live) {
      setMinimized(false)
      return
    }
    setChosen({})
    setSetupError('')
    setSetupOpen(true)
  }

  function toggle(key) {
    setChosen((c) => ({ ...c, [key]: !c[key] }))
    setSetupError('')
  }

  const pcOptions = characters.map((c) => {
    const key = `character:${c.id}`
    const reason = c.pv.current <= 0 ? 'À 0 point de vie' : !c.connected ? 'Hors ligne, il ne pourrait pas lancer ses dés' : ''
    return { key, id: c.id, name: c.name, fictional: !!c.fictional, connected: !!c.connected, agility: c.characteristics?.Agi || 0, pvCurrent: c.pv.current, pvMax: c.pv.max, disabled: !!reason, reason, checked: !!chosen[key] && !reason }
  })
  const npcOptions = npcs.map((n) => {
    const key = `npc:${n.id}`
    const reason = n.pv.current <= 0 ? 'À 0 point de vie' : ''
    return { key, id: n.id, name: n.name, agility: n.characteristics?.Agi || 0, pvCurrent: n.pv.current, pvMax: n.pv.max, disabled: !!reason, reason, checked: !!chosen[key] && !reason }
  })
  const chosenPcs = pcOptions.filter((o) => o.checked)
  const chosenNpcs = npcOptions.filter((o) => o.checked)

  function checkAll(type) {
    const options = type === 'npc' ? npcOptions : pcOptions
    setChosen((c) => ({ ...c, ...Object.fromEntries(options.filter((o) => !o.disabled).map((o) => [o.key, true])) }))
    setSetupError('')
  }

  async function startCombat() {
    if (chosenPcs.length === 0 || chosenNpcs.length === 0) {
      setSetupError('Choisissez au moins un personnage joueur et un personnage non joueur.')
      return
    }
    setBusy(true)
    setSetupError('')
    try {
      await api.startCombat(
        chosenPcs.map((o) => o.id),
        chosenNpcs.map((o) => o.id),
      )
      setSetupOpen(false)
      setMinimized(false)
    } catch (err) {
      setSetupError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  function close() {
    if (view?.ended) {
      try {
        localStorage.setItem(CLOSED_KEY, String(view.id))
      } catch {
        // stockage bloqué : la fermeture reste en mémoire
      }
      setClosedId(view.id)
      setSetupOpen(false)
      return
    }
    if (!live) {
      setSetupOpen(false)
      return
    }
    setMinimized(true)
  }

  const activeWeapons = view?.active?.weapons ?? []
  const weapon = activeWeapons.find((w) => w.name === weaponName) || null
  const target = view?.targets.find((t) => t.key === targetKey) || null

  function targetRefusal(t) {
    if (t.dead) return `${t.name} est mort : choisissez une autre cible.`
    if (t.offline) return `${t.name} est hors ligne : il ne pourrait pas lancer son esquive.`
    return ''
  }

  async function launchTurnAttack() {
    const active = view?.active
    if (!active) return
    if (!target) return setActionError('Choisissez une cible.')
    const refusal = targetRefusal(target)
    if (refusal) return setActionError(refusal)
    if (!weapon || !fireMode) return setActionError('Choisissez une arme et un mode de tir.')
    await run(() =>
      api.launchAttack({ attackerType: active.type, attackerId: active.id, defenderType: target.type, defenderId: target.id, weaponName: weapon.name, fireMode }),
    )
  }

  async function rollInitiative() {
    if (!myCharacterId) return
    const data = await run(async () => {
      const res = await api.rollInitiative(myCharacterId)
      await new Promise((r) => setTimeout(r, 700))
      return res
    })
    if (data?.initiative) setMyInitiative(data.initiative)
  }

  return {
    view,
    live,
    windowOpen,
    showSetup: setupOpen && !live && windowOpen,
    showPill: !!view && !windowOpen && !hiddenEnd,
    pillText: combatPillText(view),
    pillMine: needsMe || !!view?.myTurn,
    openSetup,
    restore: () => setMinimized(false),
    close,
    pcOptions,
    npcOptions,
    chosenPcCount: chosenPcs.length,
    chosenNpcCount: chosenNpcs.length,
    toggle,
    checkAll,
    setupError,
    startCombat,
    busy,
    actionError,
    targetKey,
    selectTarget: (key) => {
      setTargetKey(key)
      setActionError('')
    },
    targetRefusal,
    refuseTarget: (text) => {
      setTargetKey(null)
      setActionError(text)
    },
    weaponName,
    selectWeapon: (name) => {
      setWeaponName(name)
      setFireMode(defaultFireMode(activeWeapons.find((w) => w.name === name)))
    },
    fireMode,
    setFireMode,
    weaponModes: weaponModes(weapon),
    launchTurnAttack,
    npcDodge: () => run(() => api.rollNpcDodge()),
    rollAttack: () => run(() => api.rollAttack(myCharacterId)),
    rollDodge: () => run(() => api.rollDodge(myCharacterId)),
    rollInitiative,
    myInitiative,
    skipTurn: () => run(() => api.skipCombatTurn()),
    confirmAbandon,
    askAbandon: () => setConfirmAbandon(true),
    cancelAbandon: () => setConfirmAbandon(false),
    abandon: async () => {
      await run(() => api.abandonCombat())
      setConfirmAbandon(false)
    },
    waitAcknowledged: !!view?.waitingOn && waitAck === `${view.id}:${view.waitingOn.key}:${view.round}`,
    acknowledgeWait: () => view?.waitingOn && setWaitAck(`${view.id}:${view.waitingOn.key}:${view.round}`),
  }
}
