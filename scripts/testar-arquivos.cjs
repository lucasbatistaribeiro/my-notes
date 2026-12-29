// Criar, renomear, mover, excluir e restaurar, pela interface. Iniciado por testar.mjs.
const { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const vault = process.env.MYNOTION_COFRE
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
    run(`window.mynotion[${JSON.stringify(method)}](...${JSON.stringify(args)}).then((r) => r ?? 'ok', (e) => 'ERRO ' + e.message)`)
  await t.ready()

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
  const found = await run(`window.mynotion.search('avila').then((r) => r.hits.map((h) => h.path).join())`)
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
  // A releitura de antes, por causa do nome novo, não pode ser confundida com a de mover.
  await waitFor(`document.querySelector('[data-target="Md/Água (1).md"]')`, 'nota relida depois de renomear')
  await run(`document.querySelector('.cm-editor').dataset.antigo = '1'`)
  const mdMoved = await call('move', 'Md/Md origem.md', 'Md/Outra/Md origem.md')
  const mdThere = mdNew.replace('(Água%20', '(../Água%20').replace('<Sub/', '<../Sub/')
  check('mover a nota corrige os links relativos dela', read('Md/Outra/Md origem.md') === mdThere && read('Md/Água (1).md') === '# Parte\n[volta](./Outra/Md%20origem.md)\n' && mdMoved.updated === 2, `${JSON.stringify(mdMoved)} ${JSON.stringify(read('Md/Outra/Md origem.md'))}`)
  // A nota aberta é lida de novo, com os links novos.
  await waitFor(`document.querySelector('.cm-editor:not([data-antigo]) .cm-content')`, 'nota relida')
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
      const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
      fire(row(${JSON.stringify(from)}), 'dragstart'); fire(row(${JSON.stringify(to)}), 'dragover'); fire(row(${JSON.stringify(to)}), 'drop')
    })()`)
  await drag('Foto.png', 'Vazia')
  check('arrastar move para a pasta', await soon(() => existsSync(at('Vazia/Foto.png'))), listing())

  // O arrasto por etapas, com o que aparece no caminho
  await run(`(() => {
    const row = (n) => [...document.querySelectorAll('.row')].find((b) => b.textContent === n)
    window.arrasto = new DataTransfer()
    window.fire = (n, type) => { const el = n ? row(n) : document.querySelector('.tree'); const r = el.getBoundingClientRect()
      el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: window.arrasto, clientX: r.x + 60, clientY: r.y + 14 })) }
  })()`)
  const fire = async (name, type) => {
    await run(`window.fire(${JSON.stringify(name)}, ${JSON.stringify(type)})`)
    await sleep(60)
  }
  const state = () =>
    run(`(() => {
      const label = document.querySelector('.drag-label:not([hidden])'); const line = document.querySelector('.row[data-line]')
      return [label?.textContent ?? '', document.querySelector('.row.drop')?.textContent ?? (document.querySelector('.tree.drop') ? 'raiz' : ''), line ? line.dataset.line + ' ' + line.textContent : '', document.querySelector('.row[data-dragged]')?.textContent ?? ''].join('|')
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
  await setOpen('Zona', false)
  await fire('Marca', 'dragstart')
  await fire('Zona', 'dragover')
  await shows('arrastando, a etiqueta segue o mouse e a pasta fica contornada', 'Marca|Zona||Marca')
  check('parar em cima abre a pasta', await soon(() => isOpen('Zona')))
  await shows('e a linha mostra onde o arquivo vai ficar', 'Marca|Zona|before Zebra|Marca')
  if (process.env.MYNOTION_FOTOS) {
    await sleep(300)
    writeFileSync(`${process.env.MYNOTION_FOTOS}/arrastar.png`, (await t.page.capturePage()).toPNG())
  }
  await fire('Marca', 'dragover')
  await shows('na própria pasta, não há destino', 'Marca|||Marca')
  await fire('Abelha', 'dragover')
  await fire('Abelha', 'drop')
  const after = `[...document.querySelectorAll('.row')].map((r) => r.textContent).join()`
  check('soltar leva para onde a linha mostrava', await soon(async () => /Dentro,Abelha,Marca,Zebra/.test(await run(after))), await run(after))
  await shows('e tudo some', '|||')
  await fire('Zona', 'dragstart')
  await fire('Dentro', 'dragover')
  await shows('uma pasta não entra nela mesma', 'Zona|||Zona')
  await fire('Zona', 'dragend')
  await shows('desistir limpa a tela', '|||')
  await fire('Marca', 'dragstart')
  await fire('', 'dragover')
  check('o vazio embaixo é a raiz do cofre', await soon(async () => /^Marca\|raiz\|(before|after) .+\|Marca$/.test(await state())), await state())
  await fire('', 'drop')
  check('e soltar ali move para ela', await soon(() => existsSync(at('Marca.md'))), listing())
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
  mkdirSync(at('.mynotion/trash/sem-dados/Um/Dois'), { recursive: true })
  writeFileSync(at('.mynotion/trash/sem-dados/Um/Dois/n.md'), 'n')
  check('item sem dados ainda mostra a origem', (await call('listTrash')).some((i) => i.path === 'Um/Dois/n.md'))
  await click('Fechar')
  await waitFor(`!document.querySelector('dialog')`, 'fechar lixeira')
  await press('Lixeira')
  await click('Esvaziar lixeira')
  check('esvaziar pede confirmação', (await seen('Não dá para desfazer')) && (await call('listTrash')).length === 2, JSON.stringify(await call('listTrash')))
  await run(`document.querySelector('dialog[open] .danger').click()`)
  check('esvaziar apaga de vez', await soon(() => readdirSync(at('.mynotion/trash')).length === 0))
  await run(`document.querySelector('dialog[open]').close()`)

  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  check('sem temporários', !readdirSync(vault, { recursive: true }).some((f) => f.endsWith('.tmp')))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.log(error.stack, shownErrors.join('\n'))
  process.exit(1)
})
