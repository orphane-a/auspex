import { useEffect, useRef } from 'react'

// Clavier des modales (ticket 112) : Échap ferme, Tab et Maj+Tab tournent en boucle
// à l'intérieur de la modale. Logique pure, testée sans navigateur.
export function modalKeyAction(e, focusables, active) {
  if (e.key === 'Escape') return { type: 'close' }
  if (e.key !== 'Tab') return null
  if (!focusables.length) return { type: 'block' }
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  const inside = focusables.includes(active)
  if (e.shiftKey) {
    if (!inside || active === first) return { type: 'focus', target: last }
  } else if (!inside || active === last) {
    return { type: 'focus', target: first }
  }
  return null
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Branche modalKeyAction sur un conteneur : focus initial dans la modale, piège du
// focus tant qu'elle est montée, puis retour du focus sur l'élément d'origine.
export function useModalFocus(onClose) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const previous = document.activeElement
    if (!node.contains(document.activeElement)) node.focus()

    function onKey(e) {
      const focusables = Array.from(node.querySelectorAll(FOCUSABLE))
      const action = modalKeyAction(e, focusables, document.activeElement)
      if (!action) return
      if (action.type === 'close') {
        e.preventDefault()
        closeRef.current?.()
      } else if (action.type === 'focus') {
        e.preventDefault()
        action.target.focus()
      } else if (action.type === 'block') {
        e.preventDefault()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) previous.focus()
    }
  }, [])

  return ref
}
