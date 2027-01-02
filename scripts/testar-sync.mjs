// Testes da sincronização entre "aparelhos" (pastas), com um CouchDB de verdade. Uso: npm run test:sync
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { startCouch } from './couchdb.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const { Couch, SyncEngine, createRemoteVault, mergeCanvas, mergeConfig, remoteVaults, mergeText, invalidPath } = createRequire(import.meta.url)('../out/main/engine.js')
const base = resolve(here, '../.tmp', `sync-${process.pid}-${Date.now()}`)
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 2000)}`}`)
}

// Fica entre o aparelho e o servidor, para simular a rede.
async function network(target) {
  const net = { online: true, dropReplies: 0, pattern: null, slow: null, hang: null }
  const server = createServer((req, res) => {
    if (!net.online) return req.socket.destroy()
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', async () => {
      const what = `${req.method} ${req.url}`
      if (net.hang?.test(what)) return
      if (net.slow?.pattern.test(what)) await new Promise((done) => setTimeout(done, net.slow.ms))
      const up = httpRequest(target + req.url, { method: req.method, headers: req.headers }, (reply) => {
        // O servidor já gravou, mas a resposta não volta.
        if (net.dropReplies > 0 && net.pattern.test(`${req.method} ${req.url}`)) {
          net.dropReplies--
          return res.destroy()
        }
        res.writeHead(reply.statusCode, reply.headers)
        reply.pipe(res)
      })
      up.on('error', () => res.destroy())
      res.on('close', () => up.destroy())
      up.end(Buffer.concat(chunks))
    })
  })
  // Senão, o Node fecha as conexões paradas, e uma pausa longa da máquina parece uma queda de rede.
  server.keepAliveTimeout = 0
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  net.url = `http://127.0.0.1:${server.address().port}`
  net.close = () => (server.closeAllConnections(), server.close())
  return net
}

const couch = await startCouch()
const nets = []
const engines = new Set()

class Device {
  constructor(name, vault, url, couchVault) {
    this.name = name
    this.root = join(base, vault, name)
    this.state = join(base, vault, `${name}.db`)
    this.url = `${url}/${couchVault}`
    mkdirSync(this.root, { recursive: true })
    this.connect()
  }
  connect() {
    this.engine = new SyncEngine(this.root, this.state, new Couch(this.url, couch.app.user, couch.app.password))
    engines.add(this)
  }
  sync(options) {
    return this.engine.syncOnce(options)
  }
  path(name) {
    return join(this.root, name)
  }
  write(name, data, age = 0) {
    mkdirSync(dirname(this.path(name)), { recursive: true })
    writeFileSync(this.path(name), data)
    if (age) utimesSync(this.path(name), new Date(), new Date(Date.now() - age))
  }
  read(name) {
    return existsSync(this.path(name)) ? readFileSync(this.path(name), 'utf8') : null
  }
  rename(from, to) {
    mkdirSync(dirname(this.path(to)), { recursive: true })
    renameSync(this.path(from), this.path(to))
  }
  remove(name) {
    unlinkSync(this.path(name))
  }
  files() {
    const all = {}
    for (const entry of readdirSync(this.root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue
      const full = join(entry.parentPath, entry.name)
      const name = full.slice(this.root.length + 1).replaceAll('\\', '/')
      if (!name.startsWith('.')) all[name] = readFileSync(full, 'latin1')
    }
    return all
  }
  names() {
    return Object.keys(this.files()).sort()
  }
}

const until = async (test, limit = 8000) => {
  const from = performance.now()
  while (!test()) {
    if (performance.now() - from > limit) return Infinity
    await new Promise((done) => setTimeout(done, 5))
  }
  return performance.now() - from
}

let count = 0
/** Um cofre novo com aparelhos ligados cada um por sua própria rede. */
async function vault(names = ['pc', 'celular']) {
  const couchVault = await couch.createVault()
  const folder = `cofre-${++count}`
  const devices = []
  for (const name of names) {
    const net = await network(couch.url)
    nets.push(net)
    const device = new Device(name, folder, net.url, couchVault)
    device.net = net
    device.vault = couchVault
    devices.push(device)
  }
  return devices
}
const equal = (a, b) => {
  const [x, y] = [a.files(), b.files()]
  const names = new Set([...Object.keys(x), ...Object.keys(y)])
  return [...names].filter((name) => x[name] !== y[name])
}
/** Sincroniza até ninguém ter mais nada a enviar ou receber. */
async function settle(devices, options) {
  for (let turn = 0; turn < 12; turn++) {
    let work = 0
    for (const device of devices) {
      const { sent, received } = await device.sync(options)
      work += sent + received
    }
    if (!work) return true
  }
  return false
}
const sameEverywhere = async (name, devices, detail) => {
  const quiet = await settle(devices)
  const different = devices.slice(1).flatMap((d) => equal(devices[0], d))
  check(name, quiet && !different.length && (detail?.() ?? true), { quiet, different, files: devices.map((d) => d.names()) })
}
const fails = (promise) => promise.then(() => null, (error) => error.kind ?? String(error))

const tests = {
  async 'ida e volta'() {
    const [pc, cel] = await vault()
    const bom = '\uFEFF# Título\r\n\r\nação  \r\nsó LF\n'
    pc.write('Nota.md', bom)
    pc.write('Pasta/Sub/Outra.md', 'texto')
    pc.write('Vazia.md', '')
    pc.write('Quadro.canvas', '{"nodes":[],"edges":[]}')
    pc.write('Imagem.png', randomBytes(200_000))
    pc.write('Latin1.md', Buffer.from([0x6e, 0xe3, 0x6f]))
    pc.write('Zeros.md', 'a\0b')
    pc.write('Grande.md', 'linha de texto\n'.repeat(700_000))
    pc.write('.obsidian/app.json', '{}')
    await pc.sync()
    await cel.sync()
    check('os arquivos chegam iguais, byte a byte', !equal(pc, cel).length && cel.names().length === 8, equal(pc, cel))
    check('pastas com ponto não sincronizam', !existsSync(cel.path('.obsidian')))
    cel.write('Nota.md', `${bom}do celular\n`)
    await cel.sync()
    await pc.sync()
    check('a edição volta para o primeiro aparelho', pc.read('Nota.md') === `${bom}do celular\n`)
    const quiet = [await pc.sync(), await cel.sync(), await pc.sync()]
    check('sem mudanças, nada é reenviado', quiet.every((r) => r.sent + r.received === 0), quiet)
    pc.rename('Pasta/Sub/Outra.md', 'Movida/Nome novo.md')
    pc.rename('Nota.md', 'nota.md')
    pc.remove('Vazia.md')
    const report = await pc.sync()
    await cel.sync()
    check('renomear, mover e apagar chegam ao outro', !equal(pc, cel).length && report.sent === 3, { report, files: cel.names() })
    const { rows } = await couch.request('GET', `/${pc.vault}/_all_docs`)
    check('renomear não cria outro documento', rows.filter((r) => r.id.startsWith('file_')).length === 7, rows.length)
    const trash = readdirSync(cel.path('.mynotes/trash'), { recursive: true })
    check('o que foi apagado no outro vai para a lixeira', trash.some((f) => f.endsWith('Vazia.md')), trash)
    check('não sobra arquivo temporário', ![pc, cel].some((d) => readdirSync(d.root, { recursive: true }).some((f) => f.endsWith('.tmp'))))
  },

  async 'limites'() {
    const [pc, cel] = await vault()
    pc.write('Vinte.bin', randomBytes(20 * 1024 * 1024))
    pc.write('Demais.bin', Buffer.alloc(20 * 1024 * 1024 + 1))
    const report = await pc.sync()
    await cel.sync()
    check('um arquivo de 20 MB sincroniza', cel.names().join() === 'Vinte.bin' && statSync(cel.path('Vinte.bin')).size === 20 * 1024 * 1024 && equal(pc, cel).join() === 'Demais.bin', cel.names())
    check('acima de 20 MB fica no aparelho, com aviso', report.problems.some((p) => p.path === 'Demais.bin'), report)
    const hostile = ['../fora.md', '/fora.md', 'C:/fora.md', 'a/../../fora.md', '.obsidian/x.md', 'nota.md:oculto', 'con.md', 'fim .', 'a\\b.md']
    check('caminhos perigosos são reconhecidos', hostile.every(invalidPath) && !invalidPath('Pasta/Ação (1).md'))
    const docs = hostile.map((path, i) => ({ _id: `file_ruim${i}`, path, kind: 'text', content: 'x', hash: '11f6ad8ec52a2984abaafd7c3b516503785c2072', size: 1, mtime: 1 }))
    await couch.request('POST', `/${pc.vault}/_bulk_docs`, { docs })
    const received = await cel.sync()
    check('o servidor não consegue gravar fora do cofre', received.problems.length === hostile.length && cel.names().length === 1 && !existsSync(join(cel.root, '../fora.md')), received)
  },

  async 'sem internet'() {
    const [pc, cel] = await vault()
    pc.write('A.md', 'a\n')
    pc.write('Apagar.md', 'x\n')
    pc.write('Mover.md', 'm\n')
    await pc.sync()
    await cel.sync()
    pc.net.online = false
    pc.write('A.md', 'a\nsem internet\n')
    pc.write('Nova.md', 'criada sem internet\n')
    pc.remove('Apagar.md')
    pc.rename('Mover.md', 'Movida.md')
    check('sem internet, o erro é reconhecido', (await fails(pc.sync())) === 'offline')
    check('sem internet, a pasta não muda', pc.names().join() === 'A.md,Movida.md,Nova.md' && pc.read('A.md') === 'a\nsem internet\n')
    // O app fecha e abre de novo.
    await pc.engine.stop()
    pc.connect()
    cel.write('Do celular.md', 'c\n')
    await cel.sync()
    pc.net.online = true
    await sameEverywhere('ao voltar, tudo é enviado e recebido', [pc, cel], () => cel.names().join() === 'A.md,Do celular.md,Movida.md,Nova.md' && cel.read('A.md') === 'a\nsem internet\n')
  },

  async 'resposta perdida'() {
    const [pc, cel] = await vault()
    const lose = async (text) => {
      Object.assign(pc.net, { dropReplies: 1, pattern: /_bulk_docs|PUT .*file_/ })
      const error = await fails(pc.sync())
      check(`${text}: o envio falha no aparelho`, error === 'offline' && pc.net.dropReplies === 0, error)
    }
    pc.write('Nota.md', 'um\n')
    pc.write('Foto.png', randomBytes(5000))
    await lose('criar')
    await sameEverywhere('criar: nada se repete', [pc, cel], () => cel.names().join() === 'Foto.png,Nota.md')
    pc.write('Nota.md', 'um dois\n')
    await lose('editar')
    pc.write('Nota.md', 'um dois três\n')
    await sameEverywhere('editar de novo no mesmo trecho não cria conflito', [pc, cel], () => cel.names().length === 2 && cel.read('Nota.md') === 'um dois três\n')
    pc.remove('Nota.md')
    await lose('apagar')
    await sameEverywhere('apagar: continua apagado', [pc, cel], () => cel.names().join() === 'Foto.png')
  },

  async 'conflitos'() {
    const [pc, cel] = await vault()
    const canvas = (nodes, edges = []) => JSON.stringify({ nodes, edges })
    const node = (id, extra) => ({ id, type: 'text', text: id, x: 0, y: 0, width: 1, height: 1, ...extra })
    const start = {
      'Junta.md': 'um\ndois\ntrês\nquatro\ncinco\n',
      'Choque.md': 'original\n',
      'Q.canvas': canvas([node('a'), node('b'), node('c')], [{ id: 'e', fromNode: 'a', toNode: 'c' }]),
      'Q2.canvas': canvas([node('a')]),
      'Editada.md': 'e\n',
      'Editada2.md': 'e2\n',
      'Dois nomes.md': 'nomes\n',
      'Move e edita.md': 'primeira\n',
      'Foto.png': 'foto'
    }
    for (const [name, text] of Object.entries(start)) pc.write(name, text)
    await pc.sync()
    await cel.sync()

    pc.write('Junta.md', 'UM\ndois\ntrês\nquatro\ncinco\n')
    cel.write('Junta.md', 'um\ndois\ntrês\nquatro\nCINCO\n')
    pc.write('Choque.md', 'do pc\n', 60_000)
    cel.write('Choque.md', 'do celular\n')
    pc.write('Q.canvas', canvas([node('a', { x: 50 }), node('b'), node('novo pc')]))
    cel.write('Q.canvas', canvas([node('a', { text: 'texto novo' }), node('b'), node('c'), node('novo cel')], [{ id: 'e', fromNode: 'a', toNode: 'c' }]))
    pc.write('Q2.canvas', canvas([node('a', { text: 'cartão do pc' })]))
    cel.write('Q2.canvas', canvas([node('a', { text: 'cartão do celular' })]), 60_000)
    pc.remove('Editada.md')
    cel.write('Editada.md', 'e editada\n')
    cel.remove('Editada2.md')
    pc.write('Editada2.md', 'e2 editada\n')
    pc.rename('Dois nomes.md', 'Nome do pc.md')
    cel.rename('Dois nomes.md', 'Nome do celular.md')
    pc.rename('Move e edita.md', 'Pasta/Movida.md')
    cel.write('Move e edita.md', 'primeira\nsegunda\n')
    pc.write('Foto.png', 'foto pc', 60_000)
    cel.write('Foto.png', 'foto celular')
    pc.write('Mesmo nome.md', 'nova no pc\n')
    cel.write('Mesmo nome.md', 'nova no celular\n')
    pc.write('Igual.md', 'igual\n')
    cel.write('Igual.md', 'igual\n')

    const [, second] = [await pc.sync(), await cel.sync()]
    await sameEverywhere('os aparelhos terminam iguais', [pc, cel])
    const names = pc.names()
    const all = names.map((name) => pc.read(name))
    const copies = names.filter((name) => name.includes('(conflito'))
    check('trechos diferentes são juntados', pc.read('Junta.md') === 'UM\ndois\ntrês\nquatro\nCINCO\n', pc.read('Junta.md'))
    check('mesmo trecho: fica a mais recente e a outra vira cópia', pc.read('Choque.md') === 'do celular\n' && copies.some((n) => n.startsWith('Choque') && pc.read(n) === 'do pc\n'), names)
    const q = JSON.parse(pc.read('Q.canvas'))
    const a = q.nodes.find((n) => n.id === 'a')
    check('canvas é juntado por cartão e campo', a.x === 50 && a.text === 'texto novo' && q.nodes.map((n) => n.id).sort().join() === 'a,b,novo cel,novo pc' && !q.edges.length && !copies.some((n) => n.startsWith('Q (')), q)
    check('canvas: o texto que perdeu fica numa cópia', all.filter((t) => t.includes('cartão do pc')).length === 1 && all.filter((t) => t.includes('cartão do celular')).length === 1 && pc.read('Q2.canvas').includes('cartão do pc'), names)
    check('apagado num lado e editado no outro: volta', pc.read('Editada.md') === 'e editada\n' && pc.read('Editada2.md') === 'e2 editada\n', names)
    check('renomeado nos dois lados: fica um só', all.filter((t) => t === 'nomes\n').length === 1, names)
    check('movido num lado e editado no outro: vale tudo', pc.read('Pasta/Movida.md') === 'primeira\nsegunda\n' && !names.includes('Move e edita.md'), names)
    check('imagem: a outra versão vira cópia', pc.read('Foto.png') === 'foto celular' && all.includes('foto pc'), names)
    check('dois arquivos novos com o mesmo nome são mantidos', all.includes('nova no pc\n') && all.includes('nova no celular\n') && names.includes('Mesmo nome.md'), names)
    check('dois arquivos novos e iguais viram um', all.filter((t) => t === 'igual\n').length === 1, names)
    check('as cópias aparecem no relatório', second.copies.length === 3 && copies.length === 4, { report: second.copies, copies })
  },

  async 'conflito numa cópia de conflito'() {
    const [pc, cel] = await vault()
    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const name = `Nota (conflito ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}).md`
    pc.write(name, 'original\n')
    await pc.sync()
    await cel.sync()
    pc.write(name, 'do pc\n')
    cel.write(name, 'do celular\n')
    utimesSync(cel.path(name), now, now)
    utimesSync(pc.path(name), now, new Date(now.getTime() + 5))
    await pc.sync()
    await sameEverywhere('conflito numa cópia de conflito não perde texto', [cel, pc], () => ['do pc\n', 'do celular\n'].every((t) => cel.names().some((n) => cel.read(n) === t)))
  },

  async 'troca de nomes'() {
    const [pc, cel] = await vault()
    pc.write('A.md', 'conteúdo a\n')
    pc.write('B.md', 'b\n')
    pc.write('C.md', 'conteúdo c maior\n')
    await pc.sync()
    await cel.sync()
    // Cada passo é enviado, mas o outro aparelho só vê o resultado.
    pc.rename('A.md', 'tmp.md')
    await pc.sync()
    pc.rename('B.md', 'A.md')
    await pc.sync()
    pc.rename('tmp.md', 'B.md')
    await pc.sync()
    await sameEverywhere('trocar os nomes de duas notas não cria cópias', [cel, pc], () => cel.names().join() === 'A.md,B.md,C.md' && cel.read('A.md') === 'b\n')
  },

  async 'arquivos parecidos'() {
    const [pc, cel] = await vault()
    // Mesmo tamanho e mesma data, como em arquivos gravados no mesmo instante.
    const date = new Date(Date.now() - 60_000)
    for (const name of ['A.md', 'B.md']) {
      pc.write(name, `texto ${name[0]}\n`)
      utimesSync(pc.path(name), date, date)
    }
    await settle([pc, cel])
    pc.rename('A.md', 'C.md')
    pc.rename('B.md', 'A.md')
    await sameEverywhere('trocar nomes entre arquivos com o mesmo tamanho e a mesma data', [pc, cel], () => {
      const files = cel.files()
      return files['A.md'] === 'texto B\n' && files['C.md'] === 'texto A\n' && !files['B.md']
    })
  },

  async 'cópias com o mesmo nome'() {
    const [pc, cel] = await vault()
    const date = new Date(2026, 0, 2, 3, 4)
    for (let n = 0; n < 8; n++) {
      pc.write(`Nota ${n}.md`, 'do pc\n')
      pc.write(`Nota ${n} (conflito 2026-01-02 0304).md`, `cópia ${n}\n`)
      cel.write(`Nota ${n}.md`, `do celular ${n}\n`)
      utimesSync(cel.path(`Nota ${n}.md`), date, date)
    }
    // Se um arquivo muda de nome durante a gravação de outro, os dois podem escolher o mesmo lugar.
    let writing = 0
    let crossed = 0
    const { replace, moveFile } = Object.getPrototypeOf(cel.engine)
    cel.engine.replace = async function (...args) {
      writing++
      await replace.apply(this, args).finally(() => writing--)
    }
    cel.engine.moveFile = async function (...args) {
      if (writing) crossed++
      await moveFile.apply(this, args)
    }
    await sameEverywhere('uma cópia de conflito não é gravada por cima de outra que está chegando', [pc, cel], () => {
      const texts = Object.values(cel.files())
      return !crossed && texts.length === 24 && new Set(texts).size === 17
    })
  },

  async 'apagado durante o envio'() {
    const [pc, cel] = await vault()
    pc.write('Nota.md', 'um\n')
    pc.write('Outra.md', 'outra\n')
    await settle([pc, cel])
    pc.write('Nota.md', 'um\neditado aqui\n')
    cel.remove('Nota.md')
    // O outro aparelho apaga depois de este receber as mudanças e antes de enviar as dele.
    const push = pc.engine.push.bind(pc.engine)
    pc.engine.push = async (...args) => {
      pc.engine.push = push
      await cel.sync()
      return push(...args)
    }
    await sameEverywhere('apagar em um durante o envio do outro não perde a edição', [pc, cel], () => cel.read('Nota.md') === 'um\neditado aqui\n')
  },

  async 'proteções do motor'() {
    const [pc, cel] = await vault()
    for (let i = 0; i < 30; i++) pc.write(`${i}.md`, `nota ${i}\n`)
    await pc.sync()
    await cel.sync()
    for (let i = 0; i < 30; i++) pc.remove(`${i}.md`)
    check('sumiço de quase tudo não apaga o servidor', (await fails(pc.sync())) === 'mass-delete')
    await cel.sync()
    check('o outro aparelho continua com tudo', cel.names().length === 30)
    await pc.sync({ allowMassDelete: true })
    await cel.sync()
    check('com confirmação, apaga e guarda na lixeira', cel.names().length === 0 && readdirSync(cel.path('.mynotes/trash')).filter((f) => !f.endsWith('.json')).length === 30)

    pc.write('Fica.md', 'fica\n')
    await pc.sync()
    await cel.sync()
    renameSync(cel.root, `${cel.root}-fora`)
    check('pasta do cofre ausente não apaga nada', (await fails(cel.sync())) === 'vault')
    renameSync(`${cel.root}-fora`, cel.root)

    await couch.request('DELETE', `/${pc.vault}`)
    await couch.request('PUT', `/${pc.vault}`)
    await couch.request('PUT', `/${pc.vault}/_security`, { admins: { names: [], roles: [] }, members: { names: [couch.app.user], roles: [] } })
    await sameEverywhere('se o banco for recriado, os aparelhos enviam tudo de novo', [pc, cel], () => pc.names().join() === 'Fica.md')

    const wrong = new SyncEngine(pc.root, `${pc.state}-2`, new Couch(pc.url, couch.app.user, 'errada'))
    check('senha errada é reconhecida', (await fails(wrong.syncOnce())) === 'auth')
    await wrong.stop()
    let refused = false
    try {
      new Couch('http://exemplo.com/vault_x', 'a', 'b')
    } catch {
      refused = true
    }
    check('servidor sem HTTPS é recusado', refused)
  },

  async 'tempo real'() {
    const [pc, cel] = await vault()
    const state = {}
    for (const device of [pc, cel]) {
      await device.engine.stop()
      device.engine = new SyncEngine(device.root, device.state, new Couch(device.url, couch.app.user, couch.app.password), (s) => (state[device.name] = s.state))
      void device.engine.start()
    }
    await until(() => state.pc === 'synced' && state.celular === 'synced')
    const times = []
    for (let i = 0; i < 20; i++) {
      pc.write('Viva.md', `versão ${i}\n`)
      pc.engine.poke()
      times.push(await until(() => cel.read('Viva.md') === `versão ${i}\n`))
    }
    times.sort((a, b) => a - b)
    check('uma mudança chega sozinha ao outro aparelho', times.at(-1) < 5000, times)
    console.log(`      do aviso até o outro aparelho, no mesmo PC: mediana ${Math.round(times[10])} ms, pior ${Math.round(times.at(-1))} ms`)
    cel.net.online = false
    pc.write('Viva.md', 'durante a queda\n')
    pc.engine.poke()
    cel.engine.poke()
    await until(() => state.celular === 'offline')
    check('a queda aparece no estado', state.celular === 'offline', state)
    cel.net.online = true
    const back = await until(() => cel.read('Viva.md') === 'durante a queda\n', 20_000)
    check('volta sozinho depois da queda', back < 20_000, String(back))
  },

  async 'queda do app'() {
    const [pc, cel] = await vault()
    const total = 150
    for (let i = 0; i < total; i++) pc.write(`${i % 5}/Nota ${i}.md`, `nota ${i}\n`)
    // Um processo de verdade, encerrado à força em momentos diferentes.
    let killed = 0
    const crash = async (device) => {
      await device.engine.stop()
      for (const ms of [140, 160, 180, 200, 220, 240, 270, 300]) {
        const code = "const { SyncEngine, Couch } = require(process.argv[1]); new SyncEngine(process.argv[2], process.argv[3], new Couch(process.argv[4], process.argv[5], process.argv[6])).syncOnce().then(() => process.exit(0), () => process.exit(1))"
        const child = spawn(process.execPath, ['-e', code, join(here, '../out/main/engine.js'), device.root, device.state, device.url, couch.app.user, couch.app.password], { stdio: 'ignore' })
        const timer = setTimeout(() => child.kill('SIGKILL'), ms)
        const result = await new Promise((done) => child.on('exit', done))
        clearTimeout(timer)
        if (result === null || child.killed) killed++
      }
      device.connect()
    }
    await crash(pc)
    await pc.sync()
    await crash(cel)
    for (let i = 0; i < total; i += 3) pc.write(`${i % 5}/Nota ${i}.md`, `nota ${i}\neditada\n`)
    for (let i = 1; i < total; i += 3) pc.rename(`${i % 5}/Nota ${i}.md`, `Movidas/Nota ${i}.md`)
    await crash(pc)
    await pc.sync()
    await crash(cel)
    const temps = () => [pc, cel].flatMap((d) => readdirSync(d.root, { recursive: true }).filter((f) => f.endsWith('.tmp')).map((f) => d.path(f)))
    const left = temps()
    // Como se um minuto tivesse passado.
    for (const file of left) utimesSync(file, new Date(), new Date(Date.now() - 61_000))
    await sameEverywhere('encerrar o processo no meio não perde nem repete nada', [pc, cel], () => killed > 0 && cel.names().length === total && !cel.names().some((n) => n.includes('conflito')))
    check('os temporários que sobraram são limpos', temps().length === 0, temps())
    console.log(`      ${left.length} temporários, ${killed} de 32 execuções encerradas no meio`)
  },

  /** A queda acontece logo antes ou logo depois de um arquivo trocar de lugar no disco, quando o estado ainda não foi gravado. */
  async 'queda ao receber'() {
    const crash = async (device, { file = '.', nth = 1, moment = 'depois' }) => {
      await device.engine.stop()
      const code = `
        const fs = require('node:fs/promises')
        const [engine, root, state, url, user, password, file, nth, moment] = process.argv.slice(1)
        const rename = fs.rename
        let left = Number(nth)
        fs.rename = async (from, to) => {
          const last = new RegExp(file).test(to.slice(root.length)) && --left === 0
          if (last && moment === 'antes') process.kill(process.pid, 'SIGKILL')
          await rename(from, to)
          if (last) process.kill(process.pid, 'SIGKILL')
        }
        const { SyncEngine, Couch } = require(engine)
        new SyncEngine(root, state, new Couch(url, user, password)).syncOnce().then(() => process.exit(0), () => process.exit(2))`
      const args = [join(here, '../out/main/engine.js'), device.root, device.state, device.url, couch.app.user, couch.app.password, file, String(nth), moment]
      const child = spawn(process.execPath, ['-e', code, ...args], { stdio: 'ignore', windowsHide: true })
      const exit = await new Promise((done) => child.on('exit', done))
      device.connect()
      if (exit === 2) throw new Error('a sincronização falhou em vez de cair')
      return exit !== 0
    }
    /** Os dois aparelhos com a mesma nota. */
    const shared = async (text) => {
      const [pc, cel] = await vault()
      pc.write('Nota.md', text)
      await settle([pc, cel])
      return [pc, cel]
    }
    const only = (device, name, text) => device.names().join() === name && device.read(name) === text

    const cases = [
      async () => {
        const [pc, cel] = await vault()
        pc.write('Nota.md', 'primeira\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'Nota' })
        pc.write('Nota.md', 'segunda\n')
        await pc.sync()
        await sameEverywhere('nota nova: a queda ao receber não cria cópia', [cel, pc], () => fell && only(cel, 'Nota.md', 'segunda\n'))
      },
      async () => {
        const [pc, cel] = await shared('primeira\n')
        pc.write('Nota.md', 'segunda\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'Nota' })
        pc.write('Nota.md', 'terceira\n')
        await pc.sync()
        await sameEverywhere('nota editada: a queda ao receber não cria cópia', [cel, pc], () => fell && only(cel, 'Nota.md', 'terceira\n'))
      },
      async () => {
        const [pc, cel] = await shared('primeira\n')
        pc.write('Nota.md', 'segunda\n')
        await pc.sync()
        pc.rename('Nota.md', 'Pasta/Outra.md')
        await pc.sync()
        const fell = await crash(cel, { file: 'Outra' })
        pc.write('Pasta/Outra.md', 'terceira\n')
        await pc.sync()
        await sameEverywhere('nota editada e movida: a queda ao receber não cria cópia', [cel, pc], () => fell && only(cel, 'Pasta/Outra.md', 'terceira\n'))
        const { rows } = await couch.request('GET', `/${pc.vault}/_all_docs`)
        check('nota editada e movida: continua sendo o mesmo documento', rows.filter((r) => r.id.startsWith('file_')).length === 1, rows)
      },
      async () => {
        const [pc, cel] = await shared('a\nb\nc\nd\ne\n')
        cel.write('Nota.md', 'a\nb\nc\nd\ncelular\n')
        pc.write('Nota.md', 'pc 1\nb\nc\nd\ne\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'Nota' })
        pc.write('Nota.md', 'pc 2\nb\nc\nd\ne\n')
        await pc.sync()
        await sameEverywhere('notas juntadas: a queda não cria cópia nem perde a edição', [cel, pc], () => fell && only(cel, 'Nota.md', 'pc 2\nb\nc\nd\ncelular\n'))
      },
      async () => {
        const [pc, cel] = await shared('primeira\n')
        // Com outra nota, não é o cofre inteiro que some, e o app não pergunta.
        pc.write('Fica.md', 'fica\n')
        await settle([pc, cel])
        cel.remove('Nota.md')
        pc.write('Nota.md', 'segunda\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'Nota' })
        pc.write('Nota.md', 'terceira\n')
        await pc.sync()
        await sameEverywhere('apagada aqui e editada lá: a queda ao receber não cria cópia', [cel, pc], () => fell && cel.names().join() === 'Fica.md,Nota.md' && cel.read('Nota.md') === 'terceira\n')
      },
      async () => {
        const [pc, cel] = await vault()
        pc.write('Nota.md', 'primeira\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'Nota' })
        pc.remove('Nota.md')
        await pc.sync({ allowMassDelete: 1 })
        await sameEverywhere('nota apagada no outro depois da queda não volta', [cel, pc], () => fell && !cel.names().length)
      },
      // Daqui para baixo, há texto dos dois lados. Uma cópia a mais é aceita, mas nada pode sumir.
      async () => {
        const [pc, cel] = await vault()
        pc.write('Nota.md', 'primeira\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'Nota' })
        cel.write('Nota.md', 'primeira\ndo celular\n')
        pc.write('Nota.md', 'primeira\ndo pc\n')
        await pc.sync()
        const kept = () => ['do celular', 'do pc'].every((text) => Object.values(cel.files()).some((data) => data.includes(text)))
        await sameEverywhere('nota nova editada nos dois depois da queda: nenhum texto some', [cel, pc], () => fell && kept())
      },
      async () => {
        const [pc, cel] = await shared('primeira\n')
        pc.write('Nota.md', 'segunda\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'Nota' })
        cel.write('Nota.md', 'segunda\ndo celular\n')
        pc.write('Nota.md', 'segunda\ndo pc\n')
        await pc.sync()
        const kept = () => ['do celular', 'do pc'].every((text) => Object.values(cel.files()).some((data) => data.includes(text)))
        await sameEverywhere('nota editada nos dois depois da queda: nenhum texto some', [cel, pc], () => fell && kept())
      },
      async () => {
        const [pc, cel] = await shared('primeira\n')
        cel.write('Nota.md', 'do celular\n')
        pc.write('Nota.md', 'do pc\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'conflito|Nota' })
        const kept = () => ['do celular', 'do pc'].every((text) => Object.values(cel.files()).some((data) => data.includes(text)))
        await sameEverywhere('conflito de verdade: a queda não perde nem repete a cópia', [cel, pc], () => fell && kept() && cel.names().length === 2)
      },
      async () => {
        const [pc, cel] = await vault()
        pc.write('Nota.md', 'primeira\n')
        await pc.sync()
        const fell = await crash(cel, { file: 'Nota' })
        cel.remove('Nota.md')
        await sameEverywhere('nota que sumiu daqui depois da queda não é apagada no outro', [cel, pc], () => fell && only(pc, 'Nota.md', 'primeira\n'))
      }
    ]
    await Promise.all(cases.map((run) => run().catch((error) => check('queda ao receber', false, error.stack))))

    // Uma queda em cada gravação de uma rodada com um pouco de tudo, com edição só no pc.
    const bad = []
    let falls = 0
    const everywhere = async (nth, moment) => {
      const [pc, cel] = await vault()
      for (const name of ['editada', 'movida', 'editada e movida', 'apagada', 'igual']) pc.write(`${name}.md`, `${name} 1\n`)
      pc.write('imagem.png', Buffer.from([0xff, 1]))
      await settle([pc, cel])
      const change = (turn) => {
        for (const name of ['editada', 'nova']) pc.write(`${name}.md`, `${name} ${turn}\n`)
        pc.write('imagem.png', Buffer.from([0xff, turn]))
      }
      change(2)
      pc.rename('movida.md', 'Pasta/movida.md')
      pc.rename('editada e movida.md', 'Pasta/editada e movida.md')
      pc.write('Pasta/editada e movida.md', 'editada e movida 2\n')
      pc.remove('apagada.md')
      await pc.sync()
      const fell = await crash(cel, { nth, moment })
      if (fell) falls++
      change(3)
      pc.write('Pasta/movida.md', 'movida 3\n')
      pc.write('Pasta/editada e movida.md', 'editada e movida 3\n')
      await pc.sync()
      for (const name of cel.names().filter((name) => name.endsWith('.tmp'))) cel.remove(name)
      const quiet = await settle([cel, pc])
      if (!quiet || equal(pc, cel).length || pc.names().length !== 6) bad.push({ nth, moment, quiet, pc: pc.names(), cel: cel.names() })
      return fell
    }
    const points = Array.from({ length: 10 }, (_, i) => i + 1).flatMap((nth) => [[nth, 'antes'], [nth, 'depois']])
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let point; (point = points.shift()); ) await everywhere(...point)
    }))
    check(`uma queda em cada gravação da rodada (${falls} quedas): nenhuma cópia, nada perdido`, falls >= 10 && !bad.length, bad)
  },

  async 'app'() {
    const [pc, cel] = await vault()
    await pc.engine.stop()
    engines.delete(pc)
    pc.write('Nota.md', 'começo\n\nmeio\n\nfim\n')
    const child = spawn(electron, [join(here, 'testar-sync-app.cjs')], {
      stdio: 'inherit',
      timeout: 60_000,
      env: {
        ...process.env,
        MYNOTES_COFRE: pc.root,
        MYNOTES_DADOS: join(base, 'dados'),
        MYNOTES_SYNC: JSON.stringify({ url: pc.url, user: couch.app.user, password: couch.app.password }),
        OUTRO: JSON.stringify({ root: cel.root, state: `${cel.state}-app` })
      }
    })
    const code = await new Promise((done) => child.on('exit', done))
    check('app: todos os passos', code === 0, `código ${code}`)
  },

  async 'configurações'() {
    const [pc, cel] = await vault()
    const json = (device, name) => JSON.parse(device.read(`.mynotes/${name}`) ?? 'null')
    const put = (device, name, value) => device.write(`.mynotes/${name}`, JSON.stringify(value))
    const rounds = async () => {
      for (const device of [pc, cel, pc, cel]) await device.sync()
    }
    put(pc, 'settings.json', { theme: 'dark', font: 'sans', doFuturo: { x: 1 } })
    put(pc, 'ordem.json', { '': ['b', 'a'], Pasta: ['z', 'y'] })
    put(pc, 'aparencia.json', { kind: 'cor', color: 'azul' })
    pc.write('.mynotes/trash/x/segredo.md', 'na lixeira')
    pc.write('.mynotes/outro.json', '{}')
    await rounds()
    check('configurações, ordem e aparência chegam, com os campos que o app não conhece', ['settings.json', 'ordem.json', 'aparencia.json'].every((name) => JSON.stringify(json(pc, name)) === JSON.stringify(json(cel, name))) && json(cel, 'settings.json').doFuturo.x === 1, cel.read('.mynotes/settings.json'))
    check('a lixeira e o resto da pasta .mynotes não saem do aparelho', cel.read('.mynotes/trash/x/segredo.md') === null && cel.read('.mynotes/outro.json') === null)
    put(pc, 'settings.json', { ...json(pc, 'settings.json'), theme: 'light' })
    put(cel, 'settings.json', { ...json(cel, 'settings.json'), font: 'mono' })
    put(pc, 'ordem.json', { '': ['a', 'b'], Pasta: ['z', 'y'] })
    put(cel, 'ordem.json', { '': ['b', 'a'] })
    await rounds()
    check('campos diferentes mudados nos dois lados se juntam', [pc, cel].every((device) => json(device, 'settings.json').theme === 'light' && json(device, 'settings.json').font === 'mono'), pc.read('.mynotes/settings.json'))
    check('a ordem se junta por pasta, e o que foi tirado sai dos dois', [pc, cel].every((device) => JSON.stringify(json(device, 'ordem.json')) === '{"":["a","b"]}'), pc.read('.mynotes/ordem.json'))
    put(pc, 'settings.json', { ...json(pc, 'settings.json'), theme: 'dark' })
    put(cel, 'settings.json', { ...json(cel, 'settings.json'), theme: 'system' })
    put(pc, 'aparencia.json', { kind: 'cor', color: 'verde' })
    put(cel, 'aparencia.json', { kind: 'imagem', image: 'x' })
    await Promise.all([pc.sync(), cel.sync()])
    await rounds()
    check('o mesmo campo mudado nos dois: ficam iguais, sem misturar a aparência', json(pc, 'settings.json').theme === json(cel, 'settings.json').theme && pc.read('.mynotes/aparencia.json').replace(/\s/g, '') === cel.read('.mynotes/aparencia.json').replace(/\s/g, '') && Object.keys(json(pc, 'aparencia.json')).length === 2, [pc.read('.mynotes/aparencia.json'), cel.read('.mynotes/aparencia.json')])
    const good = pc.read('.mynotes/settings.json')
    cel.write('.mynotes/settings.json', '{"theme": "da')
    await rounds()
    check('um arquivo com erro não é enviado nem trocado', cel.read('.mynotes/settings.json') === '{"theme": "da' && pc.read('.mynotes/settings.json') === good)
    check('sem versão anterior, vale o servidor, e o que só existe aqui fica', JSON.stringify(mergeConfig({ a: 1, b: 2 }, null, { a: 9, c: 3 })) === '{"a":9,"b":2,"c":3}')
  },

  async 'cofre pequeno que some'() {
    const [pc, cel] = await vault()
    for (const name of ['A.md', 'B.md', 'C.md']) pc.write(name, `${name}\n`)
    await settle([pc, cel])
    pc.remove('A.md')
    await pc.sync()
    await cel.sync()
    check('apagar uma nota de um cofre pequeno não pergunta nada', cel.names().join() === 'B.md,C.md', cel.names())
    cel.write('D.md', 'nova\n')
    await cel.sync()
    for (const name of pc.names()) pc.remove(name)
    check('um cofre pequeno que some inteiro não é apagado no servidor', (await fails(pc.sync())) === 'mass-delete')
    check('e a nota nova do outro aparelho não esconde o sumiço', (await fails(pc.sync())) === 'mass-delete' && !pc.names().length, pc.names())
    await cel.sync()
    check('o outro aparelho continua com tudo', cel.names().length === 3, cel.names())
    await pc.engine.restoreMissing()
    await pc.sync()
    check('trazer de volta recupera um cofre pequeno', !equal(pc, cel).length && pc.names().length === 3, pc.names())
    for (const name of pc.names()) pc.remove(name)
    await pc.sync({ allowMassDelete: 3 })
    await cel.sync({ allowMassDelete: true })
    check('confirmado, um cofre pequeno pode ser esvaziado', !cel.names().length, cel.names())
  },

  async 'sumiço sem resposta'() {
    const names = ['A.md', 'B.md', 'C.md']
    const start = async () => {
      const devices = await vault()
      for (const name of names) devices[0].write(name, `${name}\n`)
      await settle(devices)
      return devices
    }
    const [pc, cel] = await start()
    for (const name of names) pc.remove(name)
    check('o cofre que some inteiro pergunta', (await fails(pc.sync())) === 'mass-delete')
    pc.write('A.md', 'A.md\n')
    await pc.engine.stop()
    pc.connect()
    const again = await pc.sync().catch((error) => error)
    check('um arquivo que volta antes da resposta não responde por ela, nem ao reabrir o app', again.kind === 'mass-delete' && again.count === 2, again)
    await cel.sync()
    check('e o outro aparelho continua com tudo', cel.names().join() === names.join(), cel.names())
    for (const name of names) pc.write(name, `${name}\n`)
    await pc.sync()
    pc.remove('B.md')
    await pc.sync()
    await cel.sync()
    check('se todos voltam, a pergunta acaba, e apagar um volta a ser comum', cel.names().join() === 'A.md,C.md', cel.names())

    // A permissão vale para o sumiço perguntado, e não para o próximo.
    const [pc2, cel2] = await start()
    for (const name of names) pc2.remove(name)
    await fails(pc2.sync())
    pc2.engine.approveDelete(3)
    pc2.net.online = false
    await fails(pc2.sync())
    for (const name of names) pc2.write(name, `${name}\n`)
    await fails(pc2.sync())
    for (const name of names) pc2.remove(name)
    pc2.net.online = true
    check('uma permissão que falhou não vale para outro sumiço', (await fails(pc2.sync())) === 'mass-delete')
    pc2.engine.approveDelete(3)
    pc2.net.online = false
    await fails(pc2.sync())
    pc2.net.online = true
    await pc2.sync()
    await cel2.sync()
    check('mas vale para o mesmo, quando a internet volta', !cel2.names().length, cel2.names())
  },

  async 'pastas com maiúsculas diferentes'() {
    const [pc, cel] = await vault()
    const lower = (device) => JSON.stringify(Object.entries(device.files()).map(([name, text]) => [name.toLowerCase(), text]).sort())
    const quiet = async (name, test = () => true) => {
      const still = await settle([pc, cel])
      check(name, still && lower(pc) === lower(cel) && test(), { still, pc: pc.names(), cel: cel.names() })
    }
    pc.write('Projetos/a.md', 'a\n')
    cel.write('projetos/b.md', 'b\n')
    await quiet('Projetos e projetos não se renomeiam sem parar', () => pc.names().join() === 'Projetos/a.md,Projetos/b.md' && cel.names().join() === 'projetos/a.md,projetos/b.md')
    pc.write('Projetos/b.md', 'b do pc\n')
    cel.write('projetos/a.md', 'a do celular\n')
    await quiet('editar continua chegando, sem mexer no nome das pastas', () => pc.names()[0] === 'Projetos/a.md' && cel.names()[0] === 'projetos/a.md' && pc.read('Projetos/a.md') === 'a do celular\n')
    pc.rename('Projetos', 'provisória')
    pc.rename('provisória', 'PROJETOS')
    await quiet('renomear a pasta de propósito chega ao outro', () => cel.names().join() === 'PROJETOS/a.md,PROJETOS/b.md')
    cel.rename('PROJETOS/a.md', 'PROJETOS/A.md')
    await quiet('e um arquivo só de maiúsculas também', () => pc.names().join() === 'PROJETOS/A.md,PROJETOS/b.md')
  },

  async 'arquivo em uso'() {
    const [pc, cel] = await vault()
    for (const name of ['Planilha.xlsx', 'Recebida.xlsx', 'Nota.md']) pc.write(name, `${name} 1\n`)
    await settle([pc, cel])
    // Como faz o Excel: ninguém mais lê nem grava enquanto ele está com o arquivo.
    const hold = async (device, names) => {
      const list = names.map((name) => `'${device.path(name)}'`).join()
      const child = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = ${list} | ForEach-Object { [IO.File]::Open($_, 'Open', 'ReadWrite', 'None') }; 'pronto'; [Console]::In.ReadLine(); $f | ForEach-Object { $_.Close() }`], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
      await new Promise((done) => child.stdout.once('data', done))
      return () => new Promise((done) => (child.once('exit', done), child.stdin.end('\n')))
    }
    cel.write('Recebida.xlsx', 'Recebida.xlsx 2\n')
    cel.write('Nota.md', 'do celular\n')
    await cel.sync()
    pc.write('Planilha.xlsx', 'Planilha.xlsx 2\n')
    pc.write('Outra.md', 'outra\n')
    const free = await hold(pc, ['Planilha.xlsx', 'Recebida.xlsx'])
    const report = await pc.sync().catch((error) => error)
    await cel.sync()
    check('um arquivo em uso não para os outros', pc.read('Nota.md') === 'do celular\n' && cel.read('Outra.md') === 'outra\n', report.message ?? report)
    check('e aparece na lista dos que ficaram de fora', ['Planilha.xlsx', 'Recebida.xlsx'].every((name) => report.problems?.some(({ path, reason }) => path === name && /em uso/.test(reason))), report)
    await free()
    await sameEverywhere('liberado, ele envia e recebe o que faltava', [pc, cel], () => cel.read('Planilha.xlsx') === 'Planilha.xlsx 2\n' && pc.read('Recebida.xlsx') === 'Recebida.xlsx 2\n' && pc.names().length === 4)

    // Renomeado enquanto está em uso, ele não pode parecer apagado.
    pc.rename('Planilha.xlsx', 'Contas.xlsx')
    const release = await hold(pc, ['Contas.xlsx'])
    await pc.sync()
    await cel.sync()
    check('renomeado e em uso, não some do outro aparelho', cel.read('Planilha.xlsx') !== null, cel.names())
    await release()
    await sameEverywhere('e o nome novo chega depois', [pc, cel], () => cel.names().includes('Contas.xlsx') && cel.names().length === 4)

    // Sem ninguém avisar que ele foi liberado.
    await pc.engine.stop()
    const seen = []
    pc.engine = new SyncEngine(pc.root, pc.state, new Couch(pc.url, couch.app.user, couch.app.password), (status) => seen.push(status))
    pc.write('Contas.xlsx', 'contas 3\n')
    const last = await hold(pc, ['Contas.xlsx'])
    void pc.engine.start()
    await until(() => seen.at(-1)?.report?.problems.length)
    await last()
    check('o app tenta de novo sozinho', (await until(() => seen.at(-1)?.state === 'synced' && !seen.at(-1).report.problems.length, 20_000)) < 20_000, seen.at(-1))
    await cel.sync()
    check('e envia', cel.read('Contas.xlsx') === 'contas 3\n')
  },

  async 'arquivo com o nome de uma pasta'() {
    for (const order of [[0, 1], [1, 0]]) {
      const devices = await vault(['pc', 'celular', 'novo'])
      const [pc, cel, novo] = devices
      pc.write('docs', 'arquivo sem extensão\n')
      cel.write('docs/x.md', 'x\n')
      cel.write('docs/sub/y.md', 'y\n')
      for (const i of order) await devices[i].sync()
      await sameEverywhere(`um arquivo docs e uma pasta docs ficam nos dois (${order})`, [pc, cel], () => pc.read('docs/x.md') === 'x\n' && pc.names().length === 3 && Object.values(pc.files()).some((text) => text.startsWith('arquivo')))
      await novo.sync()
      check('e um aparelho novo recebe os dois', !equal(pc, novo).length, novo.names())
    }
    const [pc, cel] = await vault()
    pc.write('docs/x.md', 'x\n')
    pc.write('Fica.md', 'fica\n')
    await settle([pc, cel])
    pc.remove('docs/x.md')
    rmSync(pc.path('docs'), { recursive: true })
    pc.write('docs', 'agora é arquivo\n')
    await sameEverywhere('trocar a pasta por um arquivo chega ao outro', [pc, cel], () => cel.names().join() === 'Fica.md,docs')
  },

  async 'nome longo demais'() {
    const [pc, cel] = await vault()
    pc.write('Nota.md', 'texto da nota\n')
    pc.write('Fica.md', 'fica\n')
    await settle([pc, cel])
    const long = `${'n'.repeat(210)}.md`
    pc.rename('Nota.md', long)
    const report = await pc.sync()
    await cel.sync()
    check('renomear no Explorador para um nome longo demais não apaga a nota no outro', cel.read('Nota.md') === 'texto da nota\n' && report.problems.some(({ path }) => path === long), { report, cel: cel.names() })
    pc.write(long, 'texto da nota\neditado\n')
    await pc.sync()
    await cel.sync()
    const still = await pc.sync()
    check('as edições continuam chegando, com o nome de antes', cel.read('Nota.md') === 'texto da nota\neditado\n' && !still.sent, still)
    cel.write('Nota.md', 'texto da nota\neditado\nlá\n')
    await cel.sync()
    await pc.sync()
    check('e as de lá também', pc.read(long) === 'texto da nota\neditado\nlá\n', pc.names())
    pc.rename(long, 'Curta.md')
    await sameEverywhere('com um nome aceito, tudo volta ao normal', [pc, cel], () => cel.names().join() === 'Curta.md,Fica.md')
  },

  async 'acentos gravados de dois jeitos'() {
    for (const [mine, theirs] of [['NFC', 'NFD'], ['NFD', 'NFC']]) {
      const [pc, cel] = await vault()
      pc.write('Ação.md'.normalize(mine), 'do pc\n')
      cel.write('Ação.md'.normalize(theirs), 'do mac\n')
      const quiet = await settle([cel, pc])
      const texts = (device) => Object.values(device.files()).sort().join('')
      check(`o mesmo nome com o acento gravado de dois jeitos (${mine}) guarda os dois textos nos dois`, quiet && texts(pc) === 'do mac\ndo pc\n' && texts(cel) === texts(pc), { quiet, pc: pc.files(), cel: cel.files() })
      const name = cel.names().find((name) => cel.read(name) === 'do mac\n')
      cel.write(name, 'do mac, editado\n')
      await settle([cel, pc])
      check('e as edições chegam, sem cópias', texts(pc) === 'do mac, editado\ndo pc\n', pc.files())
    }
  },

  async 'internet lenta'() {
    const [pc, cel] = await vault()
    const impatient = async (device) => {
      await device.engine.stop()
      device.engine = new SyncEngine(device.root, device.state, new Couch(device.url, couch.app.user, couch.app.password, 1500))
    }
    await impatient(pc)
    await impatient(cel)
    pc.write('Anexo.bin', randomBytes(3_000_000))
    pc.write('Nota.md', 'pequena\n')
    await pc.engine.couch.instance()
    pc.net.slow = { pattern: /PUT .*file_/, ms: 5000 }
    const sending = pc.sync()
    await new Promise((done) => setTimeout(done, 2500))
    await cel.sync()
    check('um anexo grande não segura as notas', cel.names().join() === 'Nota.md', cel.names())
    const error = await fails(sending)
    check('e termina, mesmo demorando mais que o limite de um pedido comum', error === null, error)
    cel.net.slow = { pattern: /conteudo/, ms: 5000 }
    check('receber também', (await fails(cel.sync())) === null && !equal(pc, cel).length)
    pc.write('Anexo.bin', randomBytes(3_000_000))
    pc.net.slow = null
    pc.net.hang = /file_|GET .*vault$/
    await pc.engine.couch.instance().catch(() => {})
    pc.net.hang = /PUT .*file_/
    const from = performance.now()
    const stuck = pc.sync()
    setTimeout(() => (pc.net.hang = /./), 1000)
    check('se o servidor para de responder, desiste', (await fails(stuck)) === 'offline' && performance.now() - from < 15_000, String(performance.now() - from))
    pc.net.hang = null
    await sameEverywhere('e depois envia', [pc, cel])
  },

  async 'servidor devolvido pelo painel'() {
    const [pc, cel] = await vault()
    pc.write('Nota.md', 'primeira\n')
    pc.write('Igual.md', 'igual\n')
    await settle([pc, cel])
    const { rows } = await couch.request('GET', `/${pc.vault}/_all_docs?include_docs=true`)
    pc.write('Nota.md', 'segunda\n')
    await settle([pc, cel])
    pc.write('Nova.md', 'nova\n')
    await settle([pc, cel])
    // Uma cópia inteira da VPS: nem o número do cofre muda.
    await couch.request('DELETE', `/${pc.vault}`)
    await couch.request('PUT', `/${pc.vault}`)
    await couch.request('PUT', `/${pc.vault}/_security`, { admins: { names: [], roles: [] }, members: { names: [couch.app.user], roles: [] } })
    await couch.request('POST', `/${pc.vault}/_bulk_docs`, { new_edits: false, docs: rows.map(({ doc }) => doc) })
    await sameEverywhere('se o servidor volta no tempo sem avisar, os aparelhos percebem', [pc, cel])
    const { rows: now } = await couch.request('GET', `/${pc.vault}/_all_docs?include_docs=true`)
    const there = now.filter(({ id }) => id.startsWith('file_')).map(({ doc }) => doc.content).sort()
    check('e ele recebe de volta o que tinha perdido, sem repetir', there.join('') === 'igual\nnova\nprimeira\nsegunda\n', there)
  },

  async 'versão do servidor'() {
    const [pc, cel] = await vault()
    pc.write('Nota.md', 'um\n')
    await settle([pc, cel])
    const doc = await couch.request('GET', `/${pc.vault}/vault`)
    const { rev } = await couch.request('PUT', `/${pc.vault}/vault`, { ...doc, schemaVersion: 2 })
    pc.write('Nota.md', 'dois\n')
    check('um cofre de um app mais novo não sincroniza', (await fails(pc.sync())) === 'version')
    check('e o app diz para atualizar', await pc.sync().then(() => false, (error) => /Atualize o app/.test(error.message)))
    const { rows } = await couch.request('GET', `/${pc.vault}/_all_docs?include_docs=true`)
    check('nada é gravado nele', pc.read('Nota.md') === 'dois\n' && rows.find(({ id }) => id.startsWith('file_')).doc.content === 'um\n')
    await couch.request('PUT', `/${pc.vault}/vault`, { ...doc, _rev: rev })
    await sameEverywhere('com a versão certa, continua de onde parou', [pc, cel], () => cel.read('Nota.md') === 'dois\n')
  },

  async 'data de criação'() {
    const [pc, cel, novo] = await vault(['pc', 'celular', 'novo'])
    const born = (device, name) => statSync(device.path(name)).birthtimeMs
    const near = (a, b) => Math.abs(a - b) < 1000
    pc.write('Ação.md', 'um\n')
    pc.write('Foto.png', randomBytes(3000))
    const first = born(pc, 'Ação.md')
    await new Promise((done) => setTimeout(done, 3000))
    await pc.sync()
    await cel.sync()
    check('a data de criação chega ao outro aparelho', near(born(cel, 'Ação.md'), first) && near(born(cel, 'Foto.png'), first), [first, born(cel, 'Ação.md'), born(cel, 'Foto.png')])
    const quiet = [await cel.sync(), await pc.sync(), await cel.sync()]
    check('acertar a data não conta como edição', quiet.every((r) => r.sent + r.received === 0), quiet)
    // Como faz um programa que apaga e cria de novo ao salvar.
    cel.remove('Ação.md')
    await new Promise((done) => setTimeout(done, 50))
    cel.write('provisório', 'um\ndo celular\n')
    cel.rename('provisório', 'Ação.md')
    await cel.sync()
    await pc.sync()
    await novo.sync()
    check('editar num aparelho não muda a data em nenhum', [pc, cel, novo].every((device) => near(born(device, 'Ação.md'), first) && device.read('Ação.md') === 'um\ndo celular\n'), [pc, cel, novo].map((device) => born(device, 'Ação.md') - first))
    const { rows } = await couch.request('GET', `/${pc.vault}/_all_docs?include_docs=true`)
    const { doc } = rows.find((row) => row.doc.path === 'Ação.md')
    await couch.request('PUT', `/${pc.vault}/${doc._id}`, { ...doc, created: 'ontem' })
    await sameEverywhere('uma data sem sentido no servidor é ignorada', [pc, cel, novo], () => near(born(pc, 'Ação.md'), first))
  },

  async 'cópia antiga do servidor'() {
    const [pc, cel] = await vault()
    pc.write('Nota.md', 'primeira\n')
    pc.write('Igual.md', 'igual\n')
    pc.write('Apagada.md', 'apagada\n')
    await settle([pc, cel])
    const { rows } = await couch.request('GET', `/${pc.vault}/_all_docs?include_docs=true`)
    pc.write('Nota.md', 'segunda, depois da cópia\n')
    pc.write('Nova.md', 'nova\n')
    pc.remove('Apagada.md')
    await settle([pc, cel])
    // O mesmo que "instalar.sh voltar": os documentos de antes, com as revisões de antes, e outro número no cofre.
    // As cópias são feitas em minutos diferentes, e a hora entra no nome delas.
    utimesSync(cel.path('Nota.md'), new Date(), new Date(Date.now() - 600_000))
    await couch.request('DELETE', `/${pc.vault}`)
    await couch.request('PUT', `/${pc.vault}`)
    await couch.request('PUT', `/${pc.vault}/_security`, { admins: { names: [], roles: [] }, members: { names: [couch.app.user], roles: [] } })
    await couch.request('POST', `/${pc.vault}/_bulk_docs`, { new_edits: false, docs: rows.map(({ doc }) => (doc._id === 'vault' ? { ...doc, instance: 'outro' } : doc)) })
    await sameEverywhere('com uma cópia antiga no servidor, os aparelhos ficam iguais', [pc, cel])
    const texts = pc.names().map((name) => pc.read(name))
    check('e nenhum texto se perde', ['primeira\n', 'segunda, depois da cópia\n', 'nova\n', 'igual\n'].every((text) => texts.includes(text)) && texts.filter((text) => text === 'igual\n').length === 1, pc.files())
    check('nem aparece duas vezes', new Set(texts).size === texts.length, pc.files())
  },

  async 'sumiço'() {
    const [pc, cel] = await vault()
    const all = Array.from({ length: 60 }, (_, i) => `n${i}.md`)
    for (const name of all) pc.write(name, `nota ${name}`)
    await settle([pc, cel])
    await pc.engine.stop()
    const seen = []
    pc.engine = new SyncEngine(pc.root, pc.state, new Couch(pc.url, couch.app.user, couch.app.password), (status) => seen.push(status))
    void pc.engine.start()
    const last = (test) => until(() => test(seen.at(-1)))
    await last((status) => status?.state === 'synced')
    for (const name of all.slice(0, 50)) pc.remove(name)
    pc.write('n55.md', 'editada depois')
    pc.engine.poke()
    await last((status) => status.gone === 50)
    const at = seen.length
    await new Promise((done) => setTimeout(done, 2500))
    await until(() => seen.length > at)
    check('à espera da escolha, o aviso não pisca', seen.length > at && seen.slice(at).every(({ gone }) => gone === 50), seen.slice(at))
    await cel.sync()
    check('e nada some do outro aparelho', cel.names().length === 60)
    await pc.engine.restoreMissing()
    await last((status) => status.state === 'synced')
    await cel.sync()
    check('trazer de volta recupera tudo, mantém a edição e não cria cópias', !equal(pc, cel).length && pc.names().length === 60 && pc.read('n55.md') === 'editada depois', pc.names().length)
    for (const name of all.slice(0, 40)) pc.remove(name)
    pc.engine.poke()
    await last((status) => status.gone === 40)
    for (const name of all.slice(40, 45)) pc.remove(name)
    pc.engine.approveDelete(40)
    await last((status) => status.gone === 45)
    await cel.sync()
    check('se sumirem mais arquivos do que os confirmados, pergunta de novo', cel.names().length === 60, cel.names().length)
    pc.engine.approveDelete(45)
    await last((status) => status.state === 'synced')
    await cel.sync()
    check('confirmado, apaga no servidor e nos outros aparelhos', cel.names().length === 15 && pc.names().length === 15, cel.names().length)
  },

  async 'proteções'() {
    const child = spawn(electron, [join(here, 'testar-protecoes.cjs')], {
      stdio: 'inherit',
      timeout: 90_000,
      env: {
        ...process.env,
        MYNOTES_SYNC: '',
        MYNOTES_COFRE: join(base, 'protecoes', 'Guardado'),
        MYNOTES_DADOS: join(base, 'protecoes-dados'),
        SERVIDOR: JSON.stringify({ base: join(base, 'protecoes-outro'), url: couch.url, app: { user: 'pessoa', password: 'senha-de-teste' }, admin: couch.admin })
      }
    })
    const code = await new Promise((done) => child.on('exit', done))
    check('proteções: todos os passos', code === 0, `código ${code}`)
  },

  async 'progresso'() {
    const [pc, cel] = await vault()
    for (let i = 0; i < 450; i++) pc.write(`n${i}.md`, `nota ${i}`)
    const seen = { pc: [], cel: [] }
    for (const device of [pc, cel]) {
      await device.engine.stop()
      device.engine = new SyncEngine(device.root, device.state, new Couch(device.url, couch.app.user, couch.app.password), (status) => status.progress && seen[device.name === 'pc' ? 'pc' : 'cel'].push(status.progress))
    }
    await pc.sync()
    await cel.sync()
    await pc.sync()
    const good = (list, kind) => list.length > 1 && list.every((p, i) => p.kind === kind && p.total === 450 && p.done <= 450 && (!i || p.done > list[i - 1].done)) && list.at(-1).done === 450
    check('o envio conta de 0 até o total, e não volta como recebimento', good(seen.pc, 'send'), seen.pc)
    check('o recebimento também, em várias páginas', good(seen.cel, 'receive'), seen.cel)
  },

  async 'lista de cofres'() {
    const login = { url: couch.url, ...couch.app }
    const admin = { url: couch.url, ...couch.admin }
    const refused = (task) => task.then(() => false, () => true)
    check('um servidor novo tem a lista vazia', (await remoteVaults(login)).length === 0)
    check('sem ser administrador, não cria', await refused(createRemoteVault(login, login.user, 'Meu')))
    const made = await createRemoteVault(admin, login.user, 'Meu cofre')
    check('o usuário comum vê o cofre criado', JSON.stringify(await remoteVaults(login)) === JSON.stringify([made]))
    const pc = new Device('pc', `cofre-${++count}`, couch.url, made.id)
    pc.write('a.md', 'a')
    check('e grava nele', (await pc.sync()).sent === 1)
    await couch.request('PUT', '/_users/org.couchdb.user:outra', { name: 'outra', password: 'senha-de-teste', roles: [], type: 'user' })
    const other = { url: couch.url, user: 'outra', password: 'senha-de-teste' }
    check('outro usuário do servidor não vê a lista nem o cofre', (await refused(remoteVaults(other))) && (await refused(new Couch(`${couch.url}/${made.id}`, other.user, other.password).instance())))
    await couch.request('PUT', '/my_notes/vault_..%2F_users', { name: 'mau' })
    check('um nome de banco estranho é ignorado', (await remoteVaults(login)).length === 1)
  },

  async 'nuvem'() {
    const child = spawn(electron, [join(here, 'testar-nuvem.cjs')], {
      stdio: 'inherit',
      timeout: 90_000,
      env: {
        ...process.env,
        MYNOTES_SYNC: '',
        MYNOTES_COFRE: join(base, 'nuvem', 'casa', 'Diário'),
        MYNOTES_DADOS: join(base, 'nuvem', 'dados'),
        SERVIDOR: JSON.stringify({ base: join(base, 'nuvem'), url: couch.url, app: couch.app, admin: couch.admin })
      }
    })
    const code = await new Promise((done) => child.on('exit', done))
    check('nuvem: todos os passos', code === 0, `código ${code}`)
  },

  async 'conexão'() {
    const child = spawn(electron, [join(here, 'testar-conexao.cjs')], {
      stdio: 'inherit',
      timeout: 60_000,
      env: {
        ...process.env,
        MYNOTES_SYNC: '',
        MYNOTES_COFRE: (await vault())[0].root,
        MYNOTES_DADOS: join(base, 'dados-conexao'),
        SERVIDOR: JSON.stringify({ url: couch.url, app: couch.app, admin: couch.admin })
      }
    })
    const code = await new Promise((done) => child.on('exit', done))
    check('conexão: todos os passos', code === 0, `código ${code}`)
  },

  async 'junção'() {
    check('texto: mudanças no começo e no fim', mergeText('X\nb\nc\n', 'a\nb\nc\n', 'a\nb\nY\n') === 'X\nb\nY\n')
    check('texto: mudança igual nos dois', mergeText('a\nN\nc', 'a\nb\nc', 'a\nN\nc') === 'a\nN\nc')
    check('texto: mesmo trecho não é juntado', mergeText('a\n1\nc', 'a\nb\nc', 'a\n2\nc') === null)
    check('canvas ilegível não é juntado', mergeCanvas('{', '{}', '{}') === null)
    const big = Array.from({ length: 60_000 }, (_, i) => (i % 3 ? `Linha ${i} com um pouco de texto para ocupar espaço numa nota grande de verdade` : '')).join('\n')
    const from = performance.now()
    const merged = mergeText(`início\n${big}`, big, `${big}\nfim`)
    const ms = Math.round(performance.now() - from)
    check('uma nota de 3 MB é juntada', merged === `início\n${big}\nfim`)
    console.log(`      em ${ms} ms`)
  }
}

/** Três aparelhos fazem coisas aleatórias, com quedas de rede. No fim, todos iguais e nenhum texto perdido. tricky: cada um escreve as pastas de um jeito, e há arquivos com o nome delas. */
async function random(seed, tricky = false) {
  let value = seed
  const next = (max) => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return Math.floor((value / 2 ** 32) * max)
  }
  const devices = await vault(['a', 'b', 'c'])
  const written = new Set()
  // Só pode sumir o que foi apagado de propósito, com o texto à vista naquele aparelho.
  const removed = new Set()
  const tokens = (text) => text.match(/#\d+#/g) ?? []
  const log = []
  let token = 0
  // Os arquivos depois de cada passo, para mostrar por onde passou um texto perdido.
  const history = []
  const trace = (what) => history.push({ what, files: devices.map((d) => d.files()) })
  for (let step = 0; step < 120; step++) {
    const device = devices[next(3)]
    const names = device.names()
    const name = names[next(names.length)]
    const folder = ['', tricky && device.name === 'b' ? 'p/' : 'P/', 'Q/'][next(3)]
    // Só cria onde o próprio Windows deixaria.
    const fits = (path) => !names.some((other) => `${other}/`.toLowerCase().startsWith(`${path}/`.toLowerCase()) || `${path}/`.toLowerCase().startsWith(`${other}/`.toLowerCase())) && !(existsSync(device.path(path)) && !names.includes(path))
    const pick = () => (tricky && !next(5) ? 'Q' : `${folder}Nota ${next(6)}.md`)
    const action = next(10)
    trace(log.at(-1) ?? 'início')
    log.push(`${step} ${device.name} ${action} ${name}`)
    if (action < 2 || !name) {
      const mark = `#${++token}#`
      const path = pick()
      if (names.includes(path) || !fits(path)) continue
      device.write(path, `${mark}\n\nmeio\n\nfim\n`)
      written.add(mark)
    } else if (action < 5) {
      const mark = `#${++token}#`
      const lines = device.read(name).split('\n')
      lines.splice(next(lines.length + 1), 0, mark)
      device.write(name, lines.join('\n'))
      written.add(mark)
    } else if (action === 5) {
      const path = pick()
      if (!names.includes(path) && fits(path)) device.rename(name, path)
    } else if (action === 6 && next(2)) {
      for (const mark of tokens(device.read(name))) removed.add(mark)
      device.remove(name)
    } else {
      const fault = next(6)
      if (fault === 0) device.net.online = false
      if (fault === 1) Object.assign(device.net, { dropReplies: 1, pattern: /_bulk_docs|_changes|_all_docs/ })
      await device.sync({ allowMassDelete: true }).catch((error) => {
        if (error.kind !== 'offline') throw error
      })
      Object.assign(device.net, { online: true, dropReplies: 0 })
    }
  }
  const quiet = await settle(devices, { allowMassDelete: true })
  trace('fim')
  // As maiúsculas das pastas podem continuar as de cada aparelho.
  const shape = (device) => JSON.stringify(Object.entries(device.files()).map(([name, text]) => [tricky ? name.toLowerCase() : name, text]).sort())
  const different = devices.slice(1).filter((device) => shape(device) !== shape(devices[0])).flatMap((device) => equal(devices[0], device))
  const kept = new Set(Object.values(devices[0].files()).flatMap(tokens))
  const lost = [...written].filter((mark) => !kept.has(mark) && !removed.has(mark))
  const ok = quiet && !different.length && !lost.length
  if (!ok) console.log(`semente ${seed}${tricky ? ' com nomes parecidos' : ''}`, { quiet, different, lost, names: devices.map((d) => d.names()) }, log.join('\n'))
  for (const mark of lost) {
    let before = ''
    for (const { what, files } of history) {
      const where = files.map((all, i) => `${devices[i].name}: ${Object.keys(all).filter((name) => all[name].includes(mark))}`).join(' | ')
      if (where !== before) console.log(`${mark} ${what} → ${where}`)
      before = where
    }
  }
  return { ok, written: written.size }
}

try {
  const only = process.argv[2]
  const wanted = Object.entries(tests).filter(([name]) => !only || name === only)
  if (!wanted.length && only !== 'aleatório') throw new Error(`Teste desconhecido: ${only}`)
  // Cada teste tem seu próprio cofre, então podem andar juntos. Os que dependem de tempo rodam depois.
  const alone = ['tempo real', 'queda do app', 'app', 'lista de cofres', 'nuvem', 'proteções']
  const run = async ([name, test]) => test().catch((error) => check(name, false, error.stack))
  await Promise.all(wanted.filter(([name]) => !alone.includes(name)).map(run))
  for (const name of alone) for (const entry of wanted.filter(([other]) => other === name)) await run(entry)
  if (!only || only === 'aleatório') {
    const first = Number(process.argv[3] ?? 1)
    const total = Number(process.argv[4] ?? 24)
    const results = []
    const seeds = Array.from({ length: total }, (_, i) => first + i).flatMap((seed) => [[seed, false], [seed, true]])
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let seed; (seed = seeds.shift()) !== undefined; ) results.push(await random(...seed).catch((e) => (console.log(`semente ${seed}`, e.stack), { ok: false, written: 0 })))
      })
    )
    const texts = results.reduce((sum, r) => sum + r.written, 0)
    check(`${results.length} sequências aleatórias em 3 aparelhos: iguais no fim, nenhum de ${texts} textos perdido`, results.every((r) => r.ok), `${results.filter((r) => !r.ok).length} com problema`)
  }
} finally {
  await Promise.all([...engines].map((device) => device.engine.stop().catch(() => {})))
  for (const net of nets) net.close()
  couch.stop()
}
console.log(failed ? `${failed} falha(s). Arquivos em ${base}` : 'Tudo certo')
if (!failed) rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
process.exit(failed ? 1 : 0)
