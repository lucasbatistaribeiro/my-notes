/** As visualizações da base, uma ao lado da outra. Um clique troca, e outro abre o menu. */
import { useState } from 'react'
import { ArrowIcon, CardsIcon, NewBaseIcon, PlusIcon } from '../ui/icons'
import type { MenuItem, MenuState } from '../ui/Menu'
import { MenuButton } from '../ui/MenuButton'
import { NameInput } from '../ui/NameInput'
import { type BaseDoc, type Layout, LAYOUTS } from './base-doc'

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
    { label: 'Renomear', run: () => setNaming(i) },
    { label: 'Duplicar', run: () => start(doc.duplicateView(i)) },
    ...(views.length > 1 ? (['line', { label: 'Excluir', danger: true, run: () => remove(i) }] as const) : [])
  ]
  const openMenu = (button: HTMLElement, i: number) => {
    const { left, bottom } = button.getBoundingClientRect()
    showMenu({ x: left, y: bottom + 4, items: menuOf(i) })
  }
  return (
    <div className="base-views" role="group" aria-label="Visualizações">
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
            className="labeled"
            aria-pressed={i === at}
            title={name}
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
