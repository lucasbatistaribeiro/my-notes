// Colocar um cofre na nuvem, baixar outro e desligar, com um CouchDB de verdade. Iniciado por testar-sync.mjs.
const { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } = require('node:fs')
const { createServer, request: httpRequest } = require('node:http')
const { join } = require('node:path')
const electron = require('electron')
const { start, sleep, until } = require('./driver.cjs')
const { Couch, SyncEngine, createRemoteVault, remoteVaults } = require('../out/main/engine.js')

const server = JSON.parse(process.env.SERVIDOR)
const vault = process.env.MYNOTES_COFRE
const data = process.env.MYNOTES_DADOS
const home = join(server.base, 'casa')
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} nuvem: ${name}${ok ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
}
const names = (root) => readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !e.parentPath.includes('.mynotes') && !e.name.startsWith('.')).map((e) => e.name).sort()
const passes = (test, what, time = 10_000) => until(test, what, time).then(() => true, () => false)

async function main() {
  const admin = { url: server.url, ...server.admin }
  mkdirSync(join(vault, 'Pasta'), { recursive: true })
  mkdirSync(data, { recursive: true })
  for (let i = 0; i < 40; i++) writeFileSync(join(vault, 'Pasta', `n${i}.md`), `nota ${i}`)
  writeFileSync(join(vault, 'Nota.md'), 'começo\n')
  writeFileSync(join(data, 'pasta-dos-cofres.json'), JSON.stringify(home))
  // O teste não usa a Lixeira de verdade.
  const trashed = []
  electron.shell.trashItem = async (path) => (trashed.push(path), rmSync(path, { recursive: true }))

  // O app precisa começar antes de qualquer espera.
  const { page, run, ready, key, click, waitFor, errors } = await start()
  await ready()

  // Outro computador já tem um cofre no servidor, com uma ordem escolhida e arquivos que chegam um a um.
  const other = join(server.base, 'outro')
  mkdirSync(join(other, '.mynotes'), { recursive: true })
  mkdirSync(join(other, 'Fotos'))
  for (let i = 0; i < 60; i++) writeFileSync(join(other, 'Fotos', `f${i}.bin`), Buffer.from([0xff, i, 1, 2]))
  for (const name of ['A', 'B', 'C']) writeFileSync(join(other, `${name}.md`), name)
  const order = { '': ['C.md', 'Fotos', 'A.md', 'B.md'] }
  writeFileSync(join(other, '.mynotes/ordem.json'), JSON.stringify(order))
  const trip = await createRemoteVault(admin, server.app.user, 'Viagem')
  const engine = new SyncEngine(other, join(server.base, 'outro.db'), new Couch(`${server.url}/${trip.id}`, server.app.user, server.app.password))
  await engine.syncOnce()

  // Uma rede que o teste deixa lenta ou desliga.
  const net = { delay: 0, online: true }
  const proxy = createServer((req, res) => {
    if (!net.online) return req.socket.destroy()
    const go = () => {
      const up = httpRequest(server.url + req.url, { method: req.method, headers: req.headers }, (reply) => (res.writeHead(reply.statusCode, reply.headers), reply.pipe(res)))
      up.on('error', () => res.destroy())
      res.on('close', () => up.destroy())
      req.pipe(up)
    }
    if (net.delay && req.url.endsWith('/conteudo')) setTimeout(go, net.delay)
    else go()
  })
  await new Promise((done) => proxy.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${proxy.address().port}`

  const q = JSON.stringify
  const soon = (code, time) => passes(() => run(code), code, time)
  const photo = async (name) => {
    if (!process.env.MYNOTES_FOTOS) return
    writeFileSync(join(process.env.MYNOTES_FOTOS, `nuvem-${name}.png`), (await page.capturePage()).toPNG())
  }
  const settings = async () => {
    key(',', ['control'])
    await click('Sincronização')
    await waitFor(`document.querySelectorAll('.settings h3').length === 3`, 'seção')
  }
  const group = (title) => `[...document.querySelectorAll('.settings h3')].find((h) => h.textContent === ${q(title)}).nextElementSibling`
  const says = (title, text) => `${group(title)}.textContent.includes(${q(text)})`
  const input = (label) => `[...document.querySelectorAll('.server-form label')].find((l) => l.textContent === ${q(label)})?.closest('.setting').querySelector('input')`
  const put = async (label, value) => {
    await waitFor(input(label), label)
    await run(`(${input(label)}).focus(); (${input(label)}).select()`)
    await page.insertText(value)
    await waitFor(`(${input(label)}).value === ${q(value)}`, label)
  }
  const press = (name, label) => run(`[...document.querySelectorAll('.server-form .setting')].find((s) => s.firstElementChild.firstChild.textContent === ${q(name)}).querySelector('button').click()`)
  const listed = async () => (await run(`window.mynotes.listVaults()`)).map(({ path }) => path.split('\\').pop()).sort().join()

  // Colocar na nuvem
  await settings()
  check('sem servidor, pede para conectar', await soon(`${says('Cofre aberto', 'Conecte um servidor')} && ${says('Cofres no servidor', 'Conecte um servidor')}`))
  await put('Endereço', url)
  await put('Usuário', server.app.user)
  await put('Senha', server.app.password)
  await click('Conectar')
  check('ao conectar, mostra os cofres do servidor', await soon(says('Cofres no servidor', 'Viagem')))
  check('conectar não envia nada', (await remoteVaults(admin)).length === 1 || (await remoteVaults(admin)).every(({ name }) => name !== 'Diário'))
  await sleep(300)
  await photo('antes')
  await click('Colocar na nuvem')
  await put('Usuário administrador', server.app.user)
  await put('Senha de administrador', server.app.password)
  await click('Enviar cofre')
  check('quem não é administrador não cria', await soon(says('Cofre aberto', 'não é administrador')))
  await put('Usuário administrador', server.admin.user)
  await put('Senha de administrador', server.admin.password)
  await photo('admin')
  await click('Enviar cofre')
  check('o cofre vai para o servidor', await soon(says('Cofre aberto', 'Sincronizado')), await run(`${group('Cofre aberto')}.textContent`))
  check('e aparece na lista como deste computador', await soon(says('Cofres no servidor', 'DiárioJá está neste computador')))
  const mine = (await remoteVaults(admin)).find(({ name }) => name === 'Diário')
  const mirror = join(server.base, 'espelho')
  mkdirSync(mirror)
  const second = new SyncEngine(mirror, join(server.base, 'espelho.db'), new Couch(`${server.url}/${mine.id}`, server.app.user, server.app.password))
  await second.syncOnce()
  check('com todos os arquivos', names(mirror).join() === names(vault).join(), names(mirror).length)
  const files = readdirSync(data).filter((name) => statSync(join(data, name)).isFile())
  check('a senha de administrador não fica guardada', files.length > 2 && files.every((name) => !readFileSync(join(data, name), 'latin1').includes(server.admin.password)))

  // Baixar
  net.delay = 400
  await press('Viagem')
  check('o download mostra quantos arquivos chegaram', await soon(`/Baixando \\d+ de 6\\d arquivos/.test(${group('Cofres no servidor')}.textContent) && !!${group('Cofres no servidor')}.querySelector('.progress')`))
  await photo('baixando')
  check('enquanto baixa, ele não está na barra', (await listed()) === 'Diário', await listed())
  check('nem abre pela metade', await run(`window.mynotes.openVault(${q(join(home, 'Viagem'))}).then(() => false, () => true)`))
  await click('Cancelar')
  check('cancelar tira o que chegou', await passes(() => !existsSync(join(home, 'Viagem')) && trashed.length === 1, 'cancelar'), trashed)
  check('e oferece baixar de novo', await soon(says('Cofres no servidor', 'ViagemSó no servidor')))

  net.delay = 250
  await press('Viagem')
  await soon(`/Baixando \\d+ de/.test(${group('Cofres no servidor')}.textContent)`)
  net.online = false
  proxy.closeAllConnections()
  check('sem internet, avisa e espera', await soon(says('Cofres no servidor', 'Sem internet')), await run(`${group('Cofres no servidor')}.textContent`))
  net.online = true
  net.delay = 0
  check('depois continua até o fim', await passes(async () => (await listed()) === 'Diário,Viagem', 'baixar', 20_000), await listed())
  check('avisa que o cofre chegou', await soon(`/Viagem foi baixado/.test(document.querySelector('.toast')?.textContent)`))
  const trips = join(home, 'Viagem')
  check('com tudo igual', names(trips).join() === names(other).join(), names(trips).length)
  await run(`document.querySelector('dialog[open]').close()`)
  await run(`window.mynotes.openVault(${q(trips)})`)
  const loaded = new Promise((done) => page.once('did-finish-load', done))
  page.reload()
  await loaded
  // Ao recarregar, o app reabre sozinho o primeiro cofre. Sem esperar, ele poderia abrir por cima deste.
  await waitFor(`document.querySelector('.ribbon-vault[aria-current]')`, 'cofre reaberto')
  await run(`window.mynotes.openVault(${q(trips)})`)
  const { rev } = (await new Couch(`${server.url}/${trip.id}`, server.app.user, server.app.password).configs(['config_ordem'])).get('config_ordem')
  await sleep(1500)
  check('a ordem da árvore é a do outro computador', JSON.stringify(JSON.parse(readFileSync(join(trips, '.mynotes/ordem.json'), 'utf8'))) === q(order), readFileSync(join(trips, '.mynotes/ordem.json'), 'utf8'))
  check('e abrir não a muda no servidor', rev.startsWith('1-') && (await new Couch(`${server.url}/${trip.id}`, server.app.user, server.app.password).configs(['config_ordem'])).get('config_ordem').rev === rev, rev)
  writeFileSync(join(other, 'Nova.md'), 'de fora')
  await engine.syncOnce()
  check('aberto, ele continua recebendo', await passes(() => existsSync(join(trips, 'Nova.md')), 'receber'), (await run(`window.mynotes.cloudState()`)).vault?.name)

  // Renomear, desconectar e desligar
  await run(`window.mynotes.renameVault(${q(trips)}, 'Férias')`)
  const renamed = join(home, 'Férias')
  writeFileSync(join(other, 'Outra.md'), 'depois do nome novo')
  await engine.syncOnce()
  check('renomear o cofre mantém a sincronização, sem cópias', (await passes(() => existsSync(join(renamed, 'Outra.md')), 'renomeado')) && !names(renamed).some((name) => name.includes('conflito')), existsSync(renamed) && names(renamed))
  await run(`window.mynotes.openVault(${q(vault)})`)
  const states = () => readdirSync(join(data, 'sincronizacao')).filter((name) => name.endsWith('.db')).length
  await run(`window.mynotes.forgetServer()`)
  writeFileSync(join(vault, 'Nota.md'), 'sem servidor\n')
  await sleep(800)
  await second.syncOnce()
  const state = await run(`window.mynotes.cloudState()`)
  check('sem servidor, a sincronização fica pausada', state.vault.cloud && /Nenhum servidor/.test(state.vault.paused) && readFileSync(join(mirror, 'Nota.md'), 'utf8') === 'começo\n', state)
  await run(`window.mynotes.connectServer(${q(url)}, ${q(server.app.user)}, ${q(server.app.password)})`)
  check('conectar de novo envia o que mudou', await passes(async () => (await second.syncOnce(), readFileSync(join(mirror, 'Nota.md'), 'utf8') === 'sem servidor\n'), 'voltar'))
  const before = states()
  await run(`window.mynotes.unlinkVault()`)
  writeFileSync(join(vault, 'Nota.md'), 'só daqui\n')
  await sleep(800)
  await second.syncOnce()
  check('desligado, nada mais vai, e os dois lados continuam com os arquivos', readFileSync(join(mirror, 'Nota.md'), 'utf8') === 'sem servidor\n' && names(vault).length === names(mirror).length)
  check('e a cópia do texto guardada pelo app sai do computador', states() === before - 1, `${before} ${states()}`)
  // A pasta de um cofre apagada no Explorador, com ele aberto e sincronizando.
  await run(`window.mynotes.openVault(${q(renamed)})`)
  await passes(async () => (await run(`window.mynotes.cloudState()`)).vault?.name === 'Férias', 'aberto')
  await run(`window.mynotes.openVault(${q(vault)})`)
  rmSync(renamed, { recursive: true, maxRetries: 10, retryDelay: 200 })
  check('apagado por fora, o cofre aparece só no servidor', (await run(`window.mynotes.cloudVaults()`)).find(({ id }) => id === trip.id).here === false)
  // Com o mesmo nome do que foi apagado.
  await run(`window.mynotes.createVault('Férias')`)
  check('um cofre novo com o nome dele não herda a sincronização', (await run(`window.mynotes.cloudState()`)).vault.cloud === false, await run(`window.mynotes.cloudState()`))
  await run(`window.mynotes.openVault(${q(vault)})`)
  await run(`window.mynotes.downloadVault(${q(trip.id)})`)
  check('e ele pode ser baixado de novo', await passes(() => existsSync(trips) && names(trips).join() === names(other).join(), 'baixar de novo', 20_000), existsSync(trips) && names(trips).length)
  check('sem erros no console', errors.filter((e) => !/ERR_/.test(e)).length === 0, errors.join(' | '))
  await engine.stop()
  await second.stop()
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
