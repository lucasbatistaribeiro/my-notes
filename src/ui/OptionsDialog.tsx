/** A janela com a lista inteira de opções de uma propriedade: criar, renomear, trocar a cor, mudar a ordem e excluir. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { addOption, changeOption, type ListOption, moveOption, removeOption, sameName, usedOptions } from '../vault/property-lists'
import { Dialog } from './Dialog'
import { IconButton } from './IconButton'
import { GripIcon, PlusIcon, TrashIcon } from './icons'
import { Hint, Problem } from './messages'
import { OptionColors } from './OptionColors'
import { freshPages } from './pages-store'
import { currentList, renameInPages, saveList, useList } from './property-lists'
import { colorOf } from './Tag'

export function OptionsDialog({ name, onClose }: { name: string; onClose(): void }) {
  const saved = useList(name)
  const single = saved?.single ?? false
  // Sem uma lista criada, as opções são os valores que as páginas já usam.
  const [used, setUsed] = useState<ListOption[] | null>(null)
  const reading = useRef<Promise<ListOption[]>>(null)
  const options = saved?.options ?? used ?? []
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  /** A opção com as cores à mostra. */
  const [coloring, setColoring] = useState<string | null>(null)
  /** A que está sendo arrastada, e antes de qual ela vai ficar. */
  const [drag, setDrag] = useState<{ from: number; slot: number } | null>(null)
  /** Cada linha continua a mesma quando o nome muda, para não perder o foco. */
  const keys = useRef(new Map<string, number>())
  const next = useRef(0)
  const keyFor = (option: string) => {
    if (!keys.current.has(option)) keys.current.set(option, next.current++)
    return keys.current.get(option)!
  }

  useEffect(() => {
    input.current!.focus()
    if (currentList(name)) return
    reading.current = freshPages().then((pages) => usedOptions(pages.values(), name), () => [])
    void reading.current.then(setUsed)
  }, [name])

  // Numa lista longa, a opção criada fica à vista.
  const added = useRef(false)
  useLayoutEffect(() => {
    if (added.current) list.current!.scrollTop = list.current!.scrollHeight
    added.current = false
  }, [options.length])

  /** A primeira mudança cria a lista, já com os valores que as páginas usam. Por isso espera por eles. */
  const save = (change: (options: ListOption[]) => ListOption[], alone?: boolean) => {
    const write = (used: ListOption[]) => {
      const now = currentList(name)
      saveList(name, { options: change(now?.options ?? used), single: alone ?? now?.single ?? false })
    }
    if (currentList(name)) write([])
    else void reading.current?.then(write)
  }
  const fresh = text.trim()
  const repeated = options.some((option) => sameName(option.name, fresh))
  const add = () => {
    if (!fresh || repeated) return
    save((options) => addOption(options, fresh))
    added.current = true
    setText('')
    input.current!.focus()
  }
  const rename = (from: string, to: string) => {
    keys.current.set(to, keyFor(from))
    keys.current.delete(from)
    if (coloring === from) setColoring(to)
    save((options) => changeOption(options, from, { name: to }))
    renameInPages(name, from, to)
  }
  const slotAt = (y: number) => {
    const rows = [...list.current!.querySelectorAll('[data-option]')]
    const found = rows.findIndex((row) => {
      const { top, height } = row.getBoundingClientRect()
      return y < top + height / 2
    })
    // Perto da borda, a lista rola.
    rows[Math.min(found < 0 ? rows.length - 1 : found, rows.length - 1)]?.scrollIntoView({ block: 'nearest' })
    return found < 0 ? rows.length : found
  }
  const drop = () => {
    if (!drag) return
    const { from, slot } = drag
    setDrag(null)
    const by = (slot > from ? slot - 1 : slot) - from
    if (by) save((all) => moveOption(all, options[from].name, by))
  }
  const dropAt = drag && drag.slot !== drag.from && drag.slot !== drag.from + 1 ? drag.slot : null

  return (
    <Dialog title={`Opções de ${name}`} onClose={onClose}>
      <div ref={list} className="option-list" role="list" aria-label={`Opções de ${name}`}>
        {options.map((option, i) => (
          <div
            key={keyFor(option.name)}
            className="option-item"
            role="listitem"
            data-option={option.name}
            data-dragged={drag?.from === i || undefined}
            data-drop={dropAt === i ? 'before' : dropAt === options.length && i === options.length - 1 ? 'after' : undefined}
          >
            <IconButton
              className="option-grip"
              label="Arraste para mudar a ordem, ou use as setas"
              name={`Mudar a ordem de ${option.name}`}
              onPointerDown={(event) => {
                if (event.button !== 0) return
                event.currentTarget.setPointerCapture(event.pointerId)
                setDrag({ from: i, slot: i })
              }}
              onPointerMove={(event) => drag && setDrag({ ...drag, slot: slotAt(event.clientY) })}
              onPointerUp={drop}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(event) => {
                const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
                if (by) save((options) => moveOption(options, option.name, by))
                else if (event.key === 'Escape' && drag) setDrag(null)
                else return
                event.preventDefault()
              }}
            >
              <GripIcon />
            </IconButton>
            <button
              className="option-color"
              aria-label={`Cor de ${option.name}`}
              title="Trocar a cor"
              aria-expanded={coloring === option.name}
              style={{ background: colorOf(option.name, option.color) }}
              onClick={() => setColoring(coloring === option.name ? null : option.name)}
            />
            <OptionName name={option.name} taken={options.filter((other) => other !== option).map((other) => other.name)} onRename={(to) => rename(option.name, to)} />
            <IconButton label="Excluir opção" name={`Excluir ${option.name}`} onClick={() => save((options) => removeOption(options, option.name))}>
              <TrashIcon />
            </IconButton>
            {coloring === option.name && <OptionColors color={option.color} onPick={(color) => save((options) => changeOption(options, option.name, { color }))} />}
          </div>
        ))}
        {!options.length && <Hint>Nenhuma opção ainda.</Hint>}
      </div>
      <form
        className="option-new"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <input ref={input} aria-label="Nova opção" placeholder="Nova opção" spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} />
        <button className="labeled" disabled={!fresh || repeated}>
          <PlusIcon />
          Adicionar
        </button>
      </form>
      {fresh && repeated && <Problem>Já existe uma opção com esse nome.</Problem>}
      <label className="option-one" title="Escolher uma opção tira a que estava antes">
        <input type="checkbox" checked={single} onChange={(event) => save((options) => options, event.target.checked)} />
        Só uma opção por página
      </label>
      <Hint>Mudar um nome muda também as páginas que usam a opção. Excluir só a tira da lista: as páginas continuam com ela.</Hint>
    </Dialog>
  )
}

/** Enter e sair do campo gravam. Esc desiste, e só um segundo Esc fecha a janela. */
function OptionName({ name, taken, onRename }: { name: string; taken: string[]; onRename(name: string): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const next = draft?.trim() ?? name
  const repeated = taken.some((other) => sameName(other, next))
  const finish = () => {
    setDraft(null)
    if (next && next !== name && !repeated) onRename(next)
  }
  return (
    <>
      <input
        aria-label={`Nome de ${name}`}
        aria-invalid={repeated || undefined}
        title={repeated ? 'Já existe uma opção com esse nome.' : undefined}
        spellCheck={false}
        value={draft ?? name}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter' && !repeated) finish()
          else if (event.key === 'Escape' && draft !== null) setDraft(null)
          else return
          event.preventDefault()
        }}
      />
      {repeated && draft !== null && <Problem>Já existe uma opção com esse nome.</Problem>}
    </>
  )
}
