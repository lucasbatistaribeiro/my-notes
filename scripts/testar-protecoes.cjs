// O que o app mostra quando a sincronização precisa de uma escolha. Com um CouchDB de verdade, iniciado por testar-sync.mjs.
const { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')
const { Couch, SyncEngine, remoteVaults } = require('../out/main/engine.js')

const server = JSON.parse(process.env.SERVIDOR)
const vault = process.env.MYNOTES_COFRE
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} proteções: ${name}${ok ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
}
const names = (root) => readdirSync(root).filter((name) => !name.startsWith('.')).sort()
const passes = (test, what, time = 10_000) => until(test, what, time).then(() => true, () => false)
const all = Array.from({ length: 50 }, (_, i) => `n${i}.md`)

async function main() {
  mkdirSync(vault, { recursive: true })
  for (const name of all) writeFileSync(join(vault, name), `nota ${name}`)
  writeFileSync(join(vault, 'Nota.md'), 'começo\n')
  writeFileSync(join(vault, 'Outra.md'), 'começo\n')
  const { page, run, ready, click, waitFor, errors } = await start()
  await ready()
  const q = JSON.stringify
  const soon = (code) => passes(() => run(code), code)
  const photo = async (name) => {
    if (!process.env.MYNOTES_FOTOS) return
    await sleep(300)
    writeFileSync(join(process.env.MYNOTES_FOTOS, `protecoes-${name}.png`), (await page.capturePage()).toPNG())
  }
  // Um usuário só deste teste, porque a senha dele muda.
  const users = new Couch(server.url, server.admin.user, server.admin.password)
  const person = `/_users/org.couchdb.user:${server.app.user}`
  const setPassword = async (password) => {
    const { body } = await users.send('GET', person, { accept: [404] })
    await users.send('PUT', person, { body: { ...(body._rev && { _rev: body._rev }), name: server.app.user, password, roles: [], type: 'user' } })
  }
  await setPassword(server.app.password)
  const connect = (password = server.app.password) => run(`window.mynotes.connectServer(${q(server.url)}, ${q(server.app.user)}, ${q(password)})`)
  await connect()
  await run(`window.mynotes.uploadVault(${q(server.admin)})`)
  await waitFor(`document.querySelector('.sync-status')?.textContent === 'Sincronizado'`, 'sincronizar')
  const { id } = (await remoteVaults({ url: server.url, ...server.admin })).find(({ name }) => name === 'Guardado')
  mkdirSync(server.base, { recursive: true })
  const other = new SyncEngine(server.base, `${server.base}.db`, new Couch(`${server.url}/${id}`, server.app.user, server.app.password))
  await other.syncOnce()

  // Sumiço
  const settings = `document.querySelector('.settings')`
  const notice = `[...document.querySelectorAll('.notice')].some((n) => /45 arquivos sumiram/.test(n.textContent))`
  const vanish = async () => {
    for (const name of all.slice(0, 45)) unlinkSync(join(vault, name))
    return soon(notice)
  }
  check('um sumiço grande avisa na tela', await vanish())
  await photo('aviso')
  await click('Ver o que fazer')
  check('o aviso leva às opções', await soon(`/45 arquivos sumiram da pasta/.test(${settings}?.textContent)`))
  await photo('sumico')
  await click('Trazer de volta')
  check('trazer de volta recupera os arquivos', await passes(() => names(vault).length === 52, 'voltar'), names(vault).length)
  check('e o aviso some', await soon(`!/sumiram/.test(document.body.textContent) && /Sincronizado/.test(${settings}.textContent)`))
  await run(`document.querySelector('dialog[open]').close()`)
  await vanish()
  await click('Ver o que fazer')
  await click('Apagar também lá…')
  check('apagar pede confirmação', await soon(`/Apagar 45 arquivos do servidor\\?/.test(${settings}.textContent)`))
  await photo('confirmar')
  await other.syncOnce()
  check('e antes dela nada é apagado', names(server.base).length === 52)
  await click('Apagar do servidor')
  check('confirmado, apaga lá também', await passes(async () => (await other.syncOnce(), names(server.base).length === 7), 'apagar'), names(server.base).length)

  // Arquivo grande demais
  writeFileSync(join(vault, 'grande.bin'), Buffer.alloc(21 * 1024 * 1024))
  check('um arquivo de fora aparece com o motivo', (await soon(`/grande\\.binFicou de fora: passa de 20 MB/.test(${settings}.textContent)`)) && (await run(`document.querySelector('.sync-status').textContent === 'Sincronizado, 1 de fora'`)), await run(`${settings}.textContent`))
  await photo('de-fora')
  unlinkSync(join(vault, 'grande.bin'))

  // Conflitos
  await run(`window.mynotes.forgetServer()`)
  for (const name of ['Nota.md', 'Outra.md']) {
    writeFileSync(join(server.base, name), 'versão de lá\n')
    await sleep(30)
    writeFileSync(join(vault, name), 'versão daqui\n')
  }
  await other.syncOnce()
  await connect()
  const copies = () => names(vault).filter((name) => name.includes('conflito'))
  await passes(() => copies().length === 2, 'conflito')
  check('os conflitos aparecem numa lista', await soon(`/Versões em conflito/.test(${settings}.textContent) && ${settings}.textContent.split('Outra versão, de').length === 3`), copies())
  await photo('conflitos')
  const row = (name, label) => run(`[...document.querySelectorAll('.server-form .setting')].find((s) => s.firstElementChild.firstChild.textContent === ${q(name)} && /Outra versão/.test(s.textContent)).querySelectorAll('button')[${['Abrir', 'Descartar', 'Usar esta'].indexOf(label)}].click()`)
  await row('Nota', 'Usar esta')
  check('usar a outra versão troca o conteúdo', await passes(() => existsSync(join(vault, 'Nota.md')) && readFileSync(join(vault, 'Nota.md'), 'utf8') === 'versão de lá\n' && copies().length === 1, 'usar'), copies())
  const trash = (await run(`window.mynotes.listTrash()`)).map(({ path }) => path)
  check('e a que estava no lugar vai para a lixeira', trash.includes('Nota.md'), trash)
  await waitFor(`${settings}.textContent.split('Outra versão, de').length === 2`, 'lista')
  await row('Outra', 'Descartar')
  check('descartar tira só a cópia', (await passes(() => copies().length === 0, 'descartar')) && readFileSync(join(vault, 'Outra.md'), 'utf8') === 'versão daqui\n')
  check('a lista some quando acaba', await soon(`!/Versões em conflito/.test(${settings}.textContent)`))
  check('o outro computador fica igual', await passes(async () => (await other.syncOnce(), names(server.base).join() === names(vault).join() && names(vault).every((name) => readFileSync(join(vault, name), 'utf8') === readFileSync(join(server.base, name), 'utf8'))), 'igual'), [names(vault), names(server.base)])

  // Senha trocada no servidor
  await setPassword('senha-nova-de-teste')
  // O servidor ainda aceita a senha antiga por cerca de um segundo.
  const old = new Couch(`${server.url}/${id}`, server.app.user, server.app.password)
  await until(() => old.instance().then(() => false, ({ kind }) => kind === 'auth'), 'senha antiga recusada')
  writeFileSync(join(vault, 'Nota.md'), 'depois da senha\n')
  check('com a senha trocada, diz o que fazer', await soon(`/recusou o usuário ou a senha.*Clique em Mudar/.test(${settings}.textContent)`), await run(`${settings}.textContent`))
  await photo('senha')
  await connect('senha-nova-de-teste')
  check('com a senha nova, volta a sincronizar', await soon(`document.querySelector('.sync-status').textContent === 'Sincronizado'`))
  check('sem erros no console', errors.length === 0, errors.join(' | '))
  await other.stop()
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
