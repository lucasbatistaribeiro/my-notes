/** A janela para criar e mudar uma fórmula, com o resultado enquanto se escreve. */
import { useRef, useState } from 'react'
import { Dialog } from '../ui/Dialog'
import { Hint, Problem } from '../ui/messages'
import { titleOf } from '../vault/names'
import { CellValue } from './Cell'
import type { Trial } from './columns'
import { Choice, type Column } from './dialogs'
import { parseExpression } from './expression'
import { codeOf } from './filters'

/** ¦ marca onde fica o cursor, ou o que estava escolhido. */
const FUNCTIONS: [string, string][] = [
  ['if(¦, "sim", "não")', 'Se for verdade, isto, senão aquilo'],
  ['max(¦, 0)', 'O maior'],
  ['min(¦, 0)', 'O menor'],
  ['(¦).round(2)', 'Arredondar'],
  ['today()', 'A data de hoje'],
  ['date(¦)', 'Ler um texto como data'],
  ['(¦).format("DD/MM/YYYY")', 'Escrever uma data'],
  ['(¦).length', 'Quantos itens ou letras'],
  ['(¦).join(", ")', 'Juntar os itens de uma lista']
]

interface Props {
  /** null: a fórmula é nova. */
  name: string | null
  text: string
  /** Os nomes das outras fórmulas. */
  taken: string[]
  /** O que pode ser usado na conta. */
  columns: Column[]
  /** Calcula nas páginas da base, sem gravar. */
  test(name: string, text: string): Trial
  onSave(name: string, text: string): void
  onClose(): void
}

export function FormulaDialog({ name: known, text: before, taken, columns, test, onSave, onClose }: Props) {
  const [name, setName] = useState(known ?? '')
  const [text, setText] = useState(before)
  const area = useRef<HTMLTextAreaElement>(null)
  const key = name.trim()
  const code = text.trim()
  const repeated = known === null && taken.includes(key)
  let problem = ''
  try {
    if (code) parseExpression(code)
  } catch (error) {
    problem = (error as Error).message
  }
  const trial = code && !problem ? test(key, code) : null
  const ready = key !== '' && !repeated && code !== '' && !problem

  const insert = (piece: string) => {
    const { selectionStart, selectionEnd, value } = area.current!
    const [left, right] = piece.includes('¦') ? piece.split('¦') : [piece, '']
    const inside = right || left !== piece ? value.slice(selectionStart, selectionEnd) : ''
    setText(value.slice(0, selectionStart) + left + inside + right + value.slice(selectionEnd))
    const at = selectionStart + left.length + inside.length
    requestAnimationFrame(() => {
      area.current?.focus()
      area.current?.setSelectionRange(at, at)
    })
  }
  const save = () => {
    if (!ready) return
    if (known === null || code !== before) onSave(key, code)
    onClose()
  }

  return (
    <Dialog title={known === null ? 'Nova fórmula' : `Fórmula: ${known}`} onClose={onClose}>
      <form
        className="base-dialog base-rules base-formula"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        {known === null && <input aria-label="Nome da fórmula" placeholder="Nome" spellCheck={false} value={name} onChange={(event) => setName(event.target.value)} />}
        {repeated && <Problem>Já existe uma fórmula com esse nome.</Problem>}
        <textarea
          ref={area}
          aria-label="Fórmula"
          aria-invalid={problem !== ''}
          placeholder="Uma conta com as propriedades da página"
          rows={3}
          spellCheck={false}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            save()
          }}
        />
        <div className="base-rule">
          <Choice label="Inserir propriedade" value="" options={[['', 'Propriedade…'], ...columns.map(({ id, label }): [string, string] => [id, label])]} onChange={(id) => insert(codeOf(id))} />
          <Choice label="Inserir função" value="" options={[['', 'Função…'], ...FUNCTIONS]} onChange={insert} />
        </div>
        <div className="base-trial" role="status">
          {problem ? (
            <Problem>A fórmula tem um erro. {problem}.</Problem>
          ) : trial?.error && !trial.result ? (
            <Problem>
              A fórmula não dá certo. {trial.error.message}, em “{titleOf(trial.error.path)}”.
            </Problem>
          ) : trial?.result ? (
            <>
              <p>
                <span className="muted">Em “{titleOf(trial.result.path)}”:</span> <CellValue id="formula" value={trial.result.value} onOpen={() => {}} />
              </p>
              {trial.error && (
                <Hint>
                  Em “{titleOf(trial.error.path)}” ela dá erro. {trial.error.message}.
                </Hint>
              )}
            </>
          ) : (
            <Hint>{trial ? 'O resultado fica vazio nas páginas desta base.' : 'Escolha uma propriedade ou escreva a conta. O resultado aparece aqui.'}</Hint>
          )}
        </div>
        <button className="primary" disabled={!ready}>
          Salvar
        </button>
      </form>
    </Dialog>
  )
}
