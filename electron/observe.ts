import { type FSWatcher, watch } from 'node:fs'

/** Quanto esperar para observar de novo: começa rápido e vai espaçando. */
const AGAIN = 1_000
const AGAIN_MAX = 30_000

export interface Observer {
  close(): void
}

export interface ObserverEvents {
  /** Algo mudou. Sem nome, o sistema não disse o quê. */
  change(name: string | null): void
  /** A pasta não pôde ser observada de novo na primeira tentativa. O app continua tentando. */
  lost(): void
  /** Voltou a ser observada. O que mudou enquanto isso só aparece lendo a pasta de novo. */
  back(): void
}

/**
 * Observa uma pasta e volta a observar sozinho depois de um erro.
 * O Windows para de avisar quando a pasta some por um instante, como num disco de rede ou externo. Sem isto, o app nunca mais via as mudanças de fora.
 * A primeira falha, ao abrir, é de quem chamou.
 */
export function observeFolder(root: string, on: ObserverEvents, start: typeof watch = watch, wait = AGAIN): Observer {
  let closed = false
  let timer: NodeJS.Timeout | undefined
  let watcher: FSWatcher | null = null
  const open = () => {
    const next = start(root, { recursive: true }, (_, name) => on.change(typeof name === 'string' ? name : null))
    next.on('error', () => {
      // Fechado, ele solta a pasta.
      next.close()
      if (closed || watcher !== next) return
      watcher = null
      again(0)
    })
    return next
  }
  const again = (attempt: number) => {
    timer = setTimeout(() => {
      if (closed) return
      try {
        watcher = open()
      } catch {
        if (!attempt) on.lost()
        return again(attempt + 1)
      }
      on.back()
    }, Math.min(wait * 2 ** attempt, AGAIN_MAX))
  }
  watcher = open()
  return {
    close() {
      closed = true
      clearTimeout(timer)
      watcher?.close()
    }
  }
}
