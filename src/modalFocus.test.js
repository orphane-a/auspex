import { describe, expect, it } from 'vitest'
import { modalKeyAction } from './modalFocus.js'

// Ticket 112 : la modale « Ordonner un test » doit se fermer avec Échap
// et garder le focus à l'intérieur tant qu'elle est ouverte.
const a = { id: 'fermer' }
const b = { id: 'chip' }
const c = { id: 'transmettre' }
const dehors = { id: 'en-tete' }
const liste = [a, b, c]

describe('modalKeyAction', () => {
  it('Échap ferme la modale', () => {
    expect(modalKeyAction({ key: 'Escape' }, liste, b)).toEqual({ type: 'close' })
  })

  it('Tab sur le dernier élément revient au premier', () => {
    expect(modalKeyAction({ key: 'Tab' }, liste, c)).toEqual({ type: 'focus', target: a })
  })

  it('Maj+Tab sur le premier élément va au dernier', () => {
    expect(modalKeyAction({ key: 'Tab', shiftKey: true }, liste, a)).toEqual({ type: 'focus', target: c })
  })

  it('Tab au milieu de la modale laisse le navigateur faire', () => {
    expect(modalKeyAction({ key: 'Tab' }, liste, b)).toBeNull()
    expect(modalKeyAction({ key: 'Tab', shiftKey: true }, liste, b)).toBeNull()
  })

  it('si le focus est sorti de la modale, Tab le ramène dedans', () => {
    expect(modalKeyAction({ key: 'Tab' }, liste, dehors)).toEqual({ type: 'focus', target: a })
    expect(modalKeyAction({ key: 'Tab', shiftKey: true }, liste, dehors)).toEqual({ type: 'focus', target: c })
    expect(modalKeyAction({ key: 'Tab' }, liste, null)).toEqual({ type: 'focus', target: a })
  })

  it('sans élément focalisable, Tab est bloqué sur place', () => {
    expect(modalKeyAction({ key: 'Tab' }, [], dehors)).toEqual({ type: 'block' })
  })

  it('les autres touches ne font rien', () => {
    expect(modalKeyAction({ key: 'Enter' }, liste, b)).toBeNull()
    expect(modalKeyAction({ key: 'a' }, liste, b)).toBeNull()
  })
})
