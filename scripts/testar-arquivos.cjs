// Criar, renomear, mover, excluir e restaurar, pela interface. Iniciado por testar.mjs.
const { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTES_COFRE
const at = (name) => join(vault, name)
const read = (name) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : null)
const listing = (folder = '') => readdirSync(at(folder)).filter((name) => !name.startsWith('.')).sort().join()
let failed = 0
let shownErrors = []
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${detail}`}`)
}

async function main() {
  const t = await start()
  shownErrors = t.errors
  const { run, open, key, waitFor, click, fill, menuOf, press, type } = t
  const soon = (test, what = '') => until(async () => test(), what).then(() => true, () => false)
  const rows = () => run(`[...document.querySelectorAll('.row')].map((r) => r.querySelector('input')?.value ?? ({ true: '▾', false: '▸' }[r.ariaExpanded] ?? '') + r.textContent).join()`)
  const title = () => run(`document.querySelector('header .title')?.textContent ?? ''`)
  const seen = (text) => soon(() => run(`document.body.textContent.includes(${JSON.stringify(text)})`))
  const call = (method, ...args) =>
    run(`window.mynotes[${JSON.stringify(method)}](...${JSON.stringify(args)}).then((r) => r ?? 'ok', (e) => 'ERRO ' + e.message)`)
  await t.ready()
  // Os avisos da lista de arquivos que chegam à tela, do começo ao fim da bateria.
  await run(`window.lists = []; window.mynotes.onVaultEvent((e) => { if (e.type === 'files' || e.type === 'files-changed') window.lists.push([e.type, e.files.length, (e.gone ?? []).length, e.folders.length, (e.goneFolders ?? []).length].join(' ')) }); 0`)
  const lists = () => run(`window.lists`)

  // Árvore
  check('a árvore mostra pastas vazias e esconde as com ponto', (await rows()) === '▸Pasta,▸Vazia,Alvo,Foto.png,Gêmea,Links,Quadro', await rows())

  // Renomear pelo menu, com links
  const before = { links: read('Links.md'), canvas: read('Quadro.canvas') }
  await open('Links')
  await menuOf('Alvo')
  await click('Renomear')
  await fill("D'Ávila")
  check('renomear avisa quantos arquivos mudaram', await seen('Links atualizados em 3 arquivos.'))
  const expected = before.links
    .replace("'[[Alvo]]'", "'[[D''Ávila]]'")
    .replace('---\r\n[[Alvo]] [[alvo#Parte|apelido]] ![[Alvo.md]]', "---\r\n[[D'Ávila]] [[D'Ávila#Parte|apelido]] ![[D'Ávila.md]]")
    .replace('[[Alvo\\|x]]', "[[D'Ávila\\|x]]")
  check('os links mudam e o resto da nota fica igual, inclusive o código', read('Links.md') === expected, JSON.stringify(read('Links.md')))
  check('a nota que cita a si mesma também muda', read("D'Ávila.md") === "alvo, cita a si mesma: [[D'Ávila]]\n" && read('Alvo.md') === null)
  const canvas = before.canvas.replace('"file":"Alvo.md"', `"file":"D'Ávila.md"`).replace('e [[Alvo]]', "e [[D'Ávila]]")
  check('os cartões do canvas mudam, sem reformatar o arquivo', read('Quadro.canvas') === canvas, read('Quadro.canvas'))
  check('a nota aberta mostra os links novos', await seen("D'Ávila#Parte") || (await seen('apelido')))
  check('links inversos acompanham o nome novo', (await soon(async () => (await call('backlinks', "D'Ávila.md")).length === 3)), JSON.stringify(await call('backlinks', "D'Ávila.md")))
  const found = await run(`window.mynotes.search('avila').then((r) => r.hits.map((h) => h.path).join())`)
  check('a busca acha pelo nome novo', found.includes("D'Ávila.md") && !found.includes('Alvo.md'), found)

  // Nomes recusados
  await menuOf('Links')
  await click('Renomear')
  await fill('a/b')
  check('nome inválido mostra o motivo e mantém o campo aberto', (await seen('O nome não pode ter')) && existsSync(at('Links.md')))
  await fill('Gêmea')
  check('nome em uso é recusado', (await seen('Já existe "Gêmea.md"')) && read('Gêmea.md') === 'a da raiz\n')
  key('Escape')
  await waitFor(`!document.querySelector('.name-input')`, 'fechar campo')
  await menuOf('Links')
  await click('Renomear')
  await fill('links')
  check('mudar só maiúsculas funciona', await soon(() => listing().includes('links.md')), listing())
  check('e não duplica na árvore', (await soon(async () => (await rows()).includes('links'))) && (await sleep(500), (await rows()).split(',').filter((r) => r.toLowerCase() === 'links').length === 1), await rows())

  // Nomes repetidos e pastas
  const moved = await call('move', 'Pasta/Sub', 'Vazia/Fundo')
  const text = read('links.md')
  check('mover uma pasta corrige só os links com caminho', text.includes('[[Vazia/Fundo/Funda]] [[Funda]] [[Gêmea]] [[Pasta/Gêmea]]') && moved.updated === 2, `${JSON.stringify(moved)} ${text}`)
  check('o cartão acompanha a pasta', read('Quadro.canvas').includes('"Vazia/Fundo/Funda.md"'))
  await call('move', 'Gêmea.md', 'Vazia/Gêmea.md')
  check('com nomes repetidos, o link passa a usar o caminho', read('links.md').includes('[[Vazia/Gêmea]] [[Pasta/Gêmea]]'), read('links.md'))
  check('uma pasta não vai para dentro dela mesma', String(await call('move', 'Vazia', 'Vazia/Fundo/Vazia')).includes('dentro dela mesma'))
  const outside = []
  for (const args of [['move', 'links.md', '../fora.md'], ['move', '../segredo.md', 'x.md'], ['createFile', '../fora.md'], ['createFile', '.obsidian/x.md'], ['trash', '.obsidian'], ['trash', ''], ['restore', '../..'], ['purge', ['..']], ['createFile', 'x.exe'], ['showInFolder', '../segredo.md']]) {
    const answer = await call(...args)
    if (!String(answer).startsWith('ERRO')) outside.push(args.join(' '))
  }
  check('nada é criado, movido ou apagado fora do cofre', !outside.length && !existsSync(join(vault, '../fora.md')) && existsSync(join(vault, '../segredo.md')), outside.join(' | '))

  // Mover pela janela
  await menuOf('links')
  await click('Mover para…')
  await fill('pasta')
  check('mover pela janela', await soon(() => existsSync(at('Pasta/links.md'))), listing())
  check('a nota aberta acompanha o arquivo movido', (await title()) === 'links')
  await run(`document.querySelector('.cm-content').focus()`)
  key('End', ['control'])
  await type('zz')
  check('e continua gravando no lugar novo', (await soon(() => read('Pasta/links.md')?.endsWith('zz'))) && !existsSync(at('links.md')))

  // Renomear com duplo clique, com o mouse de verdade
  for (const [name, text] of [['Dc página.md', 'x'], ['Dc canvas.canvas', '{"nodes":[],"edges":[]}'], ['Dc tempo.timeline', '{"nodes":[]}'], ['Dc base.base', 'views:\n  - type: table\n    name: T\n']]) writeFileSync(at(name), text)
  mkdirSync(at('Dc pasta'))
  const spot = async (name) => {
    const code = `[...document.querySelectorAll('.row')].find((b) => (b.querySelector('.ellipsis') ?? b).textContent === ${JSON.stringify(name)})`
    await waitFor(code, name)
    const box = await run(`(() => { const e = ${code}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + 60), y: Math.round(r.y + 14) } })()`)
    await sleep(60)
    return box
  }
  const press2 = async (name) => {
    const place = await spot(name)
    for (const clickCount of [1, 2]) {
      for (const type of ['mouseDown', 'mouseUp']) t.page.sendInputEvent({ type, ...place, button: 'left', clickCount })
      await sleep(80)
    }
  }
  for (const [name, extension] of [['Dc página', '.md'], ['Dc canvas', '.canvas'], ['Dc tempo', '.timeline'], ['Dc base', '.base'], ['Dc pasta', '']]) {
    await press2(name)
    await waitFor(`document.activeElement?.closest('.tree .name-input')`, `campo de ${name}`)
    // O arquivo ainda está abrindo: ele não pode tirar o cursor do campo.
    await sleep(400)
    check(`duplo clique em ${name} abre o campo, que continua aberto`, await run(`!!document.activeElement?.closest('.tree .name-input') && document.activeElement.value === ${JSON.stringify(name)}`), await run(`document.activeElement.className`))
    await fill(`${name} novo`)
    check('e muda o nome', await soon(() => existsSync(at(`${name} novo${extension}`)) && !existsSync(at(name + extension))), listing())
  }
  check('a pasta continua como estava', await soon(async () => (await rows()).includes('▸Dc pasta novo')), await rows())
  check('cada arquivo abriu uma vez só', await run(`new Set([...document.querySelectorAll('[role=tab]')].map((t) => t.textContent)).size === document.querySelectorAll('[role=tab]').length`))
  for (const name of ['Dc página novo.md', 'Dc canvas novo.canvas', 'Dc tempo novo.timeline', 'Dc base novo.base', 'Dc pasta novo']) rmSync(at(name), { recursive: true })
  await soon(async () => !(await rows()).includes('Dc '))

  // Links no formato [texto](nota.md)
  for (const folder of ['Md/Sub', 'Md/Outra']) mkdirSync(at(folder), { recursive: true })
  const mdText = '\uFEFF---\r\na: 1\r\n---\r\n[texto](Md%20alvo.md "título") `[x](Md%20alvo.md)`  \r\n![foto](<Sub/Md foto.png>)\n[raiz](Md/Md%20alvo.md#Parte) [fora](https://a.b/Md%20alvo.md) [falta](Nada.md)\r\n\r\n'
  const mdFiles = { 'Md/Md alvo.md': '# Parte\n[volta](./Md%20origem.md)\n', 'Md/Md origem.md': mdText, 'Md/Sub/Md foto.png': readFileSync(join(vault, '../cofre-canvas/Ponto.png')), 'Md fora.md': '[a](Md/Md%20alvo.md)\r\n[b](Alvo.md)\n', 'Md quadro.canvas': '{"nodes":[{"id":"1","type":"text","text":"[a](Md/Md%20alvo.md)","x":0,"y":0,"width":200,"height":100}],\n "edges":[]}' }
  for (const [name, content] of Object.entries(mdFiles)) writeFileSync(at(name), content)
  const inverse = async (path) => [await call('backlinks', path)].flat().join()
  check('links inversos contam os links Markdown', await soon(async () => (await inverse('Md/Md alvo.md')) === 'Md fora.md,Md quadro.canvas,Md/Md origem.md'), await inverse('Md/Md alvo.md'))
  check('e as imagens', (await inverse('Md/Sub/Md foto.png')) === 'Md/Md origem.md', await inverse('Md/Sub/Md foto.png'))
  await waitFor(`[...document.querySelectorAll('.row')].some((r) => r.textContent === 'Md' && r.ariaExpanded === 'false')`, 'pasta Md')
  await click('Md')
  await open('Md origem')
  check('a imagem relativa aparece', await soon(() => run(`document.querySelector('.lp-image')?.src.includes('Sub/Md%20foto.png') ?? false`)))
  await run(`document.querySelector('.cm-content').focus()`)
  key('End', ['control'])
  await type('ainda não salvo')
  const unsaved = read('Md/Md origem.md') === mdText
  await menuOf('Md alvo')
  await click('Renomear')
  await fill('Água (1)')
  check('renomear corrige os links Markdown', await seen('Links atualizados em 3 arquivos.'))
  const mdNew = mdText.replace('(Md%20alvo.md "', '(Água%20%281%29.md "').replace('(Md/Md%20alvo.md#', '(Md/Água%20%281%29.md#') + 'ainda não salvo'
  check('a nota aberta não perde o texto que ainda não estava salvo', unsaved && read('Md/Md origem.md') === mdNew, `${unsaved} ${JSON.stringify(read('Md/Md origem.md'))}`)
  check('e os outros arquivos só mudam no endereço', read('Md fora.md') === '[a](Md/Água%20%281%29.md)\r\n[b](Alvo.md)\n' && read('Md quadro.canvas') === mdFiles['Md quadro.canvas'].replace('Md%20alvo', 'Água%20%281%29'), read('Md quadro.canvas'))
  await waitFor(`document.querySelector('[data-target="Md/Água (1).md"]')`, 'nota com o link novo')
  await run(`document.querySelector('.cm-editor').dataset.antigo = '1'`)
  const mdMoved = await call('move', 'Md/Md origem.md', 'Md/Outra/Md origem.md')
  const mdThere = mdNew.replace('(Água%20', '(../Água%20').replace('<Sub/', '<../Sub/')
  check('mover a nota corrige os links relativos dela', read('Md/Outra/Md origem.md') === mdThere && read('Md/Água (1).md') === '# Parte\n[volta](./Outra/Md%20origem.md)\n' && mdMoved.updated === 2, `${JSON.stringify(mdMoved)} ${JSON.stringify(read('Md/Outra/Md origem.md'))}`)
  // A nota aberta recebe os links novos sem ser desmontada, para quem está escrevendo nela.
  await t.saved()
  check('sem desmontar a nota que está na tela', await run(`document.querySelector('.cm-editor').dataset.antigo === '1'`))
  await run(`document.querySelector('.cm-content').focus()`)
  key('End', ['control'])
  await type('!')
  check('a nota movida continua gravando, sem conflito', await soon(() => read('Md/Outra/Md origem.md') === `${mdThere}!`), JSON.stringify(read('Md/Outra/Md origem.md')))
  const mdFolder = await call('move', 'Md', 'Projeto é/Md')
  check('mover a pasta só muda os links que deixariam de funcionar', read('Projeto é/Md/Água (1).md') === '# Parte\n[volta](./Outra/Md%20origem.md)\n' && read('Projeto é/Md/Outra/Md origem.md') === `${mdThere}!`.replace('(Md/Água', '(Projeto%20é/Md/Água') && read('Md fora.md') === '[a](Projeto%20é/Md/Água%20%281%29.md)\r\n[b](Alvo.md)\n' && mdFolder.updated === 3, `${JSON.stringify(mdFolder)} ${JSON.stringify(read('Projeto é/Md/Outra/Md origem.md'))}`)
  check('os links inversos acompanham a pasta', await soon(async () => (await inverse('Projeto é/Md/Água (1).md')) === 'Md fora.md,Md quadro.canvas,Projeto é/Md/Outra/Md origem.md'), await inverse('Projeto é/Md/Água (1).md'))
  const mdLink = `document.querySelector('[data-target="Projeto é/Md/Água (1).md"]')`
  await waitFor(mdLink, 'link relativo na tela')
  await run(`${mdLink}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  check('clicar num link relativo abre a nota certa', await soon(async () => (await title()) === 'Água (1)'), await title())
  await open('links')
  for (const name of ['Projeto é', 'Md fora.md', 'Md quadro.canvas']) rmSync(at(name), { recursive: true })
  await soon(async () => !/Projeto|Md /.test(await rows()))
  await open('links')

  // Arrastar
  const drag = (from, to) =>
    run(`(() => {
      const row = (n) => [...document.querySelectorAll('.row')].find((b) => b.textContent === n)
      const data = new DataTransfer()
      const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: el.getBoundingClientRect().x + 60, clientY: el.getBoundingClientRect().y + 14 }))
      fire(row(${JSON.stringify(from)}), 'dragstart'); fire(row(${JSON.stringify(to)}), 'dragover'); fire(row(${JSON.stringify(to)}), 'drop')
    })()`)
  await drag('Foto.png', 'Vazia')
  check('arrastar move para a pasta', await soon(() => existsSync(at('Vazia/Foto.png'))), listing())

  // O arrasto por etapas, com o que aparece no caminho
  await run(`(() => {
    const row = (n) => [...document.querySelectorAll('.row')].find((b) => b.textContent === n)
    window.arrasto = new DataTransfer()
    window.fire = (n, type, down = 0.5, right = 60) => { const el = n ? row(n) : document.querySelector('.tree'); const r = el.getBoundingClientRect()
      el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: window.arrasto, clientX: r.x + right, clientY: r.y + (n ? r.height * down : 14) })) }
  })()`)
  const fire = async (name, type, down, right) => {
    await run(`window.fire(${[name, type, down, right].map((v) => JSON.stringify(v) ?? "undefined").join()})`)
    await sleep(60)
  }
  const state = () =>
    run(`(() => {
      const label = document.querySelector('.drag-label:not([hidden])'); const line = document.querySelector('.row[data-line]')
      return [label?.textContent ?? '', document.querySelector('.row.drop')?.textContent ?? '', line ? line.dataset.line + ' ' + line.textContent : '', document.querySelector('.row[data-dragged]')?.textContent ?? ''].join('|')
    })()`)
  const shows = async (name, wanted) => check(name, await soon(async () => (await state()) === wanted), await state())
  const isOpen = (name) => run(`[...document.querySelectorAll('.row')].find((b) => b.textContent === ${JSON.stringify(name)}).ariaExpanded === 'true'`)
  const setOpen = async (name, wanted) => {
    if ((await isOpen(name)) !== wanted) await click(name)
    await soon(async () => (await isOpen(name)) === wanted)
  }
  mkdirSync(at('Zona/Dentro'), { recursive: true })
  for (const name of ['Zona/Abelha.md', 'Zona/Zebra.md', 'Marca.md']) writeFileSync(at(name), 'x')
  await soon(async () => /Zona/.test(await rows()) && /Marca/.test(await rows()))
  const names = () => run(`[...document.querySelectorAll('.row')].map((r) => r.textContent).join()`)
  const inside = async (folder) => {
    const all = await run(`(() => {
      const rows = [...document.querySelectorAll('.row')]; const depth = (r) => +r.style.getPropertyValue('--depth')
      const at = rows.findIndex((r) => r.textContent === ${JSON.stringify(folder)}); const out = []
      if (at < 0) return ''
      for (const r of rows.slice(at + 1)) { if (depth(r) <= depth(rows[at])) break; if (depth(r) === depth(rows[at]) + 1) out.push(r.textContent) }
      return out.join()
    })()`)
    return all
  }
  const order = () => JSON.parse(read('.mynotes/ordem.json') ?? '{}')
  const holds = async (name, folder, wanted) => check(name, await soon(async () => (await inside(folder)) === wanted), `${await inside(folder)}  no disco: ${read('.mynotes/ordem.json')?.replace(/\s+/g, ' ')}`)
  await setOpen('Zona', false)
  await fire('Marca', 'dragstart')
  await fire('Zona', 'dragover')
  await shows('arrastando, a etiqueta segue o mouse e a pasta fica contornada', 'Marca|Zona||Marca')
  check('parar em cima abre a pasta', await soon(() => isOpen('Zona')))
  await fire('Zona', 'dragover')
  await shows('no meio de uma pasta, vai para o alto dela', 'Marca|Zona|before Dentro|Marca')
  await fire('Zebra', 'dragover', 0.2)
  await shows('entre dois arquivos, a linha mostra o lugar', 'Marca|Zona|before Zebra|Marca')
  if (process.env.MYNOTES_FOTOS) {
    await sleep(300)
    writeFileSync(`${process.env.MYNOTES_FOTOS}/arrastar.png`, (await t.page.capturePage()).toPNG())
  }
  await fire('Marca', 'dragover')
  await shows('em cima dele mesmo, não há destino', 'Marca|||Marca')
  await fire('Zebra', 'dragover', 0.2)
  await fire('Zebra', 'drop', 0.2)
  await holds('soltar leva para onde a linha mostrava', 'Zona', 'Dentro,Abelha,Marca,Zebra')
  await shows('e tudo some', '|||')
  check('a ordem fica no cofre', await soon(() => order().Zona?.join() === 'Dentro,Abelha.md,Marca.md,Zebra.md'), JSON.stringify(order()))

  // Mudar só a ordem
  const drop = async (from, to, down, right) => {
    await fire(from, 'dragstart')
    await fire(to, 'dragover', down, right)
    await fire(to, 'drop', down, right)
  }
  await drop('Zebra', 'Abelha', 0.2)
  await holds('na mesma pasta, o arquivo sobe', 'Zona', 'Dentro,Zebra,Abelha,Marca')
  await drop('Zebra', 'Marca', 0.8)
  await holds('e desce até o fim', 'Zona', 'Dentro,Abelha,Marca,Zebra')
  await drop('Dentro', 'Marca', 0.8)
  await holds('uma pasta também fica entre arquivos', 'Zona', 'Abelha,Marca,Dentro,Zebra')
  await fire('Marca', 'dragstart')
  await fire('Dentro', 'dragover', 0.1)
  await shows('onde ele já está, não há destino', 'Marca|||Marca')
  await fire('Marca', 'dragend')
  await fire('Zona', 'dragstart')
  await fire('Dentro', 'dragover')
  await shows('uma pasta não entra nela mesma', 'Zona|||Zona')
  await fire('Zona', 'dragend')
  await shows('desistir limpa a tela', '|||')

  // O que é novo fica em cima
  writeFileSync(at('Zona/Nova.md'), 'x')
  await holds('um arquivo novo fica no topo da pasta', 'Zona', 'Nova,Abelha,Marca,Dentro,Zebra')
  await menuOf('Zona')
  await click('Nova pasta')
  await fill('Caixa')
  await holds('uma pasta criada no app também, e o nome não muda o lugar', 'Zona', 'Caixa,Nova,Abelha,Marca,Dentro,Zebra')
  await call('createFile', 'Topo.md')
  check('na raiz, a mesma regra', await soon(async () => (await names()).startsWith('Topo,')), await names())
  await menuOf('Abelha')
  await click('Excluir')
  await holds('excluir não mexe nos outros', 'Zona', 'Caixa,Nova,Marca,Dentro,Zebra')
  await click('Desfazer')
  await holds('e desfazer devolve ao mesmo lugar', 'Zona', 'Caixa,Nova,Abelha,Marca,Dentro,Zebra')
  await call('move', 'Zona', 'Zona 2')
  await holds('a ordem acompanha a pasta que muda de nome', 'Zona 2', 'Caixa,Nova,Abelha,Marca,Dentro,Zebra')
  await call('move', 'Zona 2', 'Zona')
  await holds('e volta com ela', 'Zona', 'Caixa,Nova,Abelha,Marca,Dentro,Zebra')

  // Organizar uma pasta
  const sortButton = (name) => `[...document.querySelectorAll('.tree-row > .icon')].find((b) => b.ariaLabel === 'Organizar ${name}')`
  check('só as pastas têm o botão de organizar', await run(`!!${sortButton('Zona')} && [...document.querySelectorAll('.tree-row > .icon')].every((b) => b.parentElement.querySelector('.row').ariaExpanded !== null)`))
  const { utimesSync } = require('node:fs')
  for (const [i, name] of ['Marca', 'Zebra', 'Abelha', 'Nova'].entries()) utimesSync(at(`Zona/${name}.md`), 1e9, 1.7e9 - i * 1000)
  const organize = async (label) => {
    await run(`${sortButton('Zona')}.click()`)
    await waitFor(`document.querySelector('.menu')`, 'menu')
    await click(label)
  }
  await organize('Nome (Z a A)')
  await holds('por nome, com as pastas primeiro', 'Zona', 'Dentro,Caixa,Zebra,Nova,Marca,Abelha')
  await click('Desfazer')
  await holds('dá para desfazer', 'Zona', 'Caixa,Nova,Abelha,Marca,Dentro,Zebra')
  await organize('Modificação (mais recentes)')
  await soon(async () => (await inside('Zona')).endsWith('Nova'))
  check('por data de modificação', (await inside('Zona')).endsWith(',Marca,Zebra,Abelha,Nova'), await inside('Zona'))
  await organize('Criação (mais antigas)')
  await soon(async () => /^Dentro.*Nova$/.test(await inside('Zona')))
  check('por data de criação', /^Dentro,Caixa,(Marca,Abelha,Zebra|Abelha,Marca,Zebra|Abelha,Zebra,Marca),Nova$/.test(await inside('Zona')), await inside('Zona'))
  if (process.env.MYNOTES_FOTOS) {
    await run(`${sortButton('Zona')}.focus(), ${sortButton('Zona')}.click()`)
    await sleep(400)
    writeFileSync(`${process.env.MYNOTES_FOTOS}/organizar.png`, (await t.page.capturePage()).toPNG())
    key('Escape')
    await waitFor(`!document.querySelector('.menu')`, 'menu fechado')
  }
  await organize('Nome (A a Z)')
  await drop('Abelha', 'Zebra', 0.8)
  await holds('depois de organizar, a ordem continua livre', 'Zona', 'Caixa,Dentro,Marca,Nova,Zebra,Abelha')

  // Outro computador. O arrastar precisa estar no disco: uma mudança daqui ainda por gravar vale mais que a de fora, na mesma pasta.
  check('o arrastar chega ao disco', await soon(() => order().Zona?.at(-1) === 'Abelha.md'), JSON.stringify(order().Zona))
  const there = order()
  writeFileSync(at('.mynotes/ordem.json'), '{"Zo')
  await sleep(400)
  check('um arquivo de ordem pela metade não muda nada', (await inside('Zona')) === 'Caixa,Dentro,Marca,Nova,Zebra,Abelha')
  writeFileSync(at('.mynotes/ordem.json'), JSON.stringify({ ...there, Zona: ['Zebra.md', 'Caixa', 'Dentro', 'Marca.md', 'Nova.md', 'Abelha.md'], Outra: ['x'] }))
  await holds('a ordem mudada em outro computador vale na hora', 'Zona', 'Zebra,Caixa,Dentro,Marca,Nova,Abelha')
  await drop('Zebra', 'Abelha', 0.8)
  check('gravar mantém o que veio de fora', await soon(() => order().Zona?.at(-1) === 'Zebra.md' && order().Outra?.join() === 'x'), JSON.stringify(order()))

  // Sair da pasta pelo fim dela, e o vazio embaixo
  await fire('Marca', 'dragstart')
  await fire('Zebra', 'dragover', 0.8, 60)
  await shows('no fim de uma pasta, fica nela', `Marca|Zona|${(await state()).split('|')[2]}|Marca`)
  await fire('Zebra', 'dragover', 0.8, 10)
  await shows('com o mouse à esquerda, sai dela', `Marca||${(await state()).split('|')[2]}|Marca`)
  await fire('', 'dragover')
  check('o vazio embaixo é o fim da raiz', await soon(async () => /^Marca\|\|after .+\|Marca$/.test(await state())), await state())
  await fire('', 'drop')
  check('e soltar ali move para ela', await soon(async () => existsSync(at('Marca.md')) && (await names()).endsWith(',Marca')), await names())
  rmSync(at('Topo.md'))
  rmSync(at('Marca.md'))
  rmSync(at('Zona'), { recursive: true })
  await soon(async () => !/Zona|Marca/.test(await rows()))

  // Criar
  await click('Quadro')
  await waitFor(`document.querySelector('.react-flow__node')`, 'canvas na tela')
  await sleep(300)
  await press('Nova nota')
  await fill('Ideia nova')
  check('nota nova já pede o título', (await soon(() => read('Ideia nova.md') === '')) && (await soon(async () => (await title()) === 'Ideia nova')), listing())
  await waitFor(`document.activeElement?.classList.contains('cm-content')`, 'foco no texto')
  await type('oi ')
  await t.page.insertText('[[Nota pelo link]]')
  // Com o cursor em outra linha, o link fica clicável.
  key('Return')
  await type('fim')
  await soon(() => read('Ideia nova.md').endsWith('fim'))
  const target = `document.querySelector('[data-target="Nota pelo link"]')`
  if (await waitFor(target, 'link').catch(() => false)) await run(`${target}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  check('clicar num link sem nota cria a nota', await soon(() => read('Nota pelo link.md') === ''), listing())
  await press('Nova pasta')
  await fill('Projetos')
  check('pasta nova já pede o nome', await soon(() => existsSync(at('Projetos'))), listing())
  await menuOf('Projetos')
  await click('Novo canvas')
  key('Escape')
  check('canvas novo dentro da pasta', await soon(() => read('Projetos/Sem título.canvas')?.includes('"nodes"')), listing('Projetos'))
  check('o canvas novo abre', await soon(() => run(`!!document.querySelector('.react-flow')`)))
  check('criar de novo não sobrescreve', (await call('createFile', 'Ideia nova.md')) === 'Ideia nova 1.md' && read('Ideia nova.md').includes('oi'))
  await soon(async () => (await rows()).includes('Ideia nova 1'))
  await menuOf('Ideia nova')
  await click('Duplicar')
  check('duplicar cria uma cópia numerada', await soon(() => read('Ideia nova 2.md') === read('Ideia nova.md')), listing())

  // Lixeira
  await open('Ideia nova')
  const kept = read('Ideia nova.md')
  await menuOf('Ideia nova')
  await click('Excluir')
  check('excluir tira do cofre e fecha a nota', (await soon(() => !existsSync(at('Ideia nova.md')))) && (await soon(async () => (await title()) === '')))
  await click('Desfazer')
  check('desfazer traz de volta igual', await soon(() => read('Ideia nova.md') === kept), listing())
  await call('trash', 'Vazia')
  check('uma pasta vai inteira para a lixeira', !existsSync(at('Vazia')) && (await call('listTrash'))[0].path === 'Vazia')
  writeFileSync(at('Pasta/some.md'), 'primeiro')
  await call('trash', 'Pasta/some.md')
  writeFileSync(at('Pasta/some.md'), 'segundo')
  await press('Lixeira')
  check('a lixeira lista os itens', (await seen('Pasta Vazia')) && (await seen('some')))
  const items = await call('listTrash')
  check('restaurar não passa por cima de outro arquivo', (await call('restore', items.find((i) => i.path === 'Pasta/some.md').id)) === 'Pasta/some 1.md' && read('Pasta/some.md') === 'segundo' && read('Pasta/some 1.md') === 'primeiro')
  await call('trash', 'Pasta/some.md')
  renameSync(at('Pasta'), at('Pasta antiga'))
  check('restaurar recria a pasta de origem', (await call('restore', (await call('listTrash')).find((i) => i.path === 'Pasta/some.md').id)) === 'Pasta/some.md' && read('Pasta/some.md') === 'segundo')
  mkdirSync(at('.mynotes/trash/sem-dados/Um/Dois'), { recursive: true })
  writeFileSync(at('.mynotes/trash/sem-dados/Um/Dois/n.md'), 'n')
  check('item sem dados ainda mostra a origem', (await call('listTrash')).some((i) => i.path === 'Um/Dois/n.md'))
  await click('Fechar')
  await waitFor(`!document.querySelector('dialog')`, 'fechar lixeira')
  await press('Lixeira')
  await click('Esvaziar lixeira')
  check('esvaziar pede confirmação', (await seen('Não dá para desfazer')) && (await call('listTrash')).length === 2, JSON.stringify(await call('listTrash')))
  await run(`document.querySelector('dialog[open] .danger').click()`)
  check('esvaziar apaga de vez', await soon(() => readdirSync(at('.mynotes/trash')).length === 0))
  await run(`document.querySelector('dialog[open]').close()`)

  // Uma pasta com muitos itens mostra os primeiros 50
  mkdirSync(at('Muitos'))
  const numbered = (i) => `P${String(i).padStart(3, '0')}`
  for (let i = 1; i <= 100; i++) writeFileSync(at(`Muitos/${numbered(i)}.md`), 'x')
  await soon(async () => /Muitos/.test(await rows()))
  await setOpen('Muitos', true)
  const scroller = `document.querySelector('.tree .list')`
  const more = () => run(`document.querySelector('.row.more')?.textContent ?? ''`)
  /** Os nomes da pasta, rolando a árvore, que só monta o que está à vista. */
  const whole = () =>
    run(`(async () => { const list = ${scroller}; const was = list.scrollTop; const seen = new Set(); for (let y = 0; ; y += 280) { list.scrollTop = y; await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); for (const r of document.querySelectorAll('.row')) if (/^P\\d/.test(r.textContent)) seen.add(r.textContent); if (y > list.scrollHeight) break } list.scrollTop = was; await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); return [...seen] })()`)
  const toMore = async () => {
    for (let y = 0; y < 6000 && !(await more()); y += 280) {
      await run(`${scroller}.scrollTop = ${y}`)
      await sleep(40)
    }
  }
  const top = () => run(`${scroller}.scrollTop`)
  check('com 100 itens, a pasta mostra todos', (await whole()).length === 100, `${(await whole()).length}`)
  writeFileSync(at('Muitos/P101.md'), 'x')
  await soon(async () => (await whole()).length === 50)
  let names50 = await whole()
  check('com mais de 100, só os primeiros 50, com o novo no topo', names50.join() === ['P101', ...Array.from({ length: 49 }, (_, i) => numbered(i + 1))].join(), names50.join())
  await toMore()
  check('e uma linha diz quantos faltam', (await more()) === 'Ver todos os 51 restantes', await more())
  await run(`document.querySelector('.row.more').scrollIntoView({ block: 'center' })`)
  await sleep(100)
  if (process.env.MYNOTES_FOTOS) writeFileSync(`${process.env.MYNOTES_FOTOS}/muitos.png`, (await t.page.capturePage()).toPNG())
  const place = await top()
  await run(`document.querySelector('.row.more').click()`)
  check('clicar nela mostra todos, sem rolar a árvore', (await soon(async () => !(await more()).startsWith('Ver'))) && (await top()) === place, `${place} ${await top()}`)
  check('os 101', (await whole()).length === 101, `${(await whole()).length}`)
  await toMore()
  const at1 = await run(`document.querySelector('.row.more').getBoundingClientRect().top`)
  check('no fim, a linha vira "Mostrar menos"', (await more()) === 'Mostrar menos', await more())
  await run(`document.querySelector('.row.more').click()`)
  await soon(async () => (await more()).startsWith('Ver'))
  const at2 = await run(`document.querySelector('.row.more')?.getBoundingClientRect().top ?? -1`)
  check('que volta aos 50, com a linha no mesmo lugar da tela', (await whole()).length === 50 && Math.abs(at1 - at2) < 2, `${at1} ${at2} ${(await whole()).length}`)
  // O que está em uso não se esconde
  await run(`${scroller}.scrollTop = 0`)
  key('o', ['control'])
  await fill('P077')
  await soon(async () => (await title()) === 'P077')
  names50 = await whole()
  check('o arquivo aberto aparece mesmo depois dos 50', names50.length === 51 && names50.at(-1) === 'P077', names50.join())
  await toMore()
  check('e a conta desconta ele', (await more()) === 'Ver todos os 50 restantes', await more())
  await toMore()
  await run(`document.querySelector('.row.more').focus()`)
  key('Return')
  check('pelo teclado, o foco segue no primeiro que apareceu', await soon(() => run(`/^P050$/.test(document.activeElement.textContent)`)), await run(`document.activeElement.textContent`))
  await toMore()
  await run(`document.querySelector('.row.more').click()`)
  await toMore()
  // Soltar um arquivo na linha o deixa à vista
  const dragged = await run(`(() => { const rows = [...document.querySelectorAll('.row')]; return rows.find((r) => /^P04/.test(r.textContent)).textContent })()`)
  await fire(dragged, 'dragstart')
  await fire(await more(), 'dragover')
  check('arrastar até a linha mostra onde vai ficar', (await state()).includes('before Ver todos'), await state())
  await fire(await more(), 'drop')
  check('e o item solto ali continua à vista', await soon(async () => { const now = await whole(); return now.includes(dragged) && now.at(-1) === dragged }), (await whole()).join())
  // A árvore vai até o arquivo aberto quando ele muda, e depois não pula mais para ele
  const inView = () =>
    run(`(() => { const row = document.querySelector('.tree .row.current'); if (!row) return false; const a = row.getBoundingClientRect(); const b = ${scroller}.getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom })()`)
  const stays = async () => {
    await t.still(`${scroller}.scrollTop`)
    return (await top()) === 0
  }
  await run(`${scroller}.scrollTop = 0`)
  key('o', ['control'])
  await fill('P060')
  await soon(async () => (await title()) === 'P060')
  check('abrir um arquivo traz a linha dele para a tela', (await soon(inView)) && (await top()) > 0, `${await top()}`)
  mkdirSync(at('Acima'))
  for (const name of ['um', 'dois', 'três']) writeFileSync(at(`Acima/${name}.md`), 'x')
  // Volta ao alto antes de cada passo, para um pulo não esconder as linhas do passo seguinte.
  const toTop = () => run(`${scroller}.scrollTop = 0`)
  await soon(async () => (await toTop(), /Acima/.test(await rows())))
  const above = (await names()).split(',')
  await setOpen('Acima', true)
  await soon(async () => /três/.test(await rows()))
  check('abrir uma pasta acima do arquivo aberto não rola a árvore', (await stays()) && above.indexOf('Acima') < above.indexOf('Muitos') && !(await inView()), `${await top()} ${above.slice(0, 6).join()}`)
  await toTop()
  await setOpen('Muitos', false)
  await setOpen('Muitos', true)
  check('nem fechar e abrir a pasta dele', await stays(), `${await top()}`)
  await toTop()
  await menuOf('um')
  await click('Renomear')
  await fill('primeiro')
  const renamed = await soon(async () => existsSync(at('Acima/primeiro.md')) && (await names()).split(',').includes('primeiro'))
  check('nem renomear outro arquivo', renamed && (await stays()), `${await top()} ${renamed}`)
  rmSync(at('Acima'), { recursive: true })
  await soon(async () => !/Acima/.test(await rows()))

  await run(`${scroller}.scrollTop = 0`)
  await soon(async () => /Muitos/.test(await rows()))
  rmSync(at('Muitos'), { recursive: true })
  await soon(async () => !/Muitos/.test(await rows()))

  // Renomear enquanto o índice lê muita coisa
  // Notas com texto, para o índice ficar ocupado tempo bastante.
  const filling = 'palavra '.repeat(300)
  mkdirSync(at('Cheia'))
  for (let i = 0; i < 4000; i++) writeFileSync(at(`Cheia/n${i}.md`), `nota ${i}\n${filling}\n`)
  await waitFor(`/Indexando/.test(document.querySelector('.index-status')?.textContent)`, 'índice ocupado', 30_000)
  const times = await run(`(async () => {
    const start = performance.now()
    const moved = window.mynotes.move('Cheia/n1.md', 'Cheia/renomeada.md').then(() => performance.now() - start)
    const { hash } = await window.mynotes.readFile('Cheia/n2.md')
    const wrote = await window.mynotes.writeFile('Cheia/n2.md', 'gravada\\n', hash).then(() => performance.now() - start)
    const busy = /Indexando/.test(document.querySelector('.index-status')?.textContent)
    return { busy, wrote: Math.round(wrote), moved: Math.round(await moved) }
  })()`)
  check('renomear com o índice ocupado não segura as gravações', times.busy && times.wrote < times.moved && read('Cheia/n2.md') === 'gravada\n', JSON.stringify(times))
  check('e o nome muda quando o índice termina', existsSync(at('Cheia/renomeada.md')) && !existsSync(at('Cheia/n1.md')))
  rmSync(at('Cheia'), { recursive: true })
  await soon(async () => !/Cheia/.test(await rows()))

  // A lista de arquivos chega inteira só ao abrir o cofre
  const sent = (await lists()).length
  writeFileSync(at('Uma a mais.md'), 'x')
  await soon(async () => /Uma a mais/.test(await rows()))
  check('um arquivo criado chega à tela sozinho, sem a lista inteira', (await lists()).slice(sent).join() === 'files-changed 1 0 0 0', (await lists()).slice(sent).join())
  rmSync(at('Uma a mais.md'))
  await soon(async () => !/Uma a mais/.test(await rows()))
  check('e um apagado também', (await lists()).slice(sent + 1).join() === 'files-changed 0 1 0 0', (await lists()).slice(sent + 1).join())
  check('em toda a bateria, a lista inteira não foi mandada de novo', sent > 20 && (await lists()).every((list) => list.startsWith('files-changed')), `${sent} ${(await lists()).filter((list) => !list.startsWith('files-changed')).join()}`)

  // Nomes que já estragaram um link, uma base ou um canvas
  mkdirSync(at('Copa'))
  const mac = 'Cafe\u0301.md'
  const made = {
    'Copa/Mar.png': 'imagem',
    'Copa/Jogo.md': 'jogo\n',
    [mac]: 'do Mac\n',
    'Fundo.canvas': '{"nodes":[{"id":"g","type":"group","background":"Copa/Mar.png","x":0,"y":0,"width":10,"height":10}],"edges":[]}',
    'Jogos.base': 'filters:\n  and:\n    - file.inFolder("Copa")\nviews:\n  - type: table\n    name: Tabela\n    order:\n      - file.name\n',
    'Cita.md': '```x``` e [[Jogo]] e [[Café]]\n\n```\n[[Jogo]]\n```\n'
  }
  for (const [name, text] of Object.entries(made)) writeFileSync(at(name), text)
  await soon(async () => (await call('backlinks', 'Copa/Jogo.md')).includes('Cita.md') && (await call('backlinks', 'Copa/Mar.png')).includes('Fundo.canvas'))
  check('o link com acento leva à nota que veio do Mac', (await call('backlinks', mac)).includes('Cita.md'), JSON.stringify(await call('backlinks', mac)))
  await call('move', 'Copa', "Copa d'água")
  check('renomear a pasta com um apóstrofo muda a base', read('Jogos.base') === made['Jogos.base'].replace('"Copa"', `"Copa d'água"`), read('Jogos.base'))
  check('e a imagem de fundo do grupo', read('Fundo.canvas') === made['Fundo.canvas'].replace('Copa/', "Copa d'água/"), read('Fundo.canvas'))
  await call('move', "Copa d'água/Jogo.md", "Copa d'água/Final.md")
  check('crases no meio da linha não escondem o link', read('Cita.md') === made['Cita.md'].replace('[[Jogo]]', '[[Final]]'), read('Cita.md'))
  await open('Cita')
  await waitFor(`document.querySelector('[data-target="Café"]')`, 'link')
  await run(`document.querySelector('[data-target="Café"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  check('clicar nele abre a nota, sem criar outra', (await soon(() => run(`document.querySelector('.cm-content')?.textContent.includes('do Mac')`))) && readdirSync(vault).filter((name) => name.normalize('NFC') === 'Café.md').length === 1, readdirSync(vault).join())

  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  const temporary = () => readdirSync(vault, { recursive: true }).some((f) => f.endsWith('.tmp'))
  check('sem temporários', await soon(() => !temporary()))

  // Fechar logo depois de mudar a ordem
  const unsorted = await names()
  await call('organize', '', 'nameDown')
  // A resposta chega antes de a árvore ser desenhada de novo.
  await soon(async () => (await names()) !== unsorted)
  const wanted = await names()
  t.app.on('will-quit', () => {
    const [first] = order()['']
    check('fechar o app espera a ordem ser gravada', wanted.startsWith(first.replace(/\.(md|canvas)$/, '')) && !temporary(), `${first} ${wanted}`)
    console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
    t.app.exit(failed ? 1 : 0)
  })
  t.win.close()
}

main().catch((error) => {
  console.log(error.stack, shownErrors.join('\n'))
  process.exit(1)
})
