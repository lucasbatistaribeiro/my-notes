/** Os painéis dos lados, com a busca do painel esquerdo. Largura e o que está aberto ficam neste computador. */
import { useCallback, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useSetting } from '../ui/settings'
import { withFolder } from '../vault/search'
import { RIGHT_VIEWS, rightMin, type RightView } from './RightPanel'

export function usePanels() {
  const searchInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [leftOpen, setLeftOpen] = useSetting<boolean>('painel-esquerdo', true)
  const [leftWidth, setLeftWidth] = useSetting<number>('largura-esquerda', 280)
  const [rightOpen, setRightOpen] = useSetting<boolean>('painel-direito', false)
  const [savedRight, setRightWidth] = useSetting<number>('largura-direita', rightMin())
  const rightWidth = Math.max(rightMin(), savedRight)
  const [savedView, setRightView] = useSetting<string>('vista-direita', 'links')
  const rightView: RightView = savedView in RIGHT_VIEWS ? (savedView as RightView) : 'links'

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
    showRight
  }
}
