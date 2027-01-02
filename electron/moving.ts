/** Renomear e mudar de pasta, com os links que apontavam para o lugar antigo. */
import type { MoveResult, OrganizeResult } from '../src/platform/types'
import { LinkUpdater } from '../src/vault/links'
import { isBase, isBoard, movedPath } from '../src/vault/names'
import { readText, resolveInVault, writeText } from './files'
import type { IndexerRequest, Linking } from './indexer'
import { ask, change, currentVault, openedVault, track } from './session'
import { looseAttachments, moveItem, organizedPath } from './vault-files'
import { loadSettings, saveSettings } from './vault-settings'
import { emit } from './window'

/** Um renomear por vez, do pedido ao fim. */
let moves: Promise<unknown> = Promise.resolve()

/**
 * Renomeia ou muda de pasta. A pergunta ao índice é feita antes de entrar na fila de gravações:
 * durante a indexação inicial a resposta demora, e os salvamentos não podem ficar esperando por ela.
 * Uma mudança por vez, porque a resposta só chega depois da lista de arquivos da mudança anterior, e é dessa lista que a ordem da árvore parte.
 */
export function moveInVault(from: string, to: string, before?: string | null, links = false): Promise<MoveResult> {
  const { root } = currentVault()
  const result = moves.then(async () => {
    if (openedVault()?.root !== root) throw new Error('Cofre fechado')
    await resolveInVault(root, from)
    await resolveInVault(root, to)
    const linking = from === to ? null : ((await ask({ type: 'linking', from, to })) as Linking)
    return change((root) => move(root, from, to, before, links, linking))
  })
  // O app espera por ela antes de fechar, como espera pelas gravações.
  moves = track(result)
  return result
}

/** links: corrige os links mesmo se a opção de atualizá-los estiver desligada. linking: o que o índice sabia dos links antes da mudança. */
async function move(root: string, from: string, to: string, before: string | null | undefined, links: boolean, linking: Linking | null): Promise<MoveResult> {
  await resolveInVault(root, from)
  await resolveInVault(root, to)
  const { indexer, order } = currentVault()
  if (from === to || !linking) {
    if (before !== undefined) {
      order.moved(from, to, before)
      emit({ type: 'order', order: order.entries() })
    }
    return { path: to, updated: 0, failed: [] }
  }
  const { paths, sources } = linking
  await moveItem(root, from, to)
  order.moved(from, to, before)
  const settings = await loadSettings(root)
  // As pastas escolhidas nas configurações acompanham a mudança.
  const { attachmentsFolder, newNotesFolder } = settings
  const folders = { attachmentsFolder: movedPath(attachmentsFolder, from, to), newNotesFolder: newNotesFolder && movedPath(newNotesFolder, from, to) }
  if (folders.attachmentsFolder !== attachmentsFolder || folders.newNotesFolder !== newNotesFolder) await saveSettings(root, folders).catch(() => {})
  emit({ type: 'moved', from, to })
  indexer.postMessage({ type: 'move', from, to } satisfies IndexerRequest)
  if (!settings.updateLinks && !links) return { path: to, updated: 0, failed: [] }

  const updater = new LinkUpdater(paths, from, to)
  const updated: string[] = []
  const failed: string[] = []
  const queue = [...sources]
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (let source; (source = queue.pop()) !== undefined; ) {
        const path = movedPath(source, from, to)
        try {
          if (await updateLinks(root, path, source, updater)) updated.push(path)
        } catch {
          failed.push(path)
        }
      }
    })
  )
  indexer.postMessage({ type: 'paths', paths: updated } satisfies IndexerRequest)
  // O aviso do sistema demora e pode chegar com um caminho que já mudou de novo.
  if (updated.length) emit({ type: 'changed', paths: updated })
  return { path: to, updated: updated.length, failed }
}

/** Leva para as subpastas os anexos que já existiam. Um que não puder ser movido fica onde está, e os outros seguem. */
export async function organizeAttachments(): Promise<OrganizeResult> {
  const { root } = currentVault()
  const { attachmentsFolder } = await loadSettings(root)
  const paths = await looseAttachments(root, attachmentsFolder)
  const result: OrganizeResult = { moved: 0, stayed: [], failed: [] }
  for (const [done, path] of paths.entries()) {
    // Outro cofre pode ter sido aberto no meio.
    if (openedVault()?.root !== root) break
    emit({ type: 'organizing', done, total: paths.length })
    try {
      const { failed } = await moveInVault(path, await organizedPath(root, attachmentsFolder, path), undefined, true)
      result.moved++
      result.failed = [...new Set([...result.failed, ...failed])]
    } catch {
      result.stayed.push(path)
    }
  }
  return result
}

/** source é o caminho de antes da mudança, de onde os links relativos partiam. */
async function updateLinks(root: string, path: string, source: string, updater: LinkUpdater): Promise<boolean> {
  const file = await resolveInVault(root, path)
  for (let attempt = 0; attempt < 5; attempt++) {
    const { text, hash } = await readText(file)
    updater.lost = false
    const next = isBoard(path) ? updater.canvas(text, source) : isBase(path) ? updater.base(text) : updater.note(text, source)
    const { lost } = updater
    if (next === text && !lost) return false
    // Se outro programa gravou enquanto isso, lê de novo.
    const result = next === text ? { ok: true as const, hash } : await writeText(file, next, hash)
    if (!result.ok) continue
    // Logo em seguida, e não no fim: quem está escrevendo nesta nota junta a mudança ao texto dela.
    if (next !== text) emit({ type: 'relinked', path, from: hash, to: result.hash })
    if (lost) throw new Error('Um link não tem como ser escrito no lugar novo')
    return true
  }
  throw new Error('O arquivo não para de mudar')
}
