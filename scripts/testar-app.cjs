const { mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until, hold } = require('./driver.cjs')

const vault = process.env.MYNOTES_COFRE
const read = (name) => readFileSync(join(vault, name), 'utf8')
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : ` ${detail}`}`)
}

async function main() {
  const t = await start()
  const { run, open, type, key, waitFor, click } = t
  const saved = () => waitFor(`document.querySelector('.save-status')?.textContent === 'Salvo'`, 'salvar')
  const attempt = (path, method = 'readFile') => run(`window.mynotes[${JSON.stringify(method)}](${JSON.stringify(path)}).then(() => 'leu', () => 'recusou')`)
  const search = (query) => run(`window.mynotes.search(${JSON.stringify(query)}).then((r) => r.hits.map((h) => h.path).join())`)
  await t.ready()

  // Abrir não altera
  const before = { crlf: read('CRLF.md'), lf: read('LF.md'), canvas: read('Quadro.canvas') }
  await open('LF')
  await t.saved()
  await open('CRLF')
  await t.saved()
  check('abrir uma nota não altera o arquivo', read('LF.md') === before.lf && read('CRLF.md') === before.crlf)

  // Editar só muda o trecho editado
  key('Home', ['control'])
  await type('X')
  await waitFor(`document.querySelector('.save-status').textContent === 'Salvando…'`, 'edição pendente')
  await saved()
  check('BOM e quebras de linha misturadas são mantidos', read('CRLF.md') === before.crlf.replace('# T', '# XT'), JSON.stringify(read('CRLF.md')))
  await open('LF')
  key('End', ['control'])
  await type('fim')
  await waitFor(`document.querySelector('.save-status').textContent === 'Salvando…'`, 'edição pendente')
  await saved()
  check('o resto do Markdown não é reformatado', read('LF.md') === `${before.lf}\nfim`, JSON.stringify(read('LF.md')))
  check('não sobra arquivo temporário', !readdirSync(vault).some((f) => f.endsWith('.tmp')))

  // Conflito com mudança de fora
  await open('Conflito')
  key('Home', ['control'])
  await type('meu ')
  writeFileSync(join(vault, 'Conflito.md'), 'de fora\n')
  await waitFor(`document.body.textContent.includes('mudou fora do app')`, 'aviso de conflito')
  await sleep(1200)
  check('conflito não apaga a versão de fora', read('Conflito.md') === 'de fora\n', read('Conflito.md'))
  await click('Manter a minha versão')
  await until(() => read('Conflito.md') === 'meu original\n', 'manter a minha').catch(() => {})
  check('manter a minha versão grava o texto do editor', read('Conflito.md') === 'meu original\n', read('Conflito.md'))
  await saved()
  writeFileSync(join(vault, 'Conflito.md'), 'nova de fora\n')
  const reloaded = await waitFor(`document.querySelector('.cm-content').textContent.includes('nova de fora')`, 'recarregar').catch(() => false)
  check('sem edição pendente, a tela atualiza', reloaded)

  // Gravar num arquivo que outro programa está segurando
  await open('LF')
  await saved()
  const free = read('LF.md')
  const taken = hold(join(vault, 'LF.md'), 4000)
  await taken.held
  key('End', ['control'])
  await type(' depois')
  const denied = await waitFor(`!['Salvo', 'Salvando…'].includes(document.querySelector('.save-status').textContent)`, 'gravação recusada', 10_000).then(() => true, () => false)
  await taken.released
  check('gravar num arquivo ocupado mostra o erro e não perde o que estava nele', denied && read('LF.md') === free, `${denied} ${JSON.stringify(read('LF.md'))}`)
  const retried = await until(() => read('LF.md') === `${free} depois`, 'gravar sozinho', 20_000).then(() => true, () => false)
  check('e o app grava sozinho quando o arquivo fica livre', retried, JSON.stringify(read('LF.md')))
  await saved()

  // Índice
  check('busca ignora acentos e maiúsculas', (await search('MEMORIA organiz')) === 'Organização.md', await search('MEMORIA organiz'))
  writeFileSync(join(vault, 'Pasta/Criada fora.md'), 'zebra listrada')
  const found = await until(async () => (await search('zebra')) === 'Pasta/Criada fora.md', 'arquivo novo').catch(() => false)
  check('arquivo criado fora do app entra na busca', found)
  // Outro programa grava e segura o arquivo bem na hora em que o índice vai ler.
  const lock = hold(join(vault, 'Pasta/Criada fora.md'), 2500, 'girafa pintada')
  await lock.held
  await lock.released
  check('um arquivo ocupado entra na busca quando fica livre', await until(async () => (await search('girafa')) === 'Pasta/Criada fora.md', 'arquivo ocupado', 15_000).catch(() => false))
  check('links inversos', (await run(`window.mynotes.backlinks('CRLF.md').then((p) => p.join())`)) === 'Organização.md')
  check('sintaxe de busca digitada não quebra', (await search('"a* OR (')) !== null)

  // Filtro por pasta
  const made = {
    'Projeto/Um.md': 'abacaxi #fruta',
    'Projeto/Sub/Dois.md': 'abacaxi',
    'Projeto/Anexo.txt': '',
    'Projetos 2026/Três.md': 'abacaxi #fruta',
    'Arquivo/Projeto/Quatro.md': 'abacaxi',
    "100%_D'Ávila/Cinco.md": 'abacaxi',
    "100xyD'Ávila/Seis.md": 'abacaxi'
  }
  // Mais novas e com a palavra no nome: sem o filtro, só elas caberiam nos 50 resultados.
  for (let i = 0; i < 60; i++) made[`Fora/Abacaxi ${i}.md`] = 'abacaxi'
  for (const [name, text] of Object.entries(made)) {
    mkdirSync(join(vault, name, '..'), { recursive: true })
    writeFileSync(join(vault, name), text)
  }
  await until(async () => (await run(`window.mynotes.pages().then((p) => p.length)`)) >= readdirSync(vault, { recursive: true }).filter((f) => /\.\w+$/.test(f) && !f.startsWith('.')).length, 'indexar as pastas', 20_000)
  const finds = async (name, query, wanted) => {
    const got = (await search(query)).split(',').sort().join()
    check(name, got === [...wanted].sort().join(), got)
  }
  check('sem filtro, a pasta não aparece nos 50 primeiros', !(await search('abacaxi')).includes('Projeto/Um.md'))
  await finds('pasta e palavra, com as subpastas e antes do corte de 50', 'abacaxi path:"/Projeto/"', ['Projeto/Um.md', 'Projeto/Sub/Dois.md'])
  await finds('pasta e tag', '#fruta path:"/Projeto/"', ['Projeto/Um.md'])
  await finds('pasta, tag e palavra', 'path:"/Projetos 2026/" abacaxi #fruta', ['Projetos 2026/Três.md'])
  await finds('só a pasta lista o que há nela', 'path:"/Projeto/"', ['Projeto/Um.md', 'Projeto/Sub/Dois.md', 'Projeto/Anexo.txt'])
  check('com os anexos depois das notas', (await search('path:"/Projeto/"')).endsWith('Projeto/Anexo.txt'), await search('path:"/Projeto/"'))
  await finds('path: escrito acha qualquer parte do caminho', 'path:projeto abacaxi', ['Projeto/Um.md', 'Projeto/Sub/Dois.md', 'Projetos 2026/Três.md', 'Arquivo/Projeto/Quatro.md'])
  await finds('entre aspas, sem acentos nem maiúsculas', 'path:"PROJETOS 2026/tres"', ['Projetos 2026/Três.md'])
  await finds('dois path: valem juntos', 'path:arquivo path:projeto', ['Arquivo/Projeto/Quatro.md'])
  await finds('%, _ e apóstrofo valem como letras', `path:"/100%_D'Ávila/"`, ["100%_D'Ávila/Cinco.md"])
  await finds('também no path: escrito', "path:%_d'avila", ["100%_D'Ávila/Cinco.md"])
  await finds('pasta que não existe não acha nada', 'abacaxi path:"/Nada/"', [''])

  // Segurança
  const refused = []
  for (const path of ['../segredo.md', join(vault, '../segredo.md'), '.obsidian/app.json', 'Pasta/../../segredo.md', '']) refused.push(await attempt(path), await attempt(path, 'fileHash'))
  check('caminhos fora do cofre são recusados', refused.every((r) => r === 'recusou'), refused.join())
  const stamps = await run(`Promise.all(['LF.md', 'CRLF.md', 'Quadro.canvas'].map(async (path) => (await window.mynotes.readFile(path)).hash === (await window.mynotes.fileHash(path)))).then((same) => same.join())`)
  check('o hash pedido sozinho é o mesmo que vem com o texto', stamps === 'true,true,true' && /^[0-9a-f]{40}$/.test(await run(`window.mynotes.fileHash('LF.md')`)), stamps)
  check('a interface não tem acesso ao Node', await run(`typeof require === 'undefined' && typeof process === 'undefined'`))
  await click('Latin1')
  const encoding = await waitFor(`document.querySelector('[role=alert]')?.textContent.includes('UTF-8')`, 'aviso UTF-8').catch(() => false)
  check('arquivo que não é UTF-8 não é aberto', encoding)

  // Canvas
  await open('Quadro')
  await waitFor(`document.querySelectorAll('.card').length === 2`, 'cartões')
  await waitFor(`document.querySelectorAll('.card-body').length === 2 && [...document.querySelectorAll('.card')].some((c) => c.textContent.includes('texto'))`, 'nota no cartão')
  await sleep(300)
  check('HTML de uma nota não executa código', (await run(`window.invadido === undefined && !document.querySelector('.card [onerror], .card script')`)))
  check('abrir um canvas não altera o arquivo', read('Quadro.canvas') === before.canvas)
  // O quadro se ajusta à tela ao abrir. Antes disso, os movimentos do mouse chegam juntos e não viram arraste.
  await waitFor(`!document.querySelector('.react-flow__viewport').style.transform.startsWith('translate(0px, 0px)')`, 'canvas ajustado')
  const frame = () => run('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  await frame()
  const point = JSON.parse(
    await run(`JSON.stringify((() => { const r = [...document.querySelectorAll('.card')].find((c) => c.textContent.includes('Olá')).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })())`)
  )
  const mouse = (type, x, y) => t.page.sendInputEvent({ type, x, y, button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] })
  mouse('mouseDown', point.x, point.y)
  for (let i = 1; i <= 10; i++) {
    mouse('mouseMove', point.x + i * 5, point.y + i * 3)
    await frame()
  }
  mouse('mouseUp', point.x + 50, point.y + 30)
  await until(() => read('Quadro.canvas') !== before.canvas, 'gravar canvas').catch(() => {})
  const data = JSON.parse(read('Quadro.canvas'))
  const [a, b] = data.nodes
  check('mover um cartão grava a posição', a.x > 0 && a.y > 0 && b.x === 400, JSON.stringify(a))
  check('campos desconhecidos do canvas são mantidos', data.versaoFutura === 7 && a.campoNovo?.x === 1 && data.edges[0].outroCampo === true)

  // Fechar logo depois de digitar
  await open('Fechar')
  key('Home', ['control'])
  await type('A')
  await waitFor(`document.querySelector('.cm-content').textContent.includes('Aantes')`, 'digitar')
  const pending = read('Fechar.md') === 'antes\n'
  // A política de segurança avisa ao barrar o código plantado em Perigo.md. Isso é o esperado.
  const errors = t.errors.filter((e) => !e.startsWith('Executing inline event handler violates'))
  check('sem erros no console', errors.length === 0, errors.join(' | '))
  t.app.on('will-quit', () => {
    check('fechar logo depois de digitar não perde texto', pending && read('Fechar.md') === 'Aantes\n', `${pending} ${read('Fechar.md')}`)
    console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
    t.app.exit(failed ? 1 : 0)
  })
  t.win.close()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
