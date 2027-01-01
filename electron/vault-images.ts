/** As imagens do cofre, pelo endereço cofre://. O front-end não lê o disco diretamente. */
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { protocol } from 'electron'
import { resolveInVault } from './files'
import { currentVault } from './session'

const IMAGES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
}

/** Antes de o app estar pronto. */
export const allowImages = () => protocol.registerSchemesAsPrivileged([{ scheme: 'cofre', privileges: { standard: true, secure: true } }])

export function serveImages() {
  protocol.handle('cofre', async (request) => {
    try {
      const file = await resolveInVault(currentVault().root, decodeURIComponent(new URL(request.url).pathname.slice(1)))
      const type = IMAGES[extname(file).toLowerCase()]
      if (!type) return new Response(null, { status: 415 })
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': type } })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}
