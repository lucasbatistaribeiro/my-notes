// Confere, depois de compilar, se tudo o que o processo principal pede em uso vai dentro do instalador.
// Uma dependência nova precisa entrar em files, no electron-builder.yml, ou ser embutida pelo electron.vite.config.ts.
// Sem isso, ela funciona no desenvolvimento e o app instalado não abre.
import { readdirSync, readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BUILT_IN = new Set([...builtinModules, 'electron'])

const { files } = parse(readFileSync(join(root, 'electron-builder.yml'), 'utf8'))
/** Os pacotes de que o instalador leva pelo menos um arquivo. */
const shipped = new Set(files.flatMap((entry) => /^node_modules\/((?:@[^/]+\/)?[^/*]+)\//.exec(entry)?.[1] ?? []))

const scripts = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? scripts(join(folder, entry.name)) : entry.name.endsWith('.js') ? [join(folder, entry.name)] : []))

const missing = new Map()
for (const file of [...scripts(join(root, 'out/main')), ...scripts(join(root, 'out/preload'))]) {
  for (const [, , id] of readFileSync(file, 'utf8').matchAll(/\b(?:require|import)\((["'])([^"']+)\1\)/g)) {
    if (id.startsWith('.') || id.startsWith('node:') || BUILT_IN.has(id)) continue
    const name = id.split('/').slice(0, id.startsWith('@') ? 2 : 1).join('/')
    if (!shipped.has(name)) missing.set(name, file.slice(root.length + 1).replaceAll('\\', '/'))
  }
}

if (missing.size) {
  for (const [name, file] of missing) console.error(`${file} usa "${name}", que não vai no instalador.`)
  console.error('Ponha o pacote em files, no electron-builder.yml, ou em externalizeDeps.exclude, no electron.vite.config.ts, para ele ir dentro do código.')
  process.exit(1)
}
console.log(`O instalador leva tudo o que o processo principal usa: ${[...shipped].sort().join(', ')}`)
