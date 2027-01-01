/** O conteúdo de uma página dentro de um cartão, igual no canvas e na timeline. */
import { createContext, useContext, useMemo } from 'react'
import type { Attach } from './attachments'
import type { Suggestions } from './complete'
import type { PreviewOptions } from './live-preview'
import { cardImageOf, coverOf, splitNote } from '../vault/cover'
import { plain, titleOf } from '../vault/names'
import type { Property } from '../vault/properties'
import { PropertyIcon } from '../ui/PropertyInput'
import { renderMarkdown } from '../ui/render-markdown'
import { Tag } from '../ui/Tag'

export interface EditorTools {
  preview: PreviewOptions
  suggest: Suggestions
  attach: Attach
}
export const ToolsContext = createContext<EditorTools | null>(null)

const withoutLinks = (text: string) => text.replace(/!?\[\[(?:[^\]|\n]*\|)?([^\]\n]+)\]\]/g, '$1')

function PropertyValue({ item: { key, type, value } }: { item: Property }) {
  if (type === 'check') return <input type="checkbox" checked={value === true} readOnly tabIndex={-1} aria-label={key} />
  if (type === 'other') return <span className="muted">Abra a nota para ver</span>
  if (value === null || value === '' || (Array.isArray(value) && !value.length)) return <span className="muted">Vazio</span>
  if (Array.isArray(value))
    return (
      <span className={key === 'tags' ? 'card-tags' : 'card-list'}>
        {value.map((text, i) => (key === 'tags' ? <Tag key={i} text={text} /> : <span key={i}>{withoutLinks(text)}</span>))}
      </span>
    )
  return <span>{type === 'date' ? String(value).split('-').reverse().join('/') : withoutLinks(String(value))}</span>
}

/** A nota como no Obsidian: a Imagem do Card, o nome, propriedades e texto. without: as propriedades que ficam de fora. */
export function Note({ path, text, without }: { path: string; text: string; without?: string[] }) {
  const { preview } = useContext(ToolsContext)!
  const name = titleOf(path)
  const { shown, image, html } = useMemo(() => {
    const { items, body } = splitNote(text)
    // Um título igual ao nome da nota apareceria duas vezes.
    const heading = /^\s*# +(.+?)[ \t]*(?:\r?\n|$)/.exec(body)
    const rest = heading && plain(heading[1]) === plain(name) ? body.slice(heading[0].length) : body
    const image = cardImageOf(items ?? [])
    // A capa é só da página, então ela também não aparece como propriedade.
    const hidden = [image?.key, coverOf(items ?? [])?.key, ...(without ?? [])]
    return { shown: (items ?? []).filter((item) => !hidden.includes(item.key)), image, html: renderMarkdown(rest) }
  }, [text, name, without])
  const url = image && preview.imageUrl(image.target)
  return (
    <div className="card-body">
      {url && <img className="card-picture" src={url} alt="" draggable={false} />}
      <h1 className="card-title" title="Dois cliques abrem a nota em outra aba">
        {name}
      </h1>
      {shown.length > 0 && (
        <div className="card-props">
          <strong>Propriedades</strong>
          <dl>
            {shown.map((item) => (
              <div key={item.key}>
                <dt>
                  <PropertyIcon name={item.key} type={item.type} />
                  <span className="ellipsis">{item.key}</span>
                </dt>
                <dd>
                  <PropertyValue item={item} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}
