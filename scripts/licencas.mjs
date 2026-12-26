// Junta em out/licencas.txt as licenças dos componentes que vão no app. Roda depois de compilar.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (folder) => JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))

/** Usado pelo pdf.js só fora do navegador. Não vai no app. */
const LEFT_OUT = ['@napi-rs/canvas']
/** Pastas de um pacote com arquivos de outros autores, que têm licença própria. */
const INSIDE = { 'pdfjs-dist': ['cmaps', 'standard_fonts', 'wasm'] }

/** Como o Node procura: na pasta de quem usa e depois nas de cima. */
function find(name, from) {
  for (let folder = from; ; folder = dirname(folder)) {
    const path = join(folder, 'node_modules', name)
    if (existsSync(join(path, 'package.json'))) return path
    if (folder === root) return null
  }
}

const found = new Map()
function walk(folder) {
  const { dependencies = {}, optionalDependencies = {} } = read(folder)
  for (const name of Object.keys({ ...dependencies, ...optionalDependencies })) {
    if (LEFT_OUT.includes(name)) continue
    const path = find(name, folder)
    if (!path) {
      if (name in optionalDependencies) continue
      throw new Error(`${name} não está instalado. Rode npm install.`)
    }
    if (found.has(path)) continue
    found.set(path, name)
    walk(path)
  }
}
walk(root)

const parts = [...found]
  .sort(([, a], [, b]) => a.localeCompare(b))
  .map(([path, name]) => {
    const { version, license } = read(path)
    const texts = [path, ...(INSIDE[name] ?? []).map((folder) => join(path, folder))].flatMap((folder) =>
      readdirSync(folder)
        .filter((file) => /^(licen[cs]e|copying|notice)/i.test(file) && !/quickjs|qcms/i.test(file))
        .map((file) => readFileSync(join(folder, file), 'utf8').trim())
    )
    return `${name} ${version} (${license})\n\n${texts.join('\n\n') || 'O pacote não traz o texto da licença.'}`
  })
parts.unshift('O app usa o Electron, com licença MIT. As licenças dele e do Chromium ficam na pasta do programa, em LICENSE.electron.txt e LICENSES.chromium.html.')
writeFileSync(join(root, 'out/licencas.txt'), parts.join(`\n\n${'-'.repeat(60)}\n\n`))
console.log(`Licenças de ${found.size} componentes em out/licencas.txt`)
