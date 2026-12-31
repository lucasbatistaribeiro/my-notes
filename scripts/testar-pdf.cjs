// Abrir PDFs numa aba. Iniciado por testar.mjs.
const { readFileSync, renameSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { ipcMain, shell } = require('electron')
const { testCanvas, vault, q, check, soon, sleep } = require('./canvas-driver.cjs')

testCanvas(async ({ t, run, key, waitFor, tap, drag, boxOf, frame, page }) => {
  const row = (title) => waitFor(`(() => { const r = [...document.querySelectorAll('.row')].find((r) => r.title === ${q(title)}); r?.click(); return !!r })()`, title)
  const bytes = (name) => readFileSync(join(vault, name))
  const pageOf = (number) => `document.querySelector('.pdf-box .page[data-page-number="${number}"]')`
  /** A página está desenhada e com o texto por cima. */
  const drawn = (number, what = `página ${number}`) => waitFor(`${pageOf(number)}?.querySelector('canvas') && ${pageOf(number)}.querySelector('.textLayer .endOfContent')`, what)
  const textOf = (number) => run(`${pageOf(number)}?.querySelector('.textLayer')?.textContent ?? ''`)
  const field = () => run(`document.querySelector('.pdf-page input')?.value`)
  const total = () => run(`document.querySelector('.pdf-page')?.textContent`)
  const percent = () => run(`document.querySelector('.pdf-zoom .zoom').textContent`)
  const percentIs = (wanted) => soon(async () => (await percent()) === wanted)
  const count = () => run(`document.querySelector('.pdf-count')?.textContent ?? ''`)
  const tabs = () => run(`document.querySelectorAll('[role=tab]').length`)
  const title = () => run(`document.querySelector('header .title')?.textContent`)
  const go = async (number) => {
    await run(`document.querySelector('.pdf-page input').focus()`)
    await t.fill(String(number))
  }
  const message = (wanted) => soon(() => run(`document.querySelector('.empty')?.textContent.includes(${q(wanted)})`))
  const before = Object.fromEntries(['Livro.pdf', 'Grande.pdf', 'Senha.pdf', 'Cortado.pdf'].map((name) => [name, bytes(name)]))
  // Nada é aberto de verdade no computador de quem testa.
  const outside = []
  shell.openExternal = async (url) => void outside.push(url)

  await row('Livro.pdf')
  await drawn(1)
  check('um clique abre o PDF numa aba', (await title()) === 'Livro.pdf' && /Capítulo 1/.test(await textOf(1)), await textOf(1))
  check('mostra a página e o total', (await field()) === '1' && /de 60/.test(await total()), `${await field()} ${await total()}`)
  const pixels = await run(`(() => { const c = ${pageOf(1)}.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height >> 2).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) dark++; return dark })()`)
  check('a página é desenhada', pixels > 50, String(pixels))

  // Páginas
  const box = await boxOf(`document.querySelector('.pdf-box')`)
  const middle = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
  page.sendInputEvent({ type: 'mouseMove', ...middle })
  await frame()
  for (let i = 0; i < 4; i++) {
    page.sendInputEvent({ type: 'mouseWheel', ...middle, deltaX: 0, deltaY: -600, canScroll: true })
    await sleep(120)
  }
  check('rolar muda a página atual', await soon(async () => Number(await field()) > 1), await field())
  await go(5)
  await drawn(5)
  check('escrever o número vai para a página', (await field()) === '5')
  check('uma página deitada fica com a forma dela', await soon(async () => { const r = await boxOf(pageOf(5)); return r.width > r.height }))
  await go(999)
  check('um número grande demais vai para a última', await soon(async () => (await field()) === '60'), await field())
  await t.press('Página anterior')
  check('o botão volta uma página', await soon(async () => (await field()) === '59'), await field())
  await go(1)
  await drawn(1)

  // Zoom
  const fitted = await percent()
  await t.press('Voltar a 100%')
  check('100% mostra o tamanho real', (await percentIs('100%')) && Math.abs((await boxOf(pageOf(1))).width - (595 * 96) / 72) < 2, JSON.stringify(await boxOf(pageOf(1))))
  await t.press('Aproximar')
  check('o botão aproxima', await percentIs('125%'), await percent())
  const spot = { x: middle.x, y: middle.y }
  const down = async () => {
    const { y, height } = await boxOf(pageOf(1))
    return (spot.y - y) / height
  }
  const place = await down()
  page.sendInputEvent({ type: 'mouseWheel', ...spot, deltaX: 0, deltaY: 100, modifiers: ['control'], canScroll: true })
  check('Ctrl e rolar mudam o zoom em volta do mouse', (await soon(async () => (await percent()) !== '125%')) && Math.abs((await down()) - place) < 0.02, `${await percent()} ${place} ${await down()}`)
  await run(`document.querySelector('.pdf-box').focus()`)
  key('0')
  check('0 ajusta à janela', await percentIs(fitted), await percent())
  await drawn(1)
  const fits = await boxOf(pageOf(1))
  check('com a página inteira na largura da tela', fits.x >= box.x && fits.x + fits.width <= box.x + box.width, JSON.stringify({ fits, box }))

  // Texto
  await go(1)
  await sleep(400)
  const line = await boxOf(`[...${pageOf(1)}.querySelectorAll('.textLayer span')].find((s) => s.textContent.includes('comum'))`)
  await drag({ x: line.x + 1, y: line.y + line.height / 2 }, { x: line.x + line.width - 1, y: line.y + line.height / 2 })
  const picked = await run(`getSelection().toString()`)
  check('dá para selecionar o texto', picked.includes('linha comum do livr'), picked)
  // Com uma área de transferência só do teste, para não mexer na do computador.
  const copied = await run(`(() => { const data = new DataTransfer(); getSelection().anchorNode.parentElement.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true })); return data.getData('text/plain') })()`)
  check('e copiar', copied.includes('linha comum do livr'), copied)

  // Links
  const hrefs = await run(`[...${pageOf(1)}.querySelectorAll('.annotationLayer a')].map((a) => a.getAttribute('href'))`)
  check('só sobram o link do site e o de dentro do PDF', hrefs.filter((href) => href && !href.startsWith('#')).join() === 'https://exemplo.com/pagina', q(hrefs))
  const clickLink = async (n) => {
    const { x, y, width, height } = await boxOf(`${pageOf(1)}.querySelectorAll('.annotationLayer .linkAnnotation')[${n}]`)
    await tap({ x: x + width / 2, y: y + height / 2 })
  }
  const links = await run(`${pageOf(1)}.querySelectorAll('.annotationLayer .linkAnnotation').length`)
  for (let i = links - 1; i >= 0; i--) if (i !== 1) await clickLink(i)
  await soon(() => outside.length)
  await sleep(200)
  check('um site abre no navegador, e arquivos e scripts do PDF não abrem nada', outside.join() === 'https://exemplo.com/pagina', outside.join())
  await clickLink(1)
  check('um link de dentro vai para a página', await soon(async () => (await field()) === '40'), await field())
  await go(2)
  await drawn(2)
  const note = await boxOf(`${pageOf(2)}.querySelector('.textAnnotation')`)
  await tap({ x: note.x + note.width / 2, y: note.y + note.height / 2 })
  check('um comentário aparece ao clicar', await soon(() => run(`(() => { const p = ${pageOf(2)}.querySelector('.popup'); return !!p?.checkVisibility() && p.textContent.includes('Um comentário') })()`)), await run(`${pageOf(2)}.querySelector('.annotationLayer').outerHTML`))
  const paper = () => run(`(() => { const page = getComputedStyle(${pageOf(2)}); const note = getComputedStyle(${pageOf(2)}.querySelector('.popup')); return [page.backgroundColor, note.backgroundColor, note.color, note.borderTopColor].join(' | ') })()`)
  check('a folha e o comentário são claros nos dois temas', (await paper()) === 'rgb(255, 255, 255) | rgb(255, 255, 255) | rgb(26, 26, 26) | rgb(218, 218, 218)', await paper())

  // Busca
  key('f', ['control'])
  await waitFor(`document.activeElement?.closest('.pdf-find')`, 'busca aberta')
  await t.fill('jabuticaba', false)
  check('Ctrl+F acha em todas as páginas, sem ligar para acentos', await soon(async () => /^\d de 3$/.test(await count())), await count())
  check('e mostra o primeiro resultado', (await soon(() => run(`!!document.querySelector('.textLayer .highlight.selected')`))) && (await field()) === '3', await field())
  const found = () => run(`getComputedStyle(document.querySelector('.textLayer .highlight.selected')).backgroundColor`)
  check('o achado da vez tem a cor da busca', (await found()) === 'rgba(255, 110, 0, 0.55)', await found())
  key('Return')
  check('Enter vai para o próximo', (await soon(async () => (await count()) === '2 de 3')) && (await soon(async () => (await field()) === '20')), `${await count()} ${await field()}`)
  await t.press('Resultado anterior')
  check('e dá para voltar', await soon(async () => (await count()) === '1 de 3'), await count())
  await t.fill('não existe aqui', false)
  check('avisa quando não acha', await soon(async () => (await count()) === 'Nada encontrado'), await count())
  key('Escape')
  check('Esc fecha a busca', await soon(() => run(`!document.querySelector('.pdf-find') && document.activeElement?.className === 'pdf-box'`)))

  // Abas
  await go(30)
  await drawn(30)
  await sleep(200)
  await t.press('Nova aba')
  await waitFor(`document.querySelector('.empty')`, 'aba nova')
  const open = await tabs()
  await row('Nota.md')
  await waitFor(`document.querySelector('[data-target="Livro.pdf"]')`, 'link')
  await run(`document.querySelector('[data-target="Livro.pdf"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))`)
  check('um link vai para a aba que já está aberta', (await soon(async () => (await title()) === 'Livro.pdf')) && (await tabs()) === open, String(await tabs()))
  check('na página em que a leitura parou', await soon(async () => (await field()) === '30'), await field())
  key('o', ['control'])
  await waitFor(`document.querySelector('.picker')`, 'busca pelo nome')
  await t.fill('especial', false)
  await waitFor(`document.querySelector('.picker [aria-selected=true]')?.textContent.startsWith('Especial.pdf')`, 'resultado')
  key('Return')
  await waitFor(`document.querySelector('header .title')?.textContent === 'Especial.pdf'`, 'Especial.pdf')
  await drawn(1)
  check('a busca pelo nome abre, com letras que o PDF não traz', (await textOf(1)).includes('日本'), await textOf(1))
  const fax = () => run(`(() => { const c = ${pageOf(1)}.querySelector('canvas'); const s = c.width / 595; return [...c.getContext('2d').getImageData(172 * s, (842 - 500) * s, 1, 1).data].join() })()`)
  check('e com imagem de fax', await soon(async () => (await fax()) === '0,0,0,255'), await fax())

  // Arquivo grande
  let read = 0
  const parts = ipcMain._invokeHandlers.get('file:read-part')
  ipcMain.removeHandler('file:read-part')
  ipcMain.handle('file:read-part', async (...args) => {
    const part = await parts(...args)
    read += part.data.length
    return part
  })
  const start = Date.now()
  await row('Grande.pdf')
  await waitFor(`/de 1500/.test(document.querySelector('.pdf-page')?.textContent)`, 'arquivo grande')
  await drawn(1)
  const took = Date.now() - start
  check('um PDF grande abre logo', took < 4000, `${took} ms`)
  check('sem ler o arquivo inteiro', read < before['Grande.pdf'].length / 4, `${read} de ${before['Grande.pdf'].length}`)
  await go(1200)
  await drawn(1200)
  check('vai para uma página distante', /Folha 1200/.test(await textOf(1200)))
  for (let i = 0; i < 25; i++) {
    page.sendInputEvent({ type: 'mouseWheel', ...middle, deltaX: 0, deltaY: -900, canScroll: true })
    await frame()
  }
  await sleep(500)
  const canvases = await run(`document.querySelectorAll('.pdf-box canvas').length`)
  check('só as páginas próximas ficam desenhadas', canvases > 0 && canvases <= 14, String(canvases))

  // Defeitos
  await row('Senha.pdf')
  check('um PDF com senha é avisado', await message('Senha.pdf tem senha'))
  await row('Quebrado.pdf')
  check('um PDF com defeito também', await message('Não deu para mostrar Quebrado.pdf'))
  await row('Vazio.pdf')
  check('e um arquivo vazio', await message('Não deu para mostrar Vazio.pdf'))
  await row('Cortado.pdf')
  check('um PDF pela metade mostra o que der ou avisa', await soon(() => run(`document.querySelector('.empty')?.textContent.includes('Cortado.pdf') || !!document.querySelector('.pdf-box .page canvas')`)))

  // Mudança de fora e nome novo
  await row('Livro.pdf')
  await drawn(1, 'de volta ao livro')
  await go(30)
  await drawn(30)
  writeFileSync(join(vault, 'novo.tmp'), before['Grande.pdf'])
  renameSync(join(vault, 'novo.tmp'), join(vault, 'Livro.pdf'))
  check('se o arquivo muda, a tela mostra o novo na mesma página', (await soon(async () => /de 1500/.test(await total()))) && (await soon(async () => (await field()) === '30')), `${await total()} ${await field()}`)
  key('F2')
  await waitFor(`document.activeElement?.closest('.name-input')`, 'campo do nome')
  check('ao renomear, a extensão fica fora da seleção', await run(`document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd) === 'Livro'`))
  await t.fill('Romance.pdf')
  await soon(async () => (await title()) === 'Romance.pdf')
  await go(900)
  check('renomeado, o PDF aberto continua a ser lido', (await soon(async () => /Folha 900/.test(await textOf(900)))) && (await title()) === 'Romance.pdf', await title())
  check('ler não muda nada no cofre', ['Grande.pdf', 'Senha.pdf', 'Cortado.pdf'].every((name) => bytes(name).equals(before[name])))
})
