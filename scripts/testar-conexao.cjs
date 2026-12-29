// A tela que conecta o app a um servidor, com um CouchDB de verdade. Iniciado por testar-sync.mjs.
const { existsSync, readFileSync, writeFileSync } = require('node:fs')
const { createServer } = require('node:http')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const server = JSON.parse(process.env.SERVIDOR)
const saved = join(process.env.MYNOTES_DADOS, 'servidor.json')
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} conexão: ${name}${ok ? '' : ` ${detail}`}`)
}

async function main() {
  // Endereços que respondem, mas não servem.
  const asked = []
  const wrong = createServer((request, response) => {
    asked.push(request.url)
    if (request.url.startsWith('/desvio')) response.writeHead(302, { location: '/destino' }).end()
    else if (request.url.startsWith('/quebrado')) response.writeHead(502).end('<html>')
    else response.end('<html>um site qualquer</html>')
  })
  await new Promise((done) => wrong.listen(0, '127.0.0.1', done))
  // Uma porta que acabou de ser fechada.
  const closed = createServer()
  await new Promise((done) => closed.listen(0, '127.0.0.1', done))
  const off = `http://127.0.0.1:${closed.address().port}`
  await new Promise((done) => closed.close(done))
  const site = `http://127.0.0.1:${wrong.address().port}`

  const { page, run, ready, key, click, waitFor, errors } = await start()
  await ready()
  const q = JSON.stringify
  const soon = (code) => until(() => run(code), code, 8_000).then(() => true, () => false)
  const photo = async (name) => {
    if (!process.env.MYNOTES_FOTOS) return
    await sleep(400)
    writeFileSync(join(process.env.MYNOTES_FOTOS, `conexao-${name}.png`), (await page.capturePage()).toPNG())
  }
  const input = (label) => `[...document.querySelectorAll('.server-form label')].find((l) => l.textContent === ${q(label)})?.closest('.setting').querySelector('input')`
  const put = async (label, value) => {
    await run(`(${input(label)}).focus(); (${input(label)}).select()`)
    if (value) await page.insertText(value)
    else key('Delete')
    await waitFor(`(${input(label)}).value === ${q(value)}`, label)
  }
  const problem = () => run(`document.querySelector('.server-form .problem')?.textContent ?? ''`)
  const attempt = async (url, user, password) => {
    await put('Endereço', url)
    await put('Usuário', user)
    await put('Senha', password)
    await click('Conectar')
    await waitFor(`!document.querySelector('.server-form input:disabled') && (document.querySelector('.server-form .problem') || !document.querySelector('.server-form input'))`, 'resposta', 20_000)
    return problem()
  }
  const refused = async (name, expected, ...fields) => {
    const text = await attempt(...fields)
    check(name, expected.test(text) && !existsSync(saved), text)
  }

  key(',', ['control'])
  await click('Sincronização')
  await waitFor(input('Endereço'), 'formulário')
  check('o app vem sem nenhum servidor', (await run(`window.mynotes.syncServer()`)) === null && (await run(`[...document.querySelectorAll('.server-form input')].every((i) => !i.value)`)))
  await photo('vazia')

  const { user, password } = server.app
  await refused('sem HTTPS, a senha não sai', /precisa começar com https/, 'http://exemplo.com', user, password)
  await refused('senha dentro do endereço é recusada', /Tire o usuário e a senha/, 'https://a:b@exemplo.com', user, password)
  await refused('endereço que não existe', /não encontrado|Sem conexão/, 'https://servidor.invalid', user, password)
  await refused('servidor desligado', /nada respondeu/, off, user, password)
  await refused('um site que não é o servidor', /não é um servidor de sincronização/, site, user, password)
  await refused('servidor com erro', /está com problema \(erro 502\)/, `${site}/quebrado`, user, password)
  await refused('endereço que leva a outro', /leva a outro/, `${site}/desvio`, user, password)
  check('a senha não segue o desvio', !asked.includes('/destino'), asked.join(' '))
  await refused('senha errada', /recusou o usuário ou a senha/, server.url, user, 'errada')
  await photo('recusada')

  check('com os dados certos, conecta', (await attempt(` ${server.url}/ `, user, password)) === '' && (await soon(`document.querySelector('.server-form .path')?.textContent === ${q(server.url)}`)), await problem())
  check('e avisa que o servidor respondeu', await soon(`/respondeu e aceitou/.test(document.querySelector('.server-form').textContent)`))
  await photo('conectada')
  const file = readFileSync(saved, 'utf8')
  check('a senha fica criptografada no computador', !file.includes(password) && !file.includes(Buffer.from(password).toString('base64')))
  check('e não volta para a tela', !JSON.stringify(await run(`window.mynotes.syncServer()`)).includes(password) && !(await run('document.documentElement.outerHTML')).includes(password))
  await click('Testar conexão')
  check('testar usa a senha guardada', await soon(`/respondeu e aceitou/.test(document.querySelector('.server-form').textContent)`), await problem())

  await click('Mudar')
  await waitFor(input('Endereço'), 'formulário')
  check('mudar traz o endereço, mas pede a senha de novo', await run(`(${input('Endereço')}).value === ${q(server.url)} && (${input('Senha')}).value === ''`))
  const kept = await attempt(server.url, user, 'errada')
  check('uma mudança recusada mantém o que estava guardado', /recusou/.test(kept) && readFileSync(saved, 'utf8') === file, kept)
  await attempt(server.url, server.admin.user, server.admin.password)
  check('avisa quando o usuário é administrador', await soon(`/é administrador/.test(document.querySelector('.server-form').textContent)`), await problem())

  // Os dados do app copiados de outro computador.
  const other = Buffer.from(JSON.parse(file).password, 'base64')
  other[other.length - 1] ^= 1
  for (const [name, data] of [['de outro computador', other], ['cortada no meio', other.subarray(0, 8)]]) {
    writeFileSync(saved, JSON.stringify({ ...JSON.parse(file), password: data.toString('base64') }))
    await click('Sobre')
    await waitFor(`!document.querySelector('.server-form')`, 'outra seção')
    await click('Sincronização')
    check(`uma senha ${name} pede para digitar de novo`, await soon(`/não abre neste computador/.test(document.querySelector('.server-form')?.textContent)`))
  }
  await click('Desconectar')
  check('desconectar apaga tudo do computador', (await soon(`!!document.querySelector('.server-form input')`)) && !existsSync(saved))
  check('sem erros no console', errors.length === 0, errors.join(' | '))
  wrong.close()
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
