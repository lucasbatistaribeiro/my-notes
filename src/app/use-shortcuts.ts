/** Os atalhos que valem no app inteiro. */
import { useEffect, useRef } from 'react'
import { platform } from '../platform'
import type { Command } from '../ui/Picker'
import type { CommandTools } from './commands'
import * as tabs from './tabs'

/** 'Ctrl+Shift+T', como aparece na paleta. */
function shortcutOf(event: KeyboardEvent) {
  const names: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', '=': '+' }
  const key = names[event.key] ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key)
  // O + fica em cima do =, então pode vir com ou sem Shift.
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && key !== '+' && 'Shift', key].filter(Boolean).join('+')
}

interface Options extends Pick<CommandTools, 'isPage' | 'zoomPage' | 'navigate'> {
  /** Falso enquanto nenhum cofre está aberto. */
  active: boolean
  commands: Command[]
  openSearch(): void
}

export function useShortcuts({ active, commands, isPage, zoomPage, navigate, openSearch }: Options) {
  const onShortcut = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement
    const shortcut = shortcutOf(event)
    const zoom = /^Ctrl\+(Alt\+)?([+\-0])$/.exec(shortcut)
    if (zoom) {
      // Vale em qualquer lugar, até num diálogo. Numa página, só com Alt ele muda o app inteiro.
      event.preventDefault()
      event.stopPropagation()
      const direction = zoom[2] === '+' ? 1 : zoom[2] === '-' ? -1 : 0
      if (isPage && !zoom[1] && !target.closest('dialog')) zoomPage(direction)
      else void platform.zoomApp(direction)
      return
    }
    if (!active || target.closest('dialog, .name-input, .menu')) return
    // Na árvore e numa base, F2 renomeia o item em foco.
    if (shortcut === 'F2' && target.closest('.row, [role=gridcell]')) return
    // A barra leva à busca, menos quando se está escrevendo.
    const slash = event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey && !target.isContentEditable && !target.closest('input, textarea, select')
    const command = slash ? { run: openSearch } : commands.find((command) => command.shortcut === shortcut)
    if (!command) return
    event.preventDefault()
    event.stopPropagation()
    command.run()
  }
  const listeners = useRef({ onShortcut, navigate })
  listeners.current = { onShortcut, navigate }
  useEffect(() => {
    const key = (event: KeyboardEvent) => listeners.current.onShortcut(event)
    // Os botões laterais do mouse.
    const mouse = (event: MouseEvent) => {
      if (event.button === 3) listeners.current.navigate(tabs.goBack)
      if (event.button === 4) listeners.current.navigate(tabs.goForward)
    }
    // Antes do editor, que usa alguns desses atalhos para mover o cursor.
    window.addEventListener('keydown', key, true)
    window.addEventListener('mouseup', mouse)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('mouseup', mouse)
    }
  }, [])
}
