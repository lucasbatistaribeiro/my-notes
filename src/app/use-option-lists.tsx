/** As listas de opções das propriedades: gravar, renomear nas páginas e a janela com a lista inteira. */
import { type RefObject, useLayoutEffect, useState } from 'react'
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
  propertyLists: VaultSettings['propertyLists']
  editor: RefObject<EditorHandle | null>
  editNote: BaseProps['editNote']
  changeSettings(changes: Partial<VaultSettings>): void
  run: FileActions['run']
  setError(message: string): void
}

/** Devolve a janela, para o app desenhar. */
export function useOptionLists({ propertyLists, editor, editNote, changeSettings, run, setError }: Options) {
  /** Troca o nome de uma opção em todas as páginas que a usam. */
  const renameOption = async (key: string, from: string, to: string) => {
    const uses = (item: { key: string; type: string; value: unknown }) => item.key === key && item.type === 'list' && (item.value as string[]).includes(from)
    const paths = [...(await freshPages()).values()].filter(({ props }) => props?.some(uses)).map(({ path }) => path)
    const failed: string[] = []
    for (const path of paths) {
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
  useLayoutEffect(() => connectLists({ save: (propertyLists) => changeSettings({ propertyLists }), rename: (...change) => void run(() => renameOption(...change)), edit: (key) => setListing(key) }))

  /** A propriedade com a lista de opções aberta para mudar. */
  const [listing, setListing] = useState<string | null>(null)
  return <Presence>{listing !== null && <OptionsDialog name={listing} onClose={() => setListing(null)} />}</Presence>
}
