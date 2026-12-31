/** Carrega módulos do projeto sem abrir o app: junta tudo num arquivo só e importa. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { rolldown } from 'rolldown'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const ENTRY = 'entrada'

/**
 * modules: caminhos a partir da raiz do projeto. Numa lista, vem junto tudo o que eles exportam.
 * Num objeto, cada módulo vem com o nome dado, para dois poderem exportar o mesmo nome.
 * platform: 'node' deixa de fora os módulos do próprio Node, para o que roda no processo principal.
 */
export async function load(modules, platform) {
  const file = (path) => JSON.stringify(join(root, path).replaceAll('\\', '/'))
  const code = Array.isArray(modules)
    ? modules.map((path) => `export * from ${file(path)}`).join('\n')
    : Object.entries(modules).map(([name, path]) => `export * as ${name} from ${file(path)}`).join('\n')
  const out = mkdtempSync(join(tmpdir(), 'my-notes-teste-'))
  try {
    const bundle = await rolldown({
      input: ENTRY,
      platform,
      plugins: [{ name: 'entrada', resolveId: (id) => (id === ENTRY ? id : null), load: (id) => (id === ENTRY ? code : null) }]
    })
    await bundle.write({ file: join(out, 'modulos.mjs'), format: 'esm' })
    return await import(pathToFileURL(join(out, 'modulos.mjs')).href)
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}
