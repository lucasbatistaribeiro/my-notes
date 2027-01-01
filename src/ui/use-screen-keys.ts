/** As teclas de uma tela com desfazer: canvas, timeline e base. */
import { type RefObject, useEffect, useRef } from 'react'
import type { OpenDoc } from './open-doc'

export interface KeyArea {
  box: RefObject<HTMLElement | null>
  /** false: só com o foco dentro dela, porque há outra tela em volta. */
  body?: boolean
  /** O que dentro dela tem as próprias teclas. */
  skip?(event: Event): boolean
}

/** Enter num botão é um clique nele. */
export const isButtonClick = (event: Event) => event instanceof KeyboardEvent && event.key === 'Enter' && !!(event.target as HTMLElement).closest('button')

/** Depois de fechar um menu ou clicar no vazio, o foco fica na página, e não na tela. */
export function isFor({ box, body = true, skip }: KeyArea, event: Event): boolean {
  const target = event.target as HTMLElement
  if (document.querySelector('dialog[open], .menu') || skip?.(event)) return false
  return (body && target === document.body) || !!box.current?.contains(target)
}

/** Desfazer e refazer já vêm prontos. onKey devolve false se a tecla não é da tela, e aí ela segue o caminho normal. */
export function useScreenKeys(doc: Pick<OpenDoc<unknown>, 'undo' | 'redo'>, area: KeyArea, onKey: (event: KeyboardEvent) => false | void) {
  const latest = useRef({ doc, area, onKey })
  latest.current = { doc, area, onKey }
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const { doc, area, onKey } = latest.current
      if (event.altKey || event.metaKey || !isFor(area, event)) return
      const letter = event.ctrlKey ? event.key.toLowerCase() : ''
      if (letter === 'z') void (event.shiftKey ? doc.redo() : doc.undo())
      else if (letter === 'y') void doc.redo()
      else if (onKey(event) === false) return
      event.preventDefault()
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])
}
