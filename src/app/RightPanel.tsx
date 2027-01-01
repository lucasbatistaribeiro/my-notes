import { size, space } from '../ui/tokens'
import { useEffect, useState } from 'react'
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
  onTag(tag: string): void
  onLink(target: string, newTab: boolean): void
}

/** Um grifo com o comentário e a data. O trecho leva até ele; as tags e os links levam a outros lugares. */
const NoteCard = ({ note, onNote, onTag, onLink }: { note: Note } & Pick<Props, 'onNote' | 'onTag' | 'onLink'>) => (
  <div className="note" data-mark={note.color} onClick={() => onNote(note)}>
    <button className="note-quote">{plainText(note.text)}</button>
    {note.comment.trim() && (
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

export function RightPanel({ view, onView, marking, path, backlinks, headings, notes, version, onOpen, onHeading, onNote, onTag, onLink }: Props) {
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
              <NoteCard key={note.pos} note={note} onNote={onNote} onTag={onTag} onLink={onLink} />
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
