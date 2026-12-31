/** As visualizações da base, uma ao lado da outra. Um clique troca, outro abre o menu, e arrastar muda a ordem. */
import { ease, time } from '../ui/tokens'
import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowIcon, CardsIcon, NewBaseIcon, PlusIcon } from '../ui/icons'
import type { MenuItem, MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { NameInput } from '../ui/NameInput'
import { type BaseDoc, type Layout, LAYOUTS } from './base-doc'

const DRAG = 'application/x-mynotes-visualizacao'
const layouts = Object.keys(LAYOUTS) as Layout[]

interface Props {
  doc: BaseDoc
  at: number
  onPick(at: number): void
  showMenu(menu: MenuState): void
  /** Dentro de uma página: o nome da base, que a abre. */
  link?: { name: string; open(newTab: boolean): void }
}

export function ViewBar({ doc, at, onPick, showMenu, link }: Props) {
  const { views } = doc.data
  const [naming, setNaming] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  /** A que está sendo arrastada, e antes de qual ela vai ficar. */
  const dragged = useRef<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  /** null: ficaria onde já está. As visualizações podem ocupar mais de uma linha. */
  const slotAt = ({ clientX, clientY }: React.DragEvent) => {
    const slots = [...box.current!.querySelectorAll('[data-view]')].map((view) => view.getBoundingClientRect())
    const found = slots.findIndex(({ x, width, top, bottom }) => clientY < top || (clientY <= bottom && clientX < x + width / 2))
    const slot = found < 0 ? slots.length : found
    return slot === dragged.current || slot === dragged.current! + 1 ? null : slot
  }
  // Quando a ordem muda, também pelo menu ou ao desfazer, cada uma desliza de onde estava até o lugar novo.
  const before = useRef({ order: [] as string[], places: new Map<string, { x: number; y: number }>() })
  useLayoutEffect(() => {
    const order = views.map(({ name }) => name)
    const tabs = [...box.current!.querySelectorAll<HTMLElement>('[data-view]')]
    // offsetLeft não conta as animações que ainda estão andando.
    const places = new Map(tabs.map((tab) => [tab.title, { x: tab.offsetLeft, y: tab.offsetTop }]))
    const old = before.current
    before.current = { order, places }
    const moved = order.length === old.order.length && order.some((name, i) => name !== old.order[i]) && order.every((name) => old.order.includes(name))
    if (!moved || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const tab of tabs) {
      const [from, to] = [old.places.get(tab.title), places.get(tab.title)!]
      if (from && (from.x !== to.x || from.y !== to.y)) tab.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: 'none' }], { duration: time('fade'), easing: ease() })
    }
  })
  const nameProblem = (name: string, i: number) =>
    !name
      ? 'O nome não pode ficar vazio.'
      : /[#^[\]|]/.test(name)
        ? 'O nome não pode ter # ^ [ ] |, porque os links deixariam de funcionar.'
        : views.some((view, other) => other !== i && view.name === name)
          ? 'Já existe uma visualização com esse nome.'
          : null
  /** Mostra a que acabou de ser criada, com o nome pronto para ser escrito. */
  const start = (created: number) => {
    onPick(created)
    setNaming(created)
  }
  const remove = (i: number) => {
    doc.removeView(i)
    onPick(i < at || at === doc.data.views.length ? at - 1 : at)
  }
  const menuOf = (i: number): MenuItem[] => [
    ...layouts.map((type) => ({ label: LAYOUTS[type], checked: views[i].type === type, run: () => doc.setLayout(i, type) })),
    'line',
    ...(views[i].type === 'cards'
      ? ([
          { label: 'Imagem preenche o card', checked: !views[i].cards.contain, run: () => doc.setContain(i, false) },
          { label: 'Imagem inteira', checked: views[i].cards.contain, run: () => doc.setContain(i, true) },
          'line'
        ] as const)
      : []),
    { label: 'Renomear', run: () => setNaming(i) },
    { label: 'Duplicar', run: () => start(doc.duplicateView(i)) },
    ...(i > 0 ? [{ label: 'Mover para a esquerda', run: () => doc.moveView(i, i - 1) }] : []),
    ...(i < views.length - 1 ? [{ label: 'Mover para a direita', run: () => doc.moveView(i, i + 1) }] : []),
    ...(views.length > 1 ? (['line', { label: 'Excluir', danger: true, run: () => remove(i) }] as const) : [])
  ]
  const openMenu = (button: HTMLElement, i: number) => {
    const { left, bottom } = button.getBoundingClientRect()
    showMenu({ x: left, y: bottom + 4, items: menuOf(i) })
  }
  return (
    <div
      ref={box}
      className="base-views"
      role="group"
      aria-label="Visualizações"
      onDragOver={(event) => {
        // Outra base aberta na mesma página não recebe a visualização desta.
        if (dragged.current === null) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setDropAt(slotAt(event))
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && setDropAt(null)}
      onDrop={(event) => {
        const from = dragged.current
        if (from === null) return
        event.preventDefault()
        const slot = slotAt(event)
        setDropAt(null)
        if (slot !== null) doc.moveView(from, slot > from ? slot - 1 : slot)
      }}
    >
      {views.map(({ name, type }, i) =>
        naming === i ? (
          <NameInput
            key={i}
            name={name}
            label="Nome da visualização"
            check={(next) => nameProblem(next, i)}
            onSubmit={async (next) => {
              doc.renameView(i, next)
              return null
            }}
            onClose={() => setNaming(null)}
          />
        ) : (
          <button
            key={i}
            className={`labeled${dropAt === i ? ' drop-before' : dropAt === views.length && i === views.length - 1 ? ' drop-after' : ''}`}
            data-view
            data-aside={dropAt === null ? undefined : i < dropAt ? 'left' : 'right'}
            aria-pressed={i === at}
            title={name}
            draggable={views.length > 1 && naming === null}
            onDragStart={(event) => {
              event.dataTransfer.setData(DRAG, name)
              event.dataTransfer.effectAllowed = 'move'
              dragged.current = i
            }}
            onDragEnd={() => {
              dragged.current = null
              setDropAt(null)
            }}
            // O segundo clique de um duplo clique não abre o menu de novo.
            onClick={({ currentTarget, detail }) => {
              if (i !== at) onPick(i)
              else if (detail < 2) openMenu(currentTarget, i)
            }}
            onDoubleClick={() => setNaming(i)}
            onContextMenu={(event) => {
              event.preventDefault()
              openMenu(event.currentTarget, i)
            }}
          >
            {type === 'cards' ? <CardsIcon /> : <NewBaseIcon />}
            <span className="ellipsis">{name}</span>
          </button>
        )
      )}
      <MenuButton label="Nova visualização" showMenu={showMenu} items={() => layouts.map((type) => ({ label: LAYOUTS[type], run: () => start(doc.addView(type, views[at].columns)) }))}>
        <PlusIcon />
      </MenuButton>
      {link && (
        <button className="base-open labeled" title="Abrir a base" onClick={(event) => link.open(event.ctrlKey)}>
          <span className="ellipsis">{link.name}</span>
          <ArrowIcon />
        </button>
      )}
    </div>
  )
}
