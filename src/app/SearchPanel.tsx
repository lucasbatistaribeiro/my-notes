import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { platform, type SearchResult } from '../platform'
import { IconButton } from '../ui/IconButton'
import { CloseIcon, FolderIcon, QuickIcon } from '../ui/icons'
import { Hint, Problem } from '../ui/messages'
import { FilePicker } from '../ui/Picker'
import { Presence } from '../ui/Presence'
import { plural } from '../vault/names'
import { folderIn, readSearch, withFolder } from '../vault/search'

const Snippet = ({ text }: { text: string }) => (
  <span className="snippet">
    {text.split(/(\u0001[^\u0002]*\u0002)/).map((part, i) =>
      part.startsWith('\u0001') ? <mark key={i}>{part.slice(1, -1)}</mark> : part
    )}
  </span>
)

const order = new Intl.Collator('pt-BR', { numeric: true })

interface FilterProps {
  query: string
  folders: string[]
  onFolder(folder: string | null): void
}

/** Mostra e troca o path: escrito na busca. */
function FolderFilter({ query, folders, onFolder }: FilterProps) {
  const [picking, setPicking] = useState(false)
  const choices = useMemo(() => [...folders].sort(order.compare).map((path) => ({ path, size: 0, mtime: 0 })), [folders])
  const { paths } = readSearch(query)
  const names = paths.map((path) => folderIn(path) ?? `Caminho com "${path}"`)
  const label = names.join(' e ') || 'Todas as pastas'
  const missing = paths.map(folderIn).find((folder) => folder !== null && !folders.includes(folder))
  return (
    <>
      <div className="search-folder">
        <button className="labeled" title={`Buscar em: ${label}\nEscolher uma pasta`} aria-pressed={paths.length > 0} aria-haspopup="dialog" onClick={() => setPicking(true)}>
          <FolderIcon />
          <span className="ellipsis">{label}</span>
        </button>
        {paths.length > 0 && (
          <IconButton label="Buscar em todas as pastas" onClick={() => onFolder(null)}>
            <CloseIcon />
          </IconButton>
        )}
      </div>
      {missing && <Hint>A pasta {missing} não está no cofre.</Hint>}
      <Presence>
        {picking && <FilePicker label="Escolha a pasta da busca" files={choices} recent={[]} onPick={onFolder} onClose={() => setPicking(false)} />}
      </Presence>
    </>
  )
}

interface BoxProps {
  input: RefObject<HTMLInputElement | null>
  query: string
  onQuery(query: string): void
}

/** A barra de busca, sempre no alto do painel. */
export const SearchBox = ({ input, query, onQuery }: BoxProps) => (
  <div className="search-top">
    <div className="search-box">
      <QuickIcon />
      <input
        ref={input}
        type="search"
        placeholder="Buscar…"
        aria-label="Buscar no cofre"
        title="Buscar texto ou #tag (Ctrl+Shift+F)"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          onQuery('')
          event.currentTarget.blur()
        }}
      />
      {query ? (
        <IconButton
          label="Limpar busca"
          shortcut="Esc"
          onClick={() => {
            onQuery('')
            input.current?.focus()
          }}
        >
          <CloseIcon />
        </IconButton>
      ) : (
        <kbd aria-hidden="true">/</kbd>
      )}
    </div>
  </div>
)

interface Props {
  input: RefObject<HTMLInputElement | null>
  query: string
  folders: string[]
  onQuery(query: string): void
  indexing: boolean
  onOpen(path: string, newTab: boolean): void
}

/** Os resultados, no lugar dos arquivos enquanto houver algo escrito na busca. */
export function SearchResults({ input, query, folders, onQuery, indexing, onOpen }: Props) {
  /** null: ainda não chegou nada. 'failed': a busca deu erro. */
  const [result, setResult] = useState<(SearchResult & { query: string }) | 'failed' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      platform.search(query).then(
        (found) => active && setResult({ ...found, query }),
        () => active && setResult('failed')
      )
    }, 80)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, indexing, attempt])
  const found = result === 'failed' ? null : result

  // No campo, a seta desce para os resultados e Enter abre o primeiro, mesmo que ele ainda esteja chegando.
  const waiting = useRef<{ newTab: boolean } | null>(null)
  const latest = useRef({ found, query, onOpen })
  latest.current = { found, query, onOpen }
  const openFirst = (newTab: boolean) => {
    const { found, query, onOpen } = latest.current
    const ready = found?.query === query
    waiting.current = ready ? null : { newTab }
    if (ready && found.hits.length) onOpen(found.hits[0].path, newTab)
  }
  useEffect(() => {
    const field = input.current
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && !event.isComposing) openFirst(event.ctrlKey)
      else if (event.key === 'ArrowDown') list.current?.querySelector('button')?.focus()
      else return
      event.preventDefault()
    }
    field?.addEventListener('keydown', onKeyDown)
    return () => field?.removeEventListener('keydown', onKeyDown)
  }, [input])
  useEffect(() => {
    if (waiting.current && found?.query === query) openFirst(waiting.current.newTab)
  }, [found, query])
  const onListKey = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const items = [...list.current!.querySelectorAll('button')]
    const next = items.indexOf(document.activeElement as HTMLButtonElement) + step
    if (next < 0) input.current?.focus()
    else items[next]?.focus()
  }
  const filtered = readSearch(query).paths.length > 0

  return (
    <div className="search">
      <FolderFilter
        query={query}
        folders={folders}
        onFolder={(folder) => {
          onQuery(withFolder(query, folder))
          input.current?.focus()
        }}
      />
      {indexing && <Hint>O cofre ainda está sendo indexado. A busca pode estar incompleta.</Hint>}
      {result === 'failed' && (
        <>
          <Problem>Não deu para buscar agora.</Problem>
          <button className="search-again" onClick={() => setAttempt(attempt + 1)}>
            Tentar de novo
          </button>
        </>
      )}
      {query && found && (
        <Hint data-query={found.query} role="status">
          {found.hits.length === 50 ? '50 melhores resultados' : found.hits.length ? plural(found.hits.length, 'resultado', 'resultados') : filtered ? 'Nada encontrado nesta pasta.' : 'Nada encontrado.'}
        </Hint>
      )}
      {query && filtered && found?.hits.length === 0 && (
        <button
          className="search-again"
          onClick={() => {
            onQuery(withFolder(query, null))
            input.current?.focus()
          }}
        >
          Buscar em todas as pastas
        </button>
      )}
      <div className="results" ref={list} onKeyDown={onListKey}>
        {found?.hits.map((hit) => (
          <button key={hit.path} className="result" onClick={(event) => onOpen(hit.path, event.ctrlKey)}
            onAuxClick={(event) => event.button === 1 && onOpen(hit.path, true)}
          >
            <strong>{hit.path.replace(/^.*\//, '').replace(/\.md$/i, '')}</strong>
            <Snippet text={hit.snippet} />
          </button>
        ))}
      </div>
    </div>
  )
}
