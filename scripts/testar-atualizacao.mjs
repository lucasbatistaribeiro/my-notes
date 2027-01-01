// Atualiza de verdade uma cópia de teste, com pasta e dados próprios. O app instalado não é tocado.
// Rode num terminal comum: o instalador reabre o app fora de um ambiente com AppData próprio, e os dados não seriam os mesmos.
// A primeira versão tem o nome antigo do app, mynotion, e a atualização a transforma em My Notes.
// Uso, depois de npm run build: node scripts/testar-atualizacao.mjs
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractFile } from '@electron/asar'
import { UUID } from 'builder-util-runtime'
import { parse } from 'yaml'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const base = join(root, '.tmp', `atualizacao-${process.pid}`)
const OLD = { name: 'mynotion-teste', product: 'mynotion-teste' }
const NEW = { name: 'my-notes-teste', product: 'My Notes Teste' }
/** O identificador que o instalador antigo tirava do appId. */
const guid = UUID.v5(`app.${OLD.name}`, UUID.parse('50e065bc-3134-11e6-9bab-38c9862bdaf3'))
const programs = join(process.env.LOCALAPPDATA, 'Programs')
// Quem já tinha o app continua na mesma pasta do disco.
const installed = join(programs, OLD.name)
const dataOf = ({ name }) => join(process.env.APPDATA, name)
const exeOf = ({ product }) => join(installed, `${product}.exe`)
const linkOf = ({ product }) => join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs', `${product}.lnk`)
const caches = [OLD, NEW].map(({ name }) => join(process.env.LOCALAPPDATA, `${name}-updater`))
const VERSIONS = ['1.0.0', '1.0.1', '1.0.2']
const vault = join(base, 'cofre')
for (const path of [installed, join(programs, NEW.name), dataOf(OLD), dataOf(NEW), ...caches]) if (existsSync(path)) throw new Error(`${path} já existe. Confira e apague antes de testar.`)
mkdirSync(vault, { recursive: true })
writeFileSync(join(vault, 'Nota.md'), 'antes\n')
mkdirSync(join(vault, '.mynotion'))
writeFileSync(join(vault, '.mynotion/settings.json'), '{"font": "mono"}')

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function until(test, what, timeout = 45_000) {
  for (const end = Date.now() + timeout; ; await sleep(200)) {
    const value = await Promise.resolve().then(test).catch(() => null)
    if (value) return value
    if (Date.now() > end) throw new Error(`Tempo esgotado: ${what}`)
  }
}
let failures = 0
const check = (name, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `  ${detail}`}`)
}
const exec = (file, args, options = {}) =>
  new Promise((done) => {
    let text = ''
    const child = spawn(file, args, { cwd: root, ...options })
    child.stdout.on('data', (part) => (text += part))
    child.stderr.on('data', (part) => (text += part))
    child.on('close', (code) => done({ code, text }))
  })
const version = () => JSON.parse(extractFile(join(installed, 'resources/app.asar'), 'package.json')).version
const running = async ({ product } = NEW) => (await exec('tasklist', ['/FI', `IMAGENAME eq ${product}.exe`, '/NH'])).text.includes(product)

// Servidor de versões. `offered` diz qual está no ar.
let offered = 0
const server = createServer((request, response) => {
  const file = join(base, VERSIONS[offered], basename(request.url.split('?')[0]))
  if (!existsSync(file)) return void response.writeHead(404).end()
  response.writeHead(200, { 'content-length': statSync(file).size })
  createReadStream(file).pipe(response)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const url = `http://127.0.0.1:${server.address().port}`

const builder = join(root, 'node_modules/electron-builder/cli.js')
const real = parse(readFileSync(join(root, 'electron-builder.yml'), 'utf8'))
const build = (number, index) => {
  const { name, product } = index ? NEW : OLD
  const config = {
    ...real,
    appId: `app.${name}`,
    productName: product,
    extraMetadata: { name, version: number },
    directories: { output: join(base, number) },
    // Maior, mas bem mais rápido de gerar.
    compression: 'store',
    // Nunca o identificador de verdade, que trocaria o app instalado neste computador.
    nsis: { ...real.nsis, guid: index ? guid : undefined, createDesktopShortcut: false },
    publish: { provider: 'generic', url }
  }
  const file = join(base, `${number}.json`)
  writeFileSync(file, JSON.stringify(config))
  return exec(process.execPath, [builder, '--win', '--publish', 'never', '--config', file])
}

/** Abre o app e devolve como falar com a página. */
async function open(which = NEW) {
  const data = dataOf(which)
  rmSync(join(data, 'DevToolsActivePort'), { force: true })
  spawn(exeOf(which), ['--remote-debugging-port=0'], { stdio: 'ignore', detached: true }).unref()
  const port = await until(() => readFileSync(join(data, 'DevToolsActivePort'), 'utf8').split('\n')[0], 'o app abrir')
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'), 'janela')
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((done, fail) => Object.assign(socket, { onopen: done, onerror: fail }))
  let last = 0
  const waiting = new Map()
  socket.onmessage = ({ data: raw }) => {
    const message = JSON.parse(raw)
    waiting.get(message.id)?.(message.result)
  }
  const send = (method, params) => new Promise((done) => (waiting.set(++last, done), socket.send(JSON.stringify({ id: last, method, params }))))
  const run = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value
  await until(() => run(`/lidos em/.test(((e) => e?.title + e?.textContent)(document.querySelector('.index-status')))`), 'cofre aberto')
  return { run, send }
}
const ready = (page, number) => until(() => page.run(`document.querySelector('footer .update')?.textContent.includes('${number}')`), `baixar ${number}`)

try {
  const built = await Promise.all(VERSIONS.map(build))
  const broken = built.find(({ code }) => code !== 0)
  if (broken) throw new Error(broken.text.slice(-1500))
  const setup = (number) => join(base, number, `my-notes-${number}-instalador.exe`)
  await exec(setup(VERSIONS[0]), ['/S'])
  await until(() => existsSync(exeOf(OLD)) && version() === VERSIONS[0], 'instalar')
  mkdirSync(dataOf(OLD), { recursive: true })
  writeFileSync(join(dataOf(OLD), 'cofres.json'), JSON.stringify([vault]))
  writeFileSync(join(dataOf(OLD), 'janela-oculta'), '')
  writeFileSync(join(dataOf(OLD), 'pasta-dos-cofres.json'), JSON.stringify(dirname(vault)))
  writeFileSync(join(dataOf(OLD), 'preferencias.json'), JSON.stringify({ theme: 'light' }))

  // O app procura uma vez só, 5 segundos depois de abrir: a versão nova já precisa estar no ar.
  offered = 1
  let page = await open(OLD)
  await page.run(`localStorage.setItem('zoom-paginas', '125')`)
  await ready(page, VERSIONS[1])
  check('baixa a versão nova sozinho e avisa', true)
  // Escreve e reinicia em seguida, sem esperar a gravação.
  await page.run(`[...document.querySelectorAll('.row')].find((r) => r.textContent === 'Nota').click()`)
  await until(() => page.run(`!!document.querySelector('.cm-content')`), 'nota aberta')
  await page.run(`document.querySelector('.cm-content').focus()`)
  await page.send('Input.insertText', { text: 'escrito na hora ' })
  void page.run(`document.querySelector('footer .update').click()`)
  await until(() => version() === VERSIONS[1], 'instalar pelo botão')
  check('o botão instala a versão nova', true)
  check('o texto recém-escrito foi gravado', readFileSync(join(vault, 'Nota.md'), 'utf8').includes('escrito na hora'), readFileSync(join(vault, 'Nota.md'), 'utf8'))
  check('o app abre de novo, com o nome novo', await until(() => running(), 'reabrir').catch(() => false))
  await until(() => existsSync(join(dataOf(NEW), 'cofres.json')), 'dados na pasta nova').catch(() => {})
  const data = dataOf(NEW)
  check('tema e cofres continuam', JSON.parse(readFileSync(join(data, 'preferencias.json'))).theme === 'light' && JSON.parse(readFileSync(join(data, 'cofres.json')))[0] === vault)
  check('os dados mudam de pasta, sem cópia para trás', !existsSync(dataOf(OLD)))
  check('o programa e o atalho antigos saem', !existsSync(exeOf(OLD)) && !existsSync(linkOf(OLD)) && existsSync(linkOf(NEW)) && !existsSync(join(programs, NEW.name)))
  await sleep(2_000)
  await exec('taskkill', ['/IM', `${NEW.product}.exe`])
  await until(async () => !(await running()), 'fechar')

  offered = 2
  page = await open()
  check('na versão nova, a nota abre', (await page.run(`window.mynotes.version()`)) === VERSIONS[1])
  check('o que estava guardado na tela continua', (await page.run(`localStorage.getItem('zoom-paginas')`)) === '125')
  check('as configurações do cofre também', (await page.run(`window.mynotes.vaultSettings().then((s) => s.font)`)) === 'mono' && !existsSync(join(vault, '.mynotion')))
  await ready(page, VERSIONS[2])
  void page.run(`setTimeout(() => window.close(), 50)`)
  await until(() => version() === VERSIONS[2], 'instalar ao fechar')
  await sleep(3_000)
  check('fechar o app instala, sem abrir de novo', !(await running()))
} catch (error) {
  failures++
  console.log(`FALHA ${error.stack}`)
} finally {
  for (const { product } of [OLD, NEW]) await exec('taskkill', ['/F', '/IM', `${product}.exe`])
  const uninstall = [NEW, OLD].map(({ product }) => join(installed, `Uninstall ${product}.exe`)).find((path) => existsSync(path))
  if (uninstall) {
    await exec(uninstall, ['/S'])
    await until(() => ![OLD, NEW].some((which) => existsSync(exeOf(which))), 'desinstalar').catch(() => console.log(`Não deu para desinstalar ${installed}`))
    await sleep(2_000)
  }
  server.closeAllConnections()
  server.close()
  // Tudo aqui foi criado por este teste: o começo do script recusa pastas que já existiam.
  for (const path of [dataOf(OLD), dataOf(NEW), ...caches, ...(failures ? [] : [base])]) {
    // Num terminal com AppData próprio, apagar a cópia dele revela a pasta real.
    for (let time = 0; time < 3 && existsSync(path); time++) rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  }
}
process.exit(failures ? 1 : 0)
