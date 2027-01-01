/** Os painéis dos lados, com a busca do painel esquerdo. Largura e o que está aberto ficam neste computador. */
import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { useSetting } from '../ui/settings'
import { size, space } from '../ui/tokens'
import { withFolder } from '../vault/search'
import { panelsThatFit, type Side } from './panel-fit'
import { RIGHT_VIEWS, rightMin, type RightView } from './RightPanel'

const onResize = (changed: () => void) => {
  window.addEventListener('resize', changed)
  return () => window.removeEventListener('resize', changed)
}
/** A janela sem a barra dos cofres, as bordas e o espaço ao lado da barra. */
const roomNow = () => window.innerWidth - size('rail-width') - 3 * space('gap-s')

export function usePanels() {
  const searchInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [leftWanted, wantLeft] = useSetting<boolean>('painel-esquerdo', true)
  const [leftWidth, saveLeftWidth] = useSetting<number>('largura-esquerda', 280)
  const [rightWanted, wantRight] = useSetting<boolean>('painel-direito', false)
  const [savedRight, saveRightWidth] = useSetting<number>('largura-direita', rightMin())
  const rightWidth = Math.max(rightMin(), savedRight)
  const [savedView, setRightView] = useSetting<string>('vista-direita', 'links')
  const rightView: RightView = savedView in RIGHT_VIEWS ? (savedView as RightView) : 'links'

  /** O último painel aberto por um pedido. */
  const [asked, setAsked] = useState<Side | null>(null)
  const fit = (left: boolean, right: boolean, asked: Side | null) =>
    panelsThatFit({ room: roomNow(), least: size('main-min'), left: left ? leftWidth + space('gap-s') : null, right: right ? rightWidth + space('gap-s') : null, asked })
  // Um texto, para o app só se desenhar de novo quando um painel abre ou fecha, e não a cada passo da janela.
  const shown = useSyncExternalStore(onResize, () => {
    const { left, right } = fit(leftWanted, rightWanted, asked)
    return `${left ? 'left' : ''} ${right ? 'right' : ''}`
  })
  const leftOpen = shown.includes('left')
  const rightOpen = shown.includes('right')

  const latest = useRef({ rightWanted, fit })
  latest.current = { rightWanted, fit }
  const setLeftOpen = useCallback(
    (open: boolean) => {
      wantLeft(open)
      setAsked(open ? 'left' : null)
      // Sem lugar para os dois, o da direita fecha de vez, para não voltar quando este fechar.
      const { rightWanted, fit } = latest.current
      if (open && rightWanted && !fit(true, true, 'left').right) wantRight(false)
    },
    [wantLeft, wantRight]
  )
  const setRightOpen = (open: boolean) => {
    wantRight(open)
    setAsked(open ? 'right' : null)
  }
  /** Ao arrastar a borda, o painel para antes de espremer o conteúdo. */
  const upTo = (width: number, now: number, other: number) => Math.min(width, Math.max(now, roomNow() - size('main-min') - space('gap-s') - other))
  const setLeftWidth = (width: number) => saveLeftWidth(upTo(width, leftWidth, rightOpen ? rightWidth + space('gap-s') : 0))
  const setRightWidth = (width: number) => saveRightWidth(upTo(width, rightWidth, leftOpen ? leftWidth + space('gap-s') : 0))

  const searchTag = useCallback(
    (tag: string) => {
      setQuery(`#${tag}`)
      setLeftOpen(true)
    },
    [setLeftOpen]
  )
  /** Os arquivos aparecem quando não há nada escrito na busca. */
  const showFiles = () => {
    setLeftOpen(true)
    setQuery('')
  }
  /** A última busca volta selecionada, para escrever por cima. */
  const openSearch = () => {
    flushSync(() => setLeftOpen(true))
    searchInput.current?.select()
  }
  const searchIn = (folder: string) => {
    setQuery(withFolder('', folder))
    setLeftOpen(true)
    searchInput.current?.focus()
  }
  const showRight = (view: RightView) => {
    setRightView(view)
    setRightOpen(true)
  }
  /** Aberto pelo app, e não por um pedido: só aparece se couber. */
  const offerRight = (view: RightView) => {
    setRightView(view)
    wantRight(true)
    setAsked(null)
  }

  return {
    searchInput,
    query,
    setQuery,
    leftOpen,
    setLeftOpen,
    leftWidth,
    setLeftWidth,
    rightOpen,
    setRightOpen,
    rightWidth,
    setRightWidth,
    rightView,
    setRightView,
    searchTag,
    showFiles,
    openSearch,
    searchIn,
    showRight,
    offerRight
  }
}
