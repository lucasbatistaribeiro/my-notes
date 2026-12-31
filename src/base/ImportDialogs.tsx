/** As janelas de juntar páginas numa base: escolher quais, e resolver as propriedades que só algumas têm. */
import { size } from '../ui/tokens'
import { useMemo, useState } from 'react'
import type { PageInfo } from '../platform'
import { Dialog } from '../ui/Dialog'
import { FolderIcon } from '../ui/icons'
import { Hint } from '../ui/messages'
import { PropertyIcon } from '../ui/PropertyInput'
import { VirtualList } from '../ui/VirtualList'
import { folderOf, plain, plural, titleOf } from '../vault/names'
import { TYPES } from '../vault/properties'
import { Choice } from './dialogs'
import type { Change, Comparison, Decision, Difference } from './differences'
import type { Chosen } from './filters'

const isIn = (path: string, folder: string) => path.startsWith(`${folder}/`)
const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item])

interface PagesProps {
  /** Os caminhos de todas as páginas do cofre. */
  paths: string[]
  folders: string[]
  chosen: Chosen
  /** O nome do botão que confirma. */
  action: string
  onDone(chosen: Chosen): void
  onClose(): void
}

/** Escolhe pastas e páginas do cofre. Uma pasta traz também as páginas que entrarem nela depois. */
export function PagesDialog({ paths, folders, chosen, action, onDone, onClose }: PagesProps) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(chosen)
  const items = useMemo(() => {
    const terms = plain(query).split(/\s+/)
    const matches = (path: string) => terms.every((term) => plain(path).includes(term))
    const byName = (a: string, b: string) => titleOf(a).localeCompare(titleOf(b), 'pt-BR')
    return {
      folders: folders.filter((folder) => folder && matches(folder)).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      pages: paths.filter((path) => matches(path.replace(/\.md$/i, ''))).sort(byName)
    }
  }, [paths, folders, query])
  const covered = (path: string) => picked.folders.some((folder) => isIn(path, folder))
  const pages = new Set(picked.pages)
  const count = paths.filter((path) => pages.has(path) || covered(path)).length
  const loose = items.pages.filter((path) => !covered(path))
  const all = loose.length > 0 && loose.every((path) => pages.has(path))
  const markAll = () => {
    const listed = new Set(loose)
    setPicked({ ...picked, pages: all ? picked.pages.filter((path) => !listed.has(path)) : [...new Set([...picked.pages, ...loose])] })
  }
  return (
    <Dialog title="Escolher páginas" onClose={onClose}>
      <input className="base-find" aria-label="Procurar" placeholder="Procurar pelo nome ou pela pasta" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="base-pick">
        <VirtualList
          items={[...items.folders.map((path) => ({ path, folder: true })), ...items.pages.map((path) => ({ path, folder: false }))]}
          rowHeight={size('control-small')}
          render={({ path, folder }) => {
            const inside = covered(path)
            const list = folder ? 'folders' : 'pages'
            return (
              <label key={list + path} className="base-choice" title={path}>
                <input type="checkbox" checked={inside || picked[list].includes(path)} disabled={inside} onChange={() => setPicked({ ...picked, [list]: toggle(picked[list], path) })} />
                {folder && <FolderIcon />}
                <span className="ellipsis">{titleOf(path)}</span>
                <small className="muted ellipsis">{folder ? plural(paths.filter((page) => isIn(page, path)).length, 'página', 'páginas') : folderOf(path)}</small>
              </label>
            )
          }}
        />
        {!items.folders.length && !items.pages.length && <Hint>Nada encontrado.</Hint>}
      </div>
      <div className="base-foot">
        <button disabled={!loose.length} onClick={markAll}>
          {all ? 'Desmarcar as páginas da lista' : 'Marcar as páginas da lista'}
        </button>
        <span className="muted" role="status">
          {plural(count, 'página', 'páginas')}
        </span>
        <button
          className="primary"
          disabled={!picked.folders.length && !picked.pages.length}
          // O que já vem com uma pasta não precisa ser citado de novo.
          onClick={() => onDone({ folders: picked.folders.filter((folder) => !covered(folder)), pages: picked.pages.filter((path) => !covered(path)) })}
        >
          {action}
        </button>
      </div>
    </Dialog>
  )
}

const DECISIONS: [Decision, string][] = [
  ['keep', 'Deixar como está'],
  ['add', 'Criar em todas'],
  ['drop', 'Descartar']
]
const NAMES = 30
const Names = ({ title, paths }: { title: string; paths: string[] }) => (
  <p>
    <strong>{title}:</strong> {paths.slice(0, NAMES).map(titleOf).join(', ')}
    {paths.length > NAMES && ` e mais ${paths.length - NAMES}`}
  </p>
)

interface ConflictsProps {
  pages: PageInfo[]
  comparison: Comparison
  action: string
  onDone(changes: Change[]): void
  onClose(): void
}

/** As propriedades que só algumas páginas têm, e o que fazer com cada uma. Nada muda antes do botão. */
export function ConflictsDialog({ pages, comparison: { differences, broken }, action, onDone, onClose }: ConflictsProps) {
  const [decisions, setDecisions] = useState<ReadonlyMap<string, Decision>>(new Map())
  const of = ({ key }: Difference) => decisions.get(key) ?? 'keep'
  const chosen = (decision: Decision) => differences.filter((item) => of(item) === decision)
  const touched = (items: Difference[], list: 'having' | 'missing') => new Set(items.flatMap((item) => item[list])).size
  const [added, dropped] = [chosen('add'), chosen('drop')]
  const same = differences.every((item) => of(item) === of(differences[0])) ? of(differences[0]) : ''
  return (
    <Dialog title="Propriedades diferentes" onClose={onClose}>
      <Hint>
        Estas propriedades não estão em todas as {pages.length} páginas. <strong>Criar em todas</strong> põe a propriedade, vazia, nas páginas que não a têm. <strong>Descartar</strong> apaga a propriedade e o valor dela das páginas que a têm.
      </Hint>
      {differences.length > 1 && (
        <div className="base-conflict">
          <span>Todas as propriedades</span>
          <Choice<Decision | ''>
            label="O que fazer com todas"
            value={same}
            options={same ? DECISIONS : [['', 'Escolhas diferentes'], ...DECISIONS]}
            onChange={(next) => next && setDecisions(new Map(differences.map(({ key }) => [key, next])))}
          />
        </div>
      )}
      <div className="base-dialog base-conflicts">
        {differences.map((item) => (
          <div key={item.key} className="base-conflict" data-drop={of(item) === 'drop' || undefined}>
            <PropertyIcon name={item.key} type={item.type} />
            <details>
              <summary>
                <span>{item.key}</span>{' '}
                <small className="muted">
                  em {item.having.length} de {item.having.length + item.missing.length}
                  {item.types.length > 1 && `, com tipos diferentes: ${item.types.map((type) => TYPES[type]).join(' e ')}`}
                </small>
              </summary>
              <Names title="Têm" paths={item.having} />
              <Names title="Não têm" paths={item.missing} />
            </details>
            <Choice label={`O que fazer com ${item.key}`} value={of(item)} options={DECISIONS} onChange={(next) => setDecisions(new Map(decisions).set(item.key, next))} />
          </div>
        ))}
      </div>
      {broken.length > 0 && <Hint>{plural(broken.length, 'página tem', 'páginas têm')} um erro nas propriedades e não {broken.length === 1 ? 'será mudada' : 'serão mudadas'}: {broken.slice(0, 5).map(titleOf).join(', ')}{broken.length > 5 && '…'}</Hint>}
      <div className="base-foot">
        <span role="status">
          {added.length > 0 && <span>Cria {plural(added.length, 'propriedade', 'propriedades')} em {plural(touched(added, 'missing'), 'página', 'páginas')}. </span>}
          {dropped.length > 0 && <span className="danger">Apaga {plural(dropped.length, 'propriedade', 'propriedades')} de {plural(touched(dropped, 'having'), 'página', 'páginas')}. </span>}
          {!added.length && !dropped.length && <span className="muted">Nenhuma página será mudada.</span>}
        </span>
        <button className="primary" onClick={() => onDone([...added, ...dropped].map((item) => ({ key: item.key, type: item.type, decision: of(item) })))}>
          {dropped.length ? `${action} e apagar` : action}
        </button>
      </div>
    </Dialog>
  )
}
