/** O campo de uma propriedade do tipo lista: as etiquetas escolhidas e, embaixo, as opções que a pessoa criou. */
import { type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { plain } from '../vault/names'
import { addOption, changeOption, type ListOption, moveOption, pickOption, removeOption, renameValue, sameName, usedOptions } from '../vault/property-lists'
import { ChevronIcon, ChevronUpIcon, CloseIcon, MoreIcon } from './icons'
import { IconButton } from './IconButton'
import { Hint, Problem } from './messages'
import { OptionColors } from './OptionColors'
import { freshPages } from './pages-store'
import { currentList, editList, renameInPages, saveList, useList } from './property-lists'
import { Tag } from './Tag'
import { space } from './tokens'

interface Props {
  label: string
  /** O nome da propriedade. */
  name: string
  items: string[]
  onChange(value: string[]): void
}

export function OptionInput({ label, name, items, onChange }: Props) {
  const id = useId()
  const box = useRef<HTMLSpanElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  /** A linha marcada pelo teclado. -1: nenhuma, e Enter só fecha. */
  const [at, setAt] = useState(-1)
  /** A opção aberta para mudar. */
  const [editing, setEditing] = useState<string | null>(null)
  const [used, setUsed] = useState<ListOption[]>([])
  const reading = useRef<Promise<ListOption[]>>(null)
  const saved = useList(name)
  const single = saved?.single ?? false
  // Sem uma lista criada, as opções são os valores que as páginas já usam.
  const options = saved?.options ?? items.reduce(addOption, used)
  const text = query.trim()
  const found = options.filter((option) => plain(option.name).includes(plain(text)))
  const exact = options.find((option) => sameName(option.name, text))
  const choices = [...found.map((option) => option.name), ...(text && !exact ? [text] : [])]
  const marked = choices[at]

  const load = () => {
    setOpen(true)
    if (saved) return
    reading.current = freshPages().then((pages) => usedOptions(pages.values(), name), () => [])
    void reading.current.then(setUsed)
  }
  /** A primeira mudança cria a lista, já com os valores que as páginas usam. Por isso espera por eles. */
  const save = (change: (options: ListOption[]) => ListOption[], alone?: boolean) => {
    const write = (used: ListOption[]) => {
      const now = currentList(name)
      saveList(name, { options: change(now?.options ?? items.reduce(addOption, used)), single: alone ?? now?.single ?? false })
    }
    if (currentList(name)) write([])
    else void reading.current?.then(write)
  }
  const search = (next: string) => {
    setQuery(next)
    const same = options.filter((option) => plain(option.name).includes(plain(next.trim()))).findIndex((option) => sameName(option.name, next.trim()))
    setAt(next.trim() ? Math.max(0, same) : -1)
  }
  const pick = (choice: string) => {
    if (!options.some((option) => option.name === choice)) save((options) => addOption(options, choice))
    onChange(pickOption(items, choice, single))
    search('')
    // Com uma opção só, não há mais o que escolher.
    if (single) input.current!.blur()
  }
  /** O que foi escrito vira uma opção, ou a que já existe com esse nome. */
  const add = () => {
    const choice = exact?.name ?? text
    if (items.includes(choice)) search('')
    else if (choice) pick(choice)
  }
  const leave = (event: React.FocusEvent) => {
    const next = event.relatedTarget as Node | null
    if (next && (box.current!.contains(next) || popup.current?.contains(next))) return
    setOpen(false)
    setEditing(null)
    search('')
  }
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (step) {
      if (choices.length) setAt(at < 0 ? (step > 0 ? 0 : choices.length - 1) : (at + step + choices.length) % choices.length)
    } else if (event.key === 'Enter') {
      if (marked === undefined) input.current!.blur()
      else pick(marked)
    } else if (event.key === ',') add()
    else if (event.key === 'Escape') input.current!.blur()
    else if (event.key === 'Tab') {
      if (text) add()
      // Numa tabela, o Tab leva à célula ao lado, e quem espera por isso é a célula.
      if (event.defaultPrevented) input.current!.blur()
      return
    } else {
      if (event.key === 'Backspace' && !query && items.length) onChange(items.slice(0, -1))
      return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <>
      <span ref={box} className="prop-value prop-list" onClick={(event) => event.target === box.current && input.current!.focus()}>
        {items.map((item, i) => (
          <Tag key={`${i} ${item}`} text={item} property={name}>
            <button aria-label={`Tirar ${item}`} title="Tirar" onClick={() => onChange(items.toSpliced(i, 1))}>
              <CloseIcon />
            </button>
          </Tag>
        ))}
        <input
          ref={input}
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={id}
          aria-activedescendant={open && marked !== undefined ? `${id}-${at}` : undefined}
          placeholder={open ? 'Procurar ou criar…' : items.length ? '' : 'Vazio'}
          spellCheck={false}
          value={query}
          onFocus={load}
          onBlur={leave}
          onChange={(event) => search(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </span>
      {open &&
        createPortal(
          <Floating anchor={box} box={popup} onBlur={leave}>
            {editing !== null ? (
              <OptionForm
                key={editing}
                option={options.find((option) => option.name === editing) ?? { name: editing }}
                taken={options.map((option) => option.name).filter((other) => other !== editing)}
                first={options[0]?.name === editing}
                last={options.at(-1)?.name === editing}
                onMove={(by) => save((options) => moveOption(options, editing, by))}
                onColor={(color) => save((options) => changeOption(options, editing, { color }))}
                onRename={(next) => {
                  save((options) => changeOption(options, editing, { name: next }))
                  if (items.includes(editing)) onChange(renameValue(items, editing, next))
                  renameInPages(name, editing, next)
                  setEditing(next)
                }}
                onDelete={() => {
                  input.current!.focus()
                  save((options) => removeOption(options, editing))
                  setEditing(null)
                }}
                onClose={() => {
                  // Antes de o formulário sumir, para o foco não se perder.
                  input.current!.focus()
                  setEditing(null)
                }}
              />
            ) : (
              <>
                <Hint>{options.length ? 'Selecionar opção' : 'Escreva um nome para criar a primeira opção.'}</Hint>
                <div role="listbox" id={id} aria-label={`Opções de ${name}`} aria-multiselectable={!single}>
                  {choices.map((choice, i) => (
                    <div key={choice} className="option-row" data-active={i === at || undefined}>
                      <button id={`${id}-${i}`} role="option" tabIndex={-1} aria-selected={items.includes(choice)} onClick={() => pick(choice)}>
                        {i === found.length && <span>Criar</span>}
                        <Tag text={choice} property={name} />
                      </button>
                      {i < found.length && (
                        <IconButton label="Mudar opção" name={`Mudar ${choice}`} onClick={() => setEditing(choice)}>
                          <MoreIcon />
                        </IconButton>
                      )}
                    </div>
                  ))}
                </div>
                {options.length > 0 && (
                  <label
                    className="option-single"
                    title="Escolher uma opção tira a que estava antes"
                    onClick={(event) => {
                      // O foco fica no campo: um rótulo o levaria para a caixa.
                      event.preventDefault()
                      save((options) => options, !single)
                    }}
                  >
                    <input type="checkbox" checked={single} tabIndex={-1} readOnly />
                    Só uma opção por página
                  </label>
                )}
                <button
                  className="option-single"
                  tabIndex={-1}
                  title="Ver a lista inteira, criar, renomear, trocar a cor e mudar a ordem"
                  onClick={() => {
                    // Antes, para o campo terminar o que estava aberto.
                    input.current!.blur()
                    editList(name)
                  }}
                >
                  Editar opções…
                </button>
              </>
            )}
          </Floating>,
          document.body
        )}
    </>
  )
}

interface FloatingProps {
  anchor: RefObject<HTMLElement | null>
  box: RefObject<HTMLDivElement | null>
  onBlur(event: React.FocusEvent): void
  children: React.ReactNode
}

/** Fica fora da página, para a célula ou o editor não a cortarem, e acompanha o campo quando algo rola. */
function Floating({ anchor, box, onBlur, children }: FloatingProps) {
  const place = () => {
    const panel = box.current!
    const field = anchor.current!.getBoundingClientRect()
    const gap = space('gap-xs')
    const [below, above] = [innerHeight - field.bottom - 2 * gap, field.top - 2 * gap]
    panel.style.maxHeight = ''
    panel.style.width = `${field.width}px`
    const { width, height } = panel.getBoundingClientRect()
    const up = height > below && above > below
    const shown = Math.min(height, Math.max(0, up ? above : below))
    panel.style.maxHeight = `${shown}px`
    panel.style.left = `${Math.max(gap, Math.min(field.left, innerWidth - width - gap))}px`
    panel.style.top = `${up ? field.top - gap - shown : field.bottom + gap}px`
  }
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- a cada desenho, de propósito: o campo e a lista mudam de altura
  useLayoutEffect(place)
  useEffect(() => {
    const follow = (event: Event) => !box.current?.contains(event.target as Node) && place()
    const resized = () => place()
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', resized)
    return () => {
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', resized)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- place só usa referências
  }, [])
  return (
    // O foco fica no campo ao clicar numa opção.
    <div ref={box} className="options surface" onBlur={onBlur} onMouseDown={(event) => !(event.target instanceof HTMLInputElement) && event.preventDefault()}>
      {children}
    </div>
  )
}

interface FormProps {
  option: ListOption
  taken: string[]
  first: boolean
  last: boolean
  onMove(by: number): void
  onColor(color: string): void
  onRename(name: string): void
  onDelete(): void
  onClose(): void
}

function OptionForm({ option, taken, first, last, onMove, onColor, onRename, onDelete, onClose }: FormProps) {
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(option.name)
  useEffect(() => {
    input.current!.focus()
    input.current!.select()
  }, [])
  const next = name.trim()
  const repeated = taken.some((other) => sameName(other, next))
  const rename = () => {
    if (next && next !== option.name && !repeated) onRename(next)
  }
  return (
    <div
      className="option-form"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return
        event.stopPropagation()
        if (event.key === 'Enter' && event.target !== input.current) return
        event.preventDefault()
        if (event.key === 'Enter') {
          if (repeated) return
          rename()
        }
        onClose()
      }}
    >
      <input ref={input} aria-label="Nome da opção" spellCheck={false} value={name} onChange={(event) => setName(event.target.value)} />
      {repeated && <Problem>Já existe uma opção com esse nome.</Problem>}
      <OptionColors color={option.color} onPick={onColor} />
      <div className="option-moves">
        <IconButton label="Mover para cima" disabled={first} onClick={() => onMove(-1)}>
          <ChevronUpIcon />
        </IconButton>
        <IconButton label="Mover para baixo" disabled={last} onClick={() => onMove(1)}>
          <ChevronIcon />
        </IconButton>
        <button className="danger" title="As páginas que já usam esta opção continuam com ela" onClick={onDelete}>
          Excluir opção
        </button>
        <button
          disabled={repeated || !next}
          onClick={() => {
            rename()
            onClose()
          }}
        >
          Pronto
        </button>
      </div>
    </div>
  )
}
