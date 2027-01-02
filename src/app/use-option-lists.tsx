/** As listas de opções das propriedades: gravar, renomear nas páginas e a janela com a lista inteira. */
import { type RefObject, useLayoutEffect, useRef, useState } from 'react'
import type { BaseProps } from '../base/Base'
import type { EditorHandle } from '../editor/Editor'
import { OptionsDialog } from '../ui/OptionsDialog'
import { freshPages, reloadPages } from '../ui/pages-store'
import { Presence } from '../ui/Presence'
import { connectLists, showLists } from '../ui/property-lists'
import { changeNote } from '../vault/cover'
import { titleOf } from '../vault/names'
import { readProperties, setProperty } from '../vault/properties'
import { renameValue } from '../vault/property-lists'
import type { VaultSettings } from '../vault/vault-settings'
import type { FileActions } from './use-file-actions'

interface Options {
  vault: string | null
  propertyLists: VaultSettings['propertyLists']
  editor: RefObject<EditorHandle | null>
  editNote: BaseProps['editNote']
  changeSettings(changes: Partial<VaultSettings>): void
  run: FileActions['run']
  setError(message: string): void
}

/** Devolve a janela, para o app desenhar. */
export function useOptionLists({ vault, propertyLists, editor, editNote, changeSettings, run, setError }: Options) {
  const current = useRef(vault)
  useLayoutEffect(() => void (current.current = vault), [vault])
  /** Uma troca de nome por vez: a segunda parte do que a primeira deixou. */
  const renames = useRef<Promise<void>>(Promise.resolve())
  /** As páginas que receberam cada nome. O índice só as lê de novo um pouco depois. */
  const renamed = useRef({ vault, pages: new Map<string, string[]>() })
  /** Troca o nome de uma opção em todas as páginas que a usam. */
  const renameOption = async (key: string, from: string, to: string) => {
    if (renamed.current.vault !== vault) renamed.current = { vault, pages: new Map() }
    const before = renamed.current.pages
    const uses = (item: { key: string; type: string; value: unknown }) => item.key === key && item.type === 'list' && (item.value as string[]).includes(from)
    const known = await freshPages()
    const late = (before.get(`${key}\n${from}`) ?? []).filter((path) => known.has(path))
    const paths = [...new Set([...[...known.values()].filter(({ props }) => props?.some(uses)).map(({ path }) => path), ...late])]
    before.set(`${key}\n${to}`, [...(before.get(`${key}\n${to}`) ?? []), ...paths])
    const failed: string[] = []
    for (const path of paths) {
      // Outro cofre foi aberto no meio.
      if (current.current !== vault) return
      const change = (text: string) =>
        changeNote(text, (yaml) => {
          const item = readProperties(yaml)?.find(uses)
          return item ? setProperty(yaml, key, renameValue(item.value as string[], from, to), 'list') : yaml
        })
      const text = await (editor.current?.file.path === path ? editor.current.edit(change) : editNote(path, change)).catch(() => null)
      if (text === null) failed.push(path)
    }
    await reloadPages(paths)
    if (failed.length) setError(`A opção não mudou de nome em: ${failed.map(titleOf).join(', ')}.`)
  }
  useLayoutEffect(() => showLists(propertyLists), [propertyLists])
  useLayoutEffect(() => connectLists({ save: (propertyLists) => changeSettings({ propertyLists }), rename: (...change) => void (renames.current = renames.current.then(() => (current.current === vault ? run(() => renameOption(...change)) : undefined))), edit: (key) => setListing(key) }))

  /** A propriedade com a lista de opções aberta para mudar. */
  const [listing, setListing] = useState<string | null>(null)
  return <Presence>{listing !== null && <OptionsDialog name={listing} onClose={() => setListing(null)} />}</Presence>
}
