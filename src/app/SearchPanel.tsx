import { type RefObject, useEffect, useMemo, useState } from 'react'
import { platform, type SearchResult } from '../platform'
import { IconButton } from '../ui/IconButton'
import { CloseIcon, FolderIcon, QuickIcon } from '../ui/icons'
import { Hint } from '../ui/messages'
import { FilePicker } from '../ui/Picker'
import { Presence } from '../ui/Presence'
import { readableNotes } from '../vault/annotations'
import { folderIn, readSearch, withFolder } from '../vault/search'

const Snippet = ({ text }: { text: string }) => (
  <span className="snippet">
    {readableNotes(text).split(/(\u0001[^\u0002]*\u0002)/).map((part, i) =>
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
  const [result, setResult] = useState<SearchResult | null>(null)

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      platform.search(query).then(
        (found) => active && setResult(found),
        () => active && setResult(null)
      )
    }, 80)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, indexing])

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
      {query && result && (
        <Hint data-query={query}>
          {result.hits.length === 50 ? '50 melhores resultados' : `${result.hits.length} resultados`}, em {result.ms.toFixed(1)} ms
        </Hint>
      )}
      <div className="results">
        {result?.hits.map((hit) => (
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
