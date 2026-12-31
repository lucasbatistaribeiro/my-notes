import { useLayoutEffect, useRef, useState } from 'react'
import { IconButton } from '../ui/IconButton'
import { CloseIcon, CoverIcon, ImageIcon, PlusIcon } from '../ui/icons'
import { Problem } from '../ui/messages'
import { NewProperty, onEnter, PropertyIcon, PropertyInput } from '../ui/PropertyInput'
import { currentList } from '../ui/property-lists'
import { useSetting } from '../ui/settings'
import type { Cover, NoteImage } from '../vault/cover'
import { titleOf } from '../vault/names'
import {
  addProperty,
  convert,
  type Property,
  type PropertyType,
  removeProperty,
  renameProperty,
  setProperty,
  TYPES
} from '../vault/properties'
import { type PageHead, PageTitle } from './PageTitle'

export interface PanelProps {
  /** Sem ele, só as propriedades. É assim nos cartões, que já mostram o nome. */
  page: PageHead | null
  /** null enquanto elas aparecem como texto. */
  items: Property[] | null
  /** Já abre com o campo da propriedade nova. */
  adding: boolean
  /** Só no topo de uma página. Sem endereço, a imagem não está no cofre. */
  cover: (Cover & { url: string | null }) | null
  /** A Imagem do Card. Numa página, é uma das propriedades. Num cartão, fica no topo. */
  image: (NoteImage & { url: string | null }) | null
  chooseCover(button: HTMLElement): void
  chooseImage(): void
  /** Aplica uma mudança ao YAML atual. Falso se ela não é possível. */
  edit(change: (yaml: string) => string | null): boolean
  stopAdding(): void
  /** Volta para o texto. */
  leaveTitle(): void
  editAsText(): void
  /** Avisa que a altura pode ter mudado. */
  onLayout(): void
  loadTags(): Promise<string[]>
}

export function Properties({ page, items: given, adding, cover, image, chooseCover, chooseImage, edit, stopAdding, leaveTitle, editAsText, onLayout, loadTags }: PanelProps) {
  const [open, setOpen] = useSetting<boolean>('propriedades-abertas', true)
  const [form, setForm] = useState(false)
  // Um número apagado continua sendo um número enquanto a nota está aberta.
  const [chosen, setChosen] = useState<Record<string, PropertyType>>({})
  const [problem, setProblem] = useState('')
  const locked = !!page?.locked
  const showForm = !locked && (adding || form)
  const items = given ?? []
  // O que já aparece no topo não se repete. Num cartão, a capa da página não aparece.
  const listed = items.filter((item) => item.key !== cover?.key && (page || item.key !== image?.key))
  useLayoutEffect(onLayout)

  const change = (change: (yaml: string) => string | null) => {
    const done = edit(change)
    setProblem(done ? '' : 'Não deu para mudar essa propriedade. Edite como texto.')
    return done
  }
  const typeOf = (item: Property) => (item.value === null && item.type !== 'other' ? (chosen[item.key] ?? (currentList(item.key) ? 'list' : item.type)) : item.type)
  const closeForm = () => {
    setForm(false)
    if (adding) stopAdding()
  }

  return (
    <>
      {!page && image && (
        <div className="cover">
          {image.url ? <img src={image.url} alt="Imagem do Card" draggable={false} /> : <span>Imagem não encontrada: {image.target}</span>}
          <div className="cover-actions">
            <button onClick={chooseImage}>Trocar imagem</button>
            <button onClick={() => change((yaml) => removeProperty(yaml, image.key))}>Remover imagem</button>
          </div>
        </div>
      )}
      {page && cover && !page.coversHidden && (
        <div className="cover" style={{ background: cover.color }}>
          {cover.url ? <img src={cover.url} alt="Capa da página" draggable={false} /> : cover.target && <span>Imagem não encontrada: {cover.target}</span>}
          <div className="cover-actions" hidden={locked}>
            <button title="Esconde a capa de todas as páginas" onClick={() => page.hideCovers(true)}>
              Ocultar capas
            </button>
            <button onClick={(event) => chooseCover(event.currentTarget)}>Trocar capa</button>
            <button onClick={() => change((yaml) => removeProperty(yaml, cover.key))}>Remover capa</button>
          </div>
        </div>
      )}
      {given && (
        <div className="page-actions" data-locked={locked}>
          {page && !cover && (
            <button onClick={(event) => chooseCover(event.currentTarget)}>
              <CoverIcon /> Adicionar capa
            </button>
          )}
          {!image && (
            <button title="Aparece no canvas, na timeline e nas bases" onClick={chooseImage}>
              <ImageIcon /> Adicionar Imagem do Card
            </button>
          )}
          {cover && page?.coversHidden && (
            <button title="Mostra a capa em todas as páginas" onClick={() => page.hideCovers(false)}>
              <CoverIcon /> Mostrar capas
            </button>
          )}
          {!listed.length && !showForm && (
            <button onClick={() => setForm(true)}>
              <PlusIcon /> Adicionar propriedade
            </button>
          )}
          {listed.length > 0 && open && (
            <button aria-expanded onClick={() => setOpen(false)}>
              Ocultar propriedades
            </button>
          )}
          {items.length > 0 && <button onClick={editAsText}>Editar como texto</button>}
        </div>
      )}
      {page && <PageTitle {...page} onLeave={leaveTitle} />}
      {(listed.length > 0 || showForm || problem) && (
        <div className="props" role="group" aria-label="Propriedades">
          {!open && !showForm && listed.length > 0 && (
            <button className="props-add" aria-expanded={false} onClick={() => setOpen(true)}>
              Mostrar {listed.length === 1 ? '1 propriedade' : `${listed.length} propriedades`}
            </button>
          )}
          {(open || showForm) && (
            <fieldset disabled={locked}>
              {listed.map((item) => {
                if (item.key === image?.key) {
                  return (
                    <div className="prop" key={item.key}>
                      <span className="prop-type">
                        <ImageIcon />
                      </span>
                      <span className="prop-name">Imagem do Card</span>
                      <button className="prop-value prop-image ellipsis" title="Trocar a imagem que aparece no canvas, na timeline e nas bases" onClick={chooseImage}>
                        {image.url ? titleOf(image.target) : `Imagem não encontrada: ${image.target}`}
                      </button>
                      <IconButton label="Remover a Imagem do Card" onClick={() => change((yaml) => removeProperty(yaml, item.key))}>
                        <CloseIcon />
                      </IconButton>
                    </div>
                  )
                }
                const type = typeOf(item)
                return (
                  <div className="prop" key={item.key}>
                    <span className="prop-type">
                      <PropertyIcon name={item.key} type={type} />
                      <select
                        aria-label={`Tipo de ${item.key}`}
                        title={`Tipo: ${type === 'other' ? 'Outro' : TYPES[type]}`}
                        value={type}
                        disabled={type === 'other'}
                        onChange={(event) => {
                          const next = event.target.value as PropertyType
                          const value = convert(item.value, next)
                          if (value === undefined) return setProblem(`O valor de "${item.key}" não serve como ${TYPES[next].toLowerCase()}.`)
                          setChosen({ ...chosen, [item.key]: next })
                          change((yaml) => setProperty(yaml, item.key, value, next))
                        }}
                      >
                        {type === 'other' && <option value="other">Outro</option>}
                        {(Object.keys(TYPES) as PropertyType[]).map((key) => (
                          <option key={key} value={key}>
                            {TYPES[key]}
                          </option>
                        ))}
                      </select>
                    </span>
                    <Name
                      name={item.key}
                      onRename={(name) => {
                        if (items.some((other) => other.key === name)) return setProblem(`Já existe uma propriedade "${name}".`), false
                        setChosen({ ...chosen, [name]: chosen[item.key] })
                        return change((yaml) => renameProperty(yaml, item.key, name))
                      }}
                    />
                    {type === 'other' ? (
                      <button className="prop-value props-raw" onClick={editAsText}>
                        Editar como texto
                      </button>
                    ) : (
                      <PropertyInput
                        item={{ ...item, type }}
                        suggest={item.key === 'tags' ? loadTags : undefined}
                        onChange={(value) => {
                          if (value === null) setChosen({ ...chosen, [item.key]: type })
                          change((yaml) => setProperty(yaml, item.key, value, type))
                        }}
                      />
                    )}
                    <IconButton label="Remover propriedade" name={`Remover ${item.key}`} onClick={() => change((yaml) => removeProperty(yaml, item.key))}>
                      <CloseIcon />
                    </IconButton>
                  </div>
                )
              })}
              {showForm ? (
                <NewProperty
                  taken={items.map((item) => item.key)}
                  onClose={closeForm}
                  onAdd={(key, type) => {
                    setChosen({ ...chosen, [key]: type })
                    if (change((yaml) => addProperty(yaml, key, type))) closeForm()
                  }}
                />
              ) : (
                <button className="props-add" onClick={() => setForm(true)}>
                  <PlusIcon /> Adicionar propriedade
                </button>
              )}
            </fieldset>
          )}
          {problem && <Problem>{problem}</Problem>}
        </div>
      )}
    </>
  )
}

function Name({ name, onRename }: { name: string; onRename(name: string): boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <input
      key={name}
      ref={input}
      className="prop-name"
      aria-label={`Nome de ${name}`}
      defaultValue={name}
      spellCheck={false}
      onKeyDown={onEnter(() => input.current!.blur())}
      onBlur={(event) => {
        const next = event.target.value.trim()
        if (next === name || !next || !onRename(next)) event.target.value = name
      }}
    />
  )
}
