import { size, space } from '../ui/tokens'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { platform, type TagCount } from '../platform'
import { folderOf, isNote, titleOf } from '../vault/names'
import { type Note, partsOf, readDate } from '../vault/annotations'
import { type Heading, plainText } from '../vault/outline'
import { VirtualList } from '../ui/VirtualList'
import { Hint } from '../ui/messages'

export const RIGHT_VIEWS = { links: 'Links', outline: 'Sumário', notes: 'Anotações', tags: 'Tags' }
/** As quatro abas cabem inteiras. */
/** A menor largura do painel direito. */
export const rightMin = () => size('panel-min')
export type RightView = keyof typeof RIGHT_VIEWS

const order = new Intl.Collator('pt-BR', { numeric: true })

interface Props {
  view: RightView
  onView(view: RightView): void
  /** A página já está no modo Anotações. */
  marking: boolean
  /** O arquivo aberto, ou null. */
  path: string | null
  backlinks: string[]
  headings: Heading[]
  notes: Note[]
  /** Muda quando o índice muda. */
  version: unknown
  onOpen(path: string, newTab: boolean): void
  onHeading(heading: Heading): void
  onNote(note: Note): void
  /** Abre o campo do comentário dentro do cartão. Sem ela, a página só pode ser lida. */
  editNote?(parent: HTMLElement, note: Note, done: (byKey: boolean) => void): (() => void) | undefined
  onTag(tag: string): void
  onLink(target: string, newTab: boolean): void
}

/** O campo do comentário. Ele é montado uma vez, e o que se escreve vai na hora para a página. */
function CommentField(props: { note: Note; edit: NonNullable<Props['editNote']>; onDone(byKey: boolean): void }) {
  const first = useRef(props)
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const { note, edit, onDone } = first.current
    return edit(box.current!, note, onDone)
  }, [])
  return <div ref={box} className="note-field" onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()} />
}

/** Um grifo com o comentário e a data. O trecho leva até ele, as tags e os links levam a outros lugares, e dois cliques editam o comentário. */
const NoteCard = ({ note, onNote, editNote, onTag, onLink }: { note: Note } & Pick<Props, 'onNote' | 'editNote' | 'onTag' | 'onLink'>) => {
  const [editing, setEditing] = useState(false)
  const quote = useRef<HTMLButtonElement>(null)
  const done = (byKey: boolean) => {
    setEditing(false)
    if (byKey) quote.current?.focus()
  }
  return (
    <div
      className="note"
      data-mark={note.color}
      title={editNote && !editing ? 'Dois cliques editam o comentário' : undefined}
      onClick={(event) => event.detail < 2 && onNote(note)}
      onDoubleClick={(event) => editNote && !(event.target as Element).closest('.note-tag, .note-link') && setEditing(true)}
    >
      <button ref={quote} className="note-quote">{plainText(note.text)}</button>
      {editing && editNote && <CommentField note={note} edit={editNote} onDone={done} />}
      {!editing && note.comment.trim() && (
        <p>
          {partsOf(note.comment).map((part, i) =>
            part.kind === 'text' ? (
              part.text
            ) : (
              <button
                key={i}
                className={part.kind === 'tag' ? 'note-tag' : 'note-link'}
                title={part.kind === 'tag' ? `Buscar #${part.text}` : part.target}
                onClick={(event) => {
                  event.stopPropagation()
                  if (part.kind === 'tag') onTag(part.text)
                  else onLink(part.target, event.ctrlKey)
                }}
              >
                {part.kind === 'tag' ? `#${part.text}` : part.text}
              </button>
            )
          )}
        </p>
      )}
      {note.date && <small title={note.date}>{readDate(note.date)}</small>}
    </div>
  )
}

export function RightPanel({ view, onView, marking, path, backlinks, headings, notes, version, onOpen, onHeading, onNote, editNote, onTag, onLink }: Props) {
  const [tags, setTags] = useState<TagCount[]>([])
  useEffect(() => {
    if (view !== 'tags') return
    let active = true
    platform.tags().then((list) => active && setTags(list.sort((a, b) => order.compare(a.tag, b.tag))), () => {})
    return () => {
      active = false
    }
  }, [view, version])

  const top = headings.reduce((least, heading) => Math.min(least, heading.level), 6)
  const isPage = isNote(path ?? '')
  return (
    <>
      <nav>
        {(Object.keys(RIGHT_VIEWS) as RightView[]).map((key) => (
          <button key={key} title={key === 'links' ? 'Links inversos' : undefined} aria-pressed={view === key} onClick={() => onView(key)}>
            {RIGHT_VIEWS[key]}
          </button>
        ))}
      </nav>
      {view === 'links' &&
        (backlinks.length ? (
          <VirtualList
            items={backlinks}
            rowHeight={size('control-large')}
            render={(source) => (
              <button
                key={source}
                className="item two"
                title={source}
                onClick={(event) => onOpen(source, event.ctrlKey)}
                onAuxClick={(event) => event.button === 1 && onOpen(source, true)}
              >
                <span className="ellipsis">{titleOf(source)}</span>
                <small className="ellipsis">{folderOf(source) || 'Raiz do cofre'}</small>
              </button>
            )}
          />
        ) : (
          <Hint>{path ? 'Nenhuma nota tem link para esta.' : 'Abra uma nota para ver quem tem link para ela.'}</Hint>
        ))}
      {view === 'outline' &&
        (isPage && headings.length ? (
          <VirtualList
            items={headings}
            rowHeight={size('row-height')}
            render={(heading) => (
              <button
                key={heading.pos}
                className="item"
                style={{ paddingLeft: space('inset-m') + (heading.level - top) * space('inset-l') }}
                title={heading.text}
                onClick={() => onHeading(heading)}
              >
                <span className="ellipsis">{heading.text}</span>
              </button>
            )}
          />
        ) : (
          <Hint>{isPage ? 'Esta nota não tem títulos.' : 'Abra uma nota para ver os títulos dela.'}</Hint>
        ))}
      {view === 'notes' &&
        (isPage && notes.length ? (
          <div className="notes">
            {notes.map((note) => (
              <NoteCard key={`${path}:${note.pos}`} note={note} onNote={onNote} editNote={editNote} onTag={onTag} onLink={onLink} />
            ))}
          </div>
        ) : (
          <Hint>{isPage ? (marking ? 'Nenhum grifo nesta página. Selecione um texto para grifar ou comentar.' : 'Nenhum grifo nesta página. Mude para o modo Anotações, no alto da página, e selecione um texto.') : 'Abra uma página para ver os grifos e comentários dela.'}</Hint>
        ))}
      {view === 'tags' &&
        (tags.length ? (
          <VirtualList
            items={tags}
            rowHeight={size('row-height')}
            render={({ tag, count }) => (
              <button key={tag} className="item" title={`Buscar #${tag}`} onClick={() => onTag(tag)}>
                <span className="ellipsis">#{tag}</span>
                <small>{count}</small>
              </button>
            )}
          />
        ) : (
          <Hint>Nenhuma nota tem tags.</Hint>
        ))}
    </>
  )
}
