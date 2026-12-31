/** Os modos de uma página: escrever, só ler e só anotar. */
import { redo, undo } from '@codemirror/commands'
import { Annotation, EditorState, type Extension, type StateCommand, type Transaction } from '@codemirror/state'
import { type Command, EditorView } from '@codemirror/view'
import { withoutNotes } from '../vault/annotations'

export type PageMode = 'edit' | 'view' | 'annotate'

const MODES: readonly string[] = ['edit', 'view', 'annotate'] satisfies PageMode[]

/** Os modos guardados de um cofre. O que não for um modo conhecido é ignorado, para um dado estragado não derrubar a tela. */
export function readModes(saved: unknown): Record<string, PageMode> {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  return Object.fromEntries(Object.entries(saved).filter(([, mode]) => MODES.includes(mode as string))) as Record<string, PageMode>
}

/** Mudanças do próprio app, como um link que acompanha um arquivo renomeado. Elas valem em qualquer modo. */
export const fromApp = Annotation.define<boolean>()

/**
 * Sem as anotações, o texto continua o mesmo? Uma anotação fica sempre numa linha só,
 * então basta comparar as linhas mexidas, sem copiar a nota inteira a cada tecla.
 */
function onlyNotes(tr: Transaction) {
  const [before, after] = [tr.startState.doc, tr.newDoc]
  let same = true
  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    if (!same) return
    const old = before.sliceString(before.lineAt(fromA).from, before.lineAt(toA).to)
    const now = after.sliceString(after.lineAt(fromB).from, after.lineAt(toB).to)
    same = withoutNotes(old) === withoutNotes(now)
  })
  return same
}

/** O texto não recebe digitação, e qualquer outra mudança é recusada. Dá para escolher, copiar e abrir links. */
export const locked = (mode: 'view' | 'annotate'): Extension => [
  EditorView.editable.of(false),
  EditorState.readOnly.of(mode === 'view'),
  EditorView.contentAttributes.of({ tabindex: '0', 'aria-readonly': 'true' }),
  EditorView.clipboardOutputFilter.of(withoutNotes),
  EditorState.transactionFilter.of((tr) => (!tr.docChanged || tr.annotation(fromApp) || (mode === 'annotate' && onlyNotes(tr)) ? tr : [])),
  EditorView.domEventHandlers({
    drop(event) {
      event.preventDefault()
      return true
    }
  })
]

/** O histórico não passa pelo filtro acima. Aqui ele só volta anotações, e para no que foi escrito antes. */
const notesOnly =
  (command: StateCommand): Command =>
  (view) => {
    command({ state: view.state, dispatch: (tr) => onlyNotes(tr) && view.dispatch(tr) })
    return true
  }
export const undoNotes = notesOnly(undo)
export const redoNotes = notesOnly(redo)
