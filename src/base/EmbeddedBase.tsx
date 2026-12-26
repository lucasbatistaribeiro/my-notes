/** Uma base dentro de uma página: ![[Nome.base]] ou ![[Nome.base#Visualização]]. */
import { useEffect, useState } from 'react'
import { platform } from '../platform'
import { Hint } from '../ui/messages'
import type { OpenFile } from '../vault/open-file'
import { BaseOrError, type BaseProps } from './Base'

interface Props extends Omit<BaseProps, 'file' | 'embed'> {
  /** O que está escrito no link. */
  target: string
  /** A página onde ela aparece. */
  page: string
  borrow(path: string): Promise<OpenFile>
  giveBack(path: string): void
  /** O que aparece já tem o tamanho certo. */
  onReady(): void
}

/** Quantas vezes cada base está na tela. O arquivo só é devolvido quando a última sai. */
const uses = new Map<string, number>()
let keys = 0

export function EmbeddedBase({ target, page, borrow, giveBack, onReady, ...props }: Props) {
  const { onError } = props
  const path = props.resolve(target)
  const at = target.indexOf('#')
  const view = at < 0 ? null : target.slice(at + 1).trim() || null
  const [open, setOpen] = useState<{ file: OpenFile; key: number } | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!path) return
    uses.set(path, (uses.get(path) ?? 0) + 1)
    const stop = platform.onVaultEvent((event) => event.type === 'changed' && event.paths.includes(path) && setVersion((version) => version + 1))
    return () => {
      stop()
      const left = uses.get(path)! - 1
      if (left) return void uses.set(path, left)
      uses.delete(path)
      giveBack(path)
    }
  }, [path, giveBack])
  useEffect(() => {
    if (!path) return setOpen(null)
    let active = true
    // É o mesmo arquivo de uma aba. Se ele mudou por fora, vem um novo.
    borrow(path).then((file) => active && setOpen((now) => (now?.file === file ? now : { file, key: keys++ })), onError)
    return () => {
      active = false
    }
  }, [path, version, borrow, onError])
  const ready = !path || open !== null
  useEffect(() => {
    if (ready) onReady()
  }, [ready, onReady])

  if (!path) return <Hint>Base não encontrada: {target}</Hint>
  return open && <BaseOrError key={open.key} {...props} file={open.file} embed={{ page, view }} />
}
