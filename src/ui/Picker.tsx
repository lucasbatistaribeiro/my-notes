import { type ReactNode, useEffect, useMemo, useState } from 'react'
import type { FileEntry } from '../platform'
import { findPaths, toEntries } from '../vault/find'
import { canOpen, folderOf, kindOf, nameProblem, plain, titleOf } from '../vault/names'
import { useModal } from './Dialog'
import { iconOf } from './file-icon'
import { Hint } from './messages'

export interface Choice {
  key: string
  label: ReactNode
  detail?: string
  /** Um arquivo mostra o ícone e o tipo dele, como na árvore. */
  file?: string
  run(newTab: boolean): void
}

/** Campo com uma lista: setas escolhem, Enter confirma, Esc fecha. */
/** first: a linha que já vem escolhida enquanto nada foi escrito. */
function Picker({ label, choices, first = 0, onQuery, onClose }: { label: string; choices: Choice[]; first?: number; onQuery(query: string): void; onClose(): void }) {
  const modal = useModal(onClose)
  const box = modal.ref
  const [moved, setAt] = useState<number | null>(null)
  const at = moved ?? first
  useEffect(() => void box.current!.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }), [at, box])
  const choose = (choice: Choice | undefined, newTab: boolean) => {
    if (!choice) return
    // Fecha antes, para o foco ir para onde a ação levar.
    box.current!.close()
    choice.run(newTab)
  }
  return (
    <dialog {...modal} className="picker" aria-label={label} onClick={(event) => event.target === box.current && box.current.close()}>
      <input
        role="combobox"
        aria-expanded="true"
        aria-controls="escolhas"
        aria-activedescendant={choices[at] && `escolha-${at}`}
        aria-label={label}
        placeholder={label}
        spellCheck={false}
        onChange={(event) => {
          setAt(null)
          onQuery(event.target.value)
        }}
        onKeyDown={(event) => {
          const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
          if (step && choices.length) setAt((at + step + choices.length) % choices.length)
          else if (event.key === 'Enter' && !event.nativeEvent.isComposing) choose(choices[at], event.ctrlKey)
          else return
          event.preventDefault()
        }}
      />
      <div className="picker-list" role="listbox" id="escolhas">
        {choices.map((choice, i) => {
          const Icon = choice.file && iconOf(choice.file)
          const kind = choice.file && kindOf(choice.file)
          return (
            <button
              key={choice.key}
              id={`escolha-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === at}
              onMouseMove={() => i !== at && setAt(i)}
              onClick={(event) => choose(choice, event.ctrlKey)}
            >
              <span className="picker-name">
                {Icon && <Icon />}
                <span className="ellipsis">{choice.label}</span>
                {kind && <span className="file-kind" data-kind={kind} />}
              </span>
              {choice.detail && <small className="ellipsis">{choice.detail}</small>}
            </button>
          )
        })}
        {!choices.length && <Hint>Nada encontrado.</Hint>}
      </div>
    </dialog>
  )
}

export interface Command {
  label: string
  shortcut?: string
  run(): void
}

export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose(): void }) {
  const [query, setQuery] = useState('')
  const terms = plain(query).split(/\s+/)
  const choices = commands
    .filter(({ label }) => terms.every((term) => plain(label).includes(term)))
    .map(({ label, shortcut, run }) => ({ key: label, label, detail: shortcut, run }))
  return <Picker label="Escolha um comando" choices={choices} onQuery={setQuery} onClose={onClose} />
}

const SHOWN = 50

interface FilePickerProps {
  label: string
  files: FileEntry[]
  recent: string[]
  onPick(path: string): void
  onClose(): void
}

/** Escolhe um arquivo do cofre. */
export function FilePicker({ label, files, recent, onPick, onClose }: FilePickerProps) {
  const [query, setQuery] = useState('')
  const entries = useMemo(() => toEntries(files), [files])
  const paths = useMemo(() => findPaths(entries, recent, query, SHOWN), [entries, recent, query])
  const choices = paths.map((path) => ({ key: path, label: titleOf(path), detail: folderOf(path), file: canOpen(path) ? path : undefined, run: () => onPick(path) }))
  return <Picker label={label} choices={choices} onQuery={setQuery} onClose={onClose} />
}

interface QuickProps {
  files: FileEntry[]
  /** O arquivo já aberto. A lista começa no anterior, para Ctrl+O e Enter irem de um ao outro. */
  current?: string | null
  recent: string[]
  onOpen(path: string, newTab: boolean): void
  onCreate(name: string): void
  onClose(): void
}

export function QuickOpen({ files, current, recent, onOpen, onCreate, onClose }: QuickProps) {
  const [query, setQuery] = useState('')
  const entries = useMemo(() => toEntries(files.filter(({ path }) => canOpen(path))), [files])
  const text = query.trim()
  const paths = useMemo(() => findPaths(entries, recent, text, SHOWN), [entries, recent, text])

  const choices: Choice[] = paths.map((path) => ({
    key: path,
    label: titleOf(path),
    detail: folderOf(path),
    file: path,
    run: (newTab) => onOpen(path, newTab)
  }))
  if (text && !nameProblem(text) && !paths.some((path) => plain(titleOf(path)) === plain(text)))
    choices.push({ key: ' criar', label: `Criar a nota "${text}"`, run: () => onCreate(text) })
  return <Picker label="Abrir ou criar uma nota" choices={choices} first={!text && paths.length > 1 && paths[0] === current ? 1 : 0} onQuery={setQuery} onClose={onClose} />
}
