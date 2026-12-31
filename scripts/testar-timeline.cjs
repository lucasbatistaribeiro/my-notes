const { existsSync, mkdirSync, readdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { testCanvas, vault, read, q, check, soon, sleep } = require('./canvas-driver.cjs')

testCanvas(async ({ t, run, key, type, waitFor, tap, doubleTap, boxOf, mouse, down, up, menu, undo, file }) => {
  const line = (test) => file('Linha.timeline', test)
  const names = (d) => d.nodes.map((n) => n.file)
  const row = (title) => waitFor(`(() => { const r = [...document.querySelectorAll('.row')].find((r) => r.title === ${q(title)}); r?.click(); return !!r })()`, title)
  /** O que está na faixa de baixo, na ordem. */
  const marks = () => run(`[...document.querySelectorAll('.time-mark i')].map((i) => i.title).join(' | ')`)
  const order = (wanted) => soon(async () => (await marks()) === wanted)
  const now = () => run(`document.querySelector('.time-now')?.innerText.replace(/\\s+/g, ' ')`)
  const isAt = (wanted) => soon(async () => (await now()) === wanted)
  /** Espera a pista parar de andar. */
  const calm = () => t.still(`[document.querySelector('.time-now')?.innerText, ...[...document.querySelectorAll('.time-card, .time-flag, .time-window')].map((e) => e.getAttribute('style'))]`)
  /** Volta à primeira página e espera a pista chegar lá. */
  const home = async () => {
    key('Home')
    await soon(async () => / 1 de /.test(await now()))
    await calm()
  }
  const card = (name) => `[...document.querySelectorAll('.time-card')].find((c) => c.querySelector('.card-title')?.textContent === ${q(name)})?.querySelector('.card')`
  const middle = async (name) => {
    await waitFor(card(name), `cartão ${name}`)
    const { x, y, width, height } = await boxOf(card(name))
    return { x: x + width / 2, y: y + height / 2 }
  }
  const fromBar = async (button, item) => {
    await waitFor(`(() => { const b = [...document.querySelectorAll('.time-bar button')].find((b) => b.textContent.trim().startsWith(${q(button)})); b?.click(); return !!b })()`, button)
    await waitFor(`document.querySelector('.menu')`, 'menu')
    await run(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent === ${q(item)}).click()`)
  }
  const write = async (field, value) => {
    await run(`document.querySelectorAll('.time-form input')[${field}].select(); document.querySelectorAll('.time-form input')[${field}].focus()`)
    await t.page.insertText(value)
    await waitFor(`document.querySelectorAll('.time-form input')[${field}].value === ${q(value)}`, value)
  }
  const tabs = () => run(`document.querySelectorAll('[role=tab]').length`)

  // Ordem e datas
  const original = read('Linha.timeline')
  await row('Linha.timeline')
  const first = 'Romano, 44 a.C. | Ano, 1900 | Barra, 07/1901 | Dia, 21/05/1902 – 01/07/1981'
  check('as páginas ficam em ordem, com datas de vários jeitos', await order(first), await marks())
  check('começa na mais antiga', await isAt('44 a.C. 1 de 4'), await now())
  check('uma data que não existe conta como sem data', await run(`[...document.querySelectorAll('.time-bar button')].some((b) => b.textContent.includes('1 sem data'))`))
  check('o cartão é o da página, com a data em cima', await run(`(() => { const c = ${card('Romano')}; return c.querySelector('.time-date').textContent === '44 a.C.' && c.textContent.includes('Propriedades') })()`))
  check('com a Imagem do Card, no nome antigo e com as capas ocultas', await soon(() => run(`${card('Romano')}.querySelector('.card-picture')?.naturalWidth === 1`)))
  check('a capa da página não aparece no cartão', await run(`(() => { const c = ${card('Ano')}; return !c.querySelector('.card-picture') && !/capa/.test(c.textContent) })()`))
  await t.saved()
  check('abrir não altera o arquivo', read('Linha.timeline') === original)

  // Andar no tempo
  const place = await boxOf(`document.querySelector('.time-road')`)
  const wheel = (deltaY) => t.page.sendInputEvent({ type: 'mouseWheel', x: Math.round(place.x + place.width / 2), y: Math.round(place.y + place.height / 2), deltaX: 0, deltaY })
  wheel(240)
  check('rolar para cima avança', await isAt('1900 2 de 4'), await now())
  wheel(-240)
  check('rolar para baixo volta', await isAt('44 a.C. 1 de 4'), await now())
  wheel(-900)
  await sleep(400)
  check('não passa do começo', await isAt('44 a.C. 1 de 4'), await now())
  key('Up')
  check('a seta para cima avança uma página', await isAt('1900 2 de 4'), await now())
  key('End')
  check('End vai para a última', await isAt('1902 4 de 4'), await now())
  key('Home')
  await isAt('44 a.C. 1 de 4')
  const strip = await boxOf(`document.querySelector('.time-strip')`)
  const spot = (part) => ({ x: strip.x + strip.width * part, y: strip.y + strip.height / 2 })
  await tap(spot(0.625))
  check('clicar na faixa vai até o ponto', await isAt('1901 3 de 4'), await now())
  mouse('mouseMove', spot(0.625))
  down(spot(0.625))
  mouse('mouseMove', spot(0.125), { modifiers: ['leftButtonDown'] })
  up(spot(0.125))
  check('arrastar na faixa também', await isAt('44 a.C. 1 de 4'), await now())

  // Cartões
  await calm()
  await tap(await middle('Ano'))
  check('clicar num cartão o traz para a frente', await isAt('1900 2 de 4'), await now())
  await calm()
  const arrow = await run(`(() => {
    const face = document.querySelector('.time-card.selected .time-face')
    const [back, front] = ['::before', '::after'].map((p) => getComputedStyle(face, p))
    return { line: back.borderTopColor, card: getComputedStyle(face.querySelector('.card')).outlineColor, spare: parseFloat(back.borderTopWidth) - (parseFloat(front.top) + parseFloat(front.height) - face.offsetHeight) }
  })()`)
  check('o contorno do cartão selecionado segue pela seta', arrow.line === arrow.card && arrow.spare >= 3, JSON.stringify(arrow))
  // A cor não muda do cartão até a seta, em nenhum tamanho.
  const seam = async () => {
    const spots = await run(`[...document.querySelectorAll('.time-card')].map((card) => { const r = card.querySelector('.time-face').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.bottom, k: r.width / 400, top: document.elementFromPoint(r.x + r.width / 2, r.bottom - 3)?.closest('.time-card') === card } }).filter(({ top, k }) => top && k > 0.35)`)
    const image = await t.page.capturePage()
    const { width } = image.getSize()
    const ratio = width / (await run('innerWidth'))
    const pixels = image.toBitmap()
    return spots.map(({ x, y, k }) => {
      const column = []
      for (let at = Math.floor((y - 2 * k) * ratio) - 1; at <= Math.floor((y + 6 * k) * ratio); at++) column.push(pixels[(at * width + Math.round(x * ratio)) * 4])
      return Math.max(...column) - Math.min(...column)
    })
  }
  const seams = await seam()
  check('a seta faz parte do cartão, sem risco entre os dois', seams.length > 0 && seams.every((change) => change <= 1), seams.join(' '))
  if (process.env.MYNOTES_FOTOS) writeFileSync(join(process.env.MYNOTES_FOTOS, 'seta.png'), (await t.page.capturePage()).toPNG())
  const before = await tabs()
  await doubleTap(await middle('Ano'))
  check('dois cliques abrem a página em outra aba', await soon(async () => (await tabs()) === before + 1 && (await run(`document.querySelector('header .title')?.textContent`)) === 'Ano'))
  key('Tab', ['control', 'shift'])
  await waitFor(`document.querySelector('.timeline')`, 'voltar à timeline')
  check('ao voltar, continua no mesmo ponto', await isAt('1900 2 de 4'), await now())

  // Mudanças
  await calm()
  await menu(await middle('Ano'), 'Mudar a data')
  await waitFor(`document.querySelector('.time-form')`, 'data')
  check('a data da página aparece como sugestão', (await run(`document.querySelector('.time-form input').placeholder`)) === 'Da página: 1900')
  await write(0, '31/02/1903')
  check('uma data errada não pode ser salva', await soon(() => run(`document.querySelector('.time-form [type=submit]').disabled && !!document.querySelector('.time-form [role=alert]')`)))
  await write(0, '10/03/1903')
  await write(1, '1950')
  key('Return')
  check('a data escrita à mão vale mais', await order('Romano, 44 a.C. | Barra, 07/1901 | Dia, 21/05/1902 – 01/07/1981 | Ano, 10/03/1903 – 1950'), await marks())
  check('e a página vai para o novo lugar, na frente', await isAt('1903 4 de 4'), await now())
  check('ela fica só na timeline', (await line((d) => d.nodes[2].date === '10/03/1903' && d.nodes[2].end === '1950' && d.nodes[0].guardado === 1 && d.outro === 'x')) && read('Ano.md') === '---\nano: 1900\ncapa da página: azul\n---\ntexto\n', read('Linha.timeline'))
  undo()
  check('desfazer volta a data', (await order(first)) && (await line((d) => !('date' in d.nodes[2]))), await marks())
  await fromBar('Adicionar', 'Página do cofre')
  await waitFor(`document.querySelector('.picker')`, 'lista')
  check('a lista só tem páginas', await run(`![...document.querySelectorAll('.picker-list button')].some((b) => b.textContent.includes('Linha'))`))
  await t.fill('Solta')
  await waitFor(`document.querySelector('.time-form')`, 'pedir a data')
  await write(0, '1899')
  key('Return')
  check('uma página sem data pede a data e entra no lugar', await order(`Romano, 44 a.C. | Solta, 1899 | ${first.split(' | ').slice(1).join(' | ')}`), await marks())
  await fromBar('Adicionar', 'Página do cofre')
  await waitFor(`document.querySelector('.picker')`, 'lista')
  await t.fill('Dia')
  check('uma página que já está não entra de novo', (await isAt('1902 5 de 5')) && (await line((d) => names(d).length === 6)), await now())
  await fromBar('Adicionar', 'Páginas de uma pasta')
  await waitFor(`document.querySelector('.picker')`, 'pastas')
  await t.fill('Pasta')
  check('uma pasta traz as páginas com data', (await soon(async () => (await marks()).endsWith('P1, 1950 | P3, 1960'))) && (await line((d) => d.nodes.length === 8)), await marks())
  check('e avisa das que ficaram de fora', await soon(async () => (await t.text('.notice')).includes('1 página ficou de fora')), await t.text('.notice'))
  undo()
  check('a pasta inteira é um passo só', await line((d) => d.nodes.length === 6), read('Linha.timeline'))
  await tap(await middle('Dia'))
  await calm()
  key('Delete')
  check('Delete tira da timeline, sem apagar a página', (await line((d) => !names(d).includes('Dia.md'))) && existsSync(join(vault, 'Dia.md')), read('Linha.timeline'))
  undo()
  await line((d) => names(d).includes('Dia.md'))

  // Propriedade escolhida
  await t.press('Configurações da timeline')
  await waitFor(`document.querySelector('.settings select')`, 'configurações')
  await run(`(() => { const e = document.querySelector('.settings select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, 'morte'); e.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  check('dá para escolher a propriedade da data', (await line((d) => d.startKey === 'morte')) && (await order('Solta, 1899 | Dia, 01/07/1981 – 01/07/1981')), await marks())
  key('Escape')
  await soon(() => run(`!document.querySelector('dialog')`))
  undo()
  await line((d) => !('startKey' in d))

  // O que muda por fora
  writeFileSync(join(vault, 'Romano.md'), '---\ndata: 2001\n---\n')
  check('mudar a data na página muda a ordem', await soon(async () => (await marks()).endsWith('Romano, 2001')), await marks())
  await run(`window.mynotes.move('Barra.md', 'Pasta/Barrada.md')`)
  check('renomear a página atualiza a timeline', (await line((d) => names(d).includes('Pasta/Barrada.md') && d.nodes[0].guardado === 1)) && (await soon(async () => (await marks()).includes('Barrada, 07/1901'))), read('Linha.timeline'))
  check('a página mostra a timeline nos links inversos', (await run(`window.mynotes.backlinks('Pasta/Barrada.md').then((l) => l.join())`)).includes('Linha.timeline'))

  // A barra do caminho é a mesma em todo tipo de arquivo
  const bar = () => run(`(() => { const s = getComputedStyle(document.querySelector('.shell > main > header')); return [s.borderRadius, s.backgroundColor, s.height, s.padding].join(' ') })()`)
  const bars = [await bar()]
  await row('Quadro.canvas')
  await waitFor(`document.querySelector('.canvas')`, 'canvas')
  bars.push(await bar())
  await row('Ano.md')
  await waitFor(`document.querySelector('.cm-content')`, 'nota')
  bars.push(await bar())
  check('a barra do caminho é igual na timeline, no canvas e na nota', bars[0].startsWith('16px ') && new Set(bars).size === 1, bars.join(' | '))

  // Eras: anos aproximados, e uma que só tem fim
  const eras = { 'Pré-história': 'fim: c. 4000 a.C.', Antiguidade: 'início: c. 4000 a.C.\nfim: 476', 'Idade Média': 'início: 476\nfim: 1453', Renascimento: 'início: c. 1300\nfim: 1600' }
  for (const [name, yaml] of Object.entries(eras)) writeFileSync(join(vault, `${name}.md`), `---\n${yaml}\n---\n`)
  writeFileSync(join(vault, 'Eras.timeline'), JSON.stringify({ nodes: Object.keys(eras).reverse().map((name, i) => ({ id: String(i), type: 'file', file: `${name}.md` })) }))
  await row('Eras.timeline')
  check('eras aproximadas ficam em ordem, e a que só tem fim vem antes', await order('Pré-história, até c. 4000 a.C. | Antiguidade, c. 4000 a.C. – 476 | Idade Média, 476 – 1453 | Renascimento, c. 1300 – 1600'), await marks())
  check('o ponto mostra até quando', await isAt('até c. 4000 a.C. 1 de 4'), await now())
  await calm()
  const spare = await run(`(() => { const right = document.querySelector('.time-road').getBoundingClientRect().right; return Math.min(...[...document.querySelectorAll('.time-year')].map((y) => right - y.getBoundingClientRect().right)) })()`)
  check('um ano comprido cabe ao lado da pista', spare >= 0, spare)
  if (process.env.MYNOTES_FOTOS) {
    writeFileSync(join(process.env.MYNOTES_FOTOS, 'eras-timeline.png'), (await t.page.capturePage()).toPNG())
  }

  // Uma base arrastada da árvore
  mkdirSync(join(vault, 'Obras'))
  const works = { Farol: 'criada: 1900-01-02\nrestaurada: 1990-05-01\nvendida: 1980\nnota: 7', Ponte: 'criada: 1850-03-04\nrestaurada: 1995-05-01\nvendida: 1970\nnota: 9', Torre: 'criada: 1950-03-04\nnota: 8', Muro: 'nota: 5' }
  for (const [name, yaml] of Object.entries(works)) writeFileSync(join(vault, `Obras/${name}.md`), `---\n${yaml}\n---\n`)
  const baseOf = (filter) => `filters:\n  and:\n    - file.inFolder("Obras")\n${filter}views:\n  - type: table\n    name: Tabela\n    order:\n      - file.name\n`
  writeFileSync(join(vault, 'Obras.base'), baseOf(''))
  writeFileSync(join(vault, 'Sem data.base'), baseOf('    - file.basename == "Muro"\n'))
  writeFileSync(join(vault, 'Eras.base'), 'filters:\n  and:\n    - file.basename == "Romano"\nviews:\n  - type: table\n    name: Tabela\n    order:\n      - file.name\n')
  writeFileSync(join(vault, 'Museu.timeline'), '{"nodes":[]}')
  const museum = (test) => file('Museu.timeline', test)
  await row('Museu.timeline')
  await waitFor(`document.querySelector('.time-empty')`, 'timeline vazia')
  /** Arrasta da árvore até a pista, com os eventos da própria página. */
  const dropFromTree = async (title) => {
    await waitFor(`[...document.querySelectorAll('.row')].some((r) => r.title === ${q(title)})`, title)
    return run(`(() => {
      const from = [...document.querySelectorAll('.row')].find((r) => r.title === ${q(title)}); const to = document.querySelector('.time-road')
      const data = new DataTransfer(); const r = to.getBoundingClientRect()
      const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: r.x + 200, clientY: r.y + 200 }))
      fire(from, 'dragstart'); const accepted = !fire(to, 'dragover'); fire(to, 'drop'); fire(from, 'dragend'); return accepted
    })()`)
  }
  const dialog = () => waitFor(`document.querySelector('dialog[open] .time-form select')`, 'escolha da data')
  const optionsIn = (at) => run(`[...document.querySelectorAll('dialog[open] .time-form select')[${at}].options].map((o) => o.textContent).join()`)
  const pickIn = (at, value) => run(`(() => { const e = document.querySelectorAll('dialog[open] .time-form select')[${at}]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${q(value)}); e.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const noDialog = () => soon(() => run(`!document.querySelector('dialog')`))
  check('a timeline aceita uma base', await dropFromTree('Obras.base'))
  await dialog()
  check('com mais de uma data, pergunta qual vale', (await optionsIn(0)) === 'criada,restaurada,vendida' && (await optionsIn(1)) === 'Nenhum,restaurada,vendida', `${await optionsIn(0)} | ${await optionsIn(1)}`)
  check('o foco começa na escolha da data', await run(`document.activeElement === document.querySelector('dialog[open] .time-form select')`))
  check('e conta as páginas', (await run(`document.querySelector('dialog[open] [role=status]').textContent`)) === 'Entram 3 páginas. 1 fica de fora, porque não tem essa data.', await run(`document.querySelector('dialog[open] [role=status]').textContent`))
  if (process.env.MYNOTES_FOTOS) {
    await sleep(300)
    writeFileSync(join(process.env.MYNOTES_FOTOS, 'base-timeline.png'), (await t.page.capturePage()).toPNG())
  }
  key('Escape')
  await noDialog()
  check('fechar a janela não adiciona nada', read('Museu.timeline') === '{"nodes":[]}')
  await dropFromTree('Obras.base')
  await dialog()
  await run(`document.querySelector('dialog[open] [type=submit]').click()`)
  check('as páginas entram na ordem da data escolhida', await order('Ponte, 04/03/1850 | Farol, 02/01/1900 | Torre, 04/03/1950'), await marks())
  await noDialog()
  await dropFromTree('Obras.base')
  await dialog()
  await pickIn(0, 'restaurada')
  await soon(() => run(`document.querySelector('dialog[open] [role=status]').textContent.startsWith('Entram 2')`))
  await run(`document.querySelector('dialog[open] [type=submit]').click()`)
  check('arrastar de novo troca a data, sem repetir páginas', (await order('Ponte, 04/03/1850 | Farol, 02/01/1900 | Torre, 04/03/1950').then(() => order('Torre, 04/03/1950 | Farol, 01/05/1990 | Ponte, 01/05/1995'))) && (await museum((d) => d.nodes.length === 3 && d.nodes.filter((n) => n.startKey === 'restaurada').length === 2)), await marks())
  await noDialog()
  undo()
  check('e é um passo só', await order('Ponte, 04/03/1850 | Farol, 02/01/1900 | Torre, 04/03/1950'), await marks())
  await dropFromTree('Eras.base')
  check('com uma data só, entram sem perguntar', (await order('Ponte, 04/03/1850 | Farol, 02/01/1900 | Torre, 04/03/1950 | Romano, 2001')) && (await museum((d) => d.nodes.length === 4 && d.nodes.every((n) => !('startKey' in n)))), await marks())
  await dropFromTree('Sem data.base')
  check('uma base sem datas avisa', await soon(async () => (await t.text('.notice')).includes('não têm nenhuma propriedade de data')), await t.text('.notice'))
  await dropFromTree('Ponto.png')
  check('o que não serve avisa o que serve', await soon(async () => (await t.text('.notice')).includes('páginas, pastas e bases')), await t.text('.notice'))
  await fromBar('Adicionar', 'Páginas de uma base')
  await waitFor(`document.querySelector('.picker')`, 'bases')
  await t.fill('Obras')
  await dialog()
  check('o menu Adicionar também traz uma base', true)
  key('Escape')
  await noDialog()

  // Uma base grande, com a leitura dos arquivos mais lenta, como a de uma pasta na nuvem
  const MANY = 400
  mkdirSync(join(vault, 'Grande'))
  for (let i = 0; i < MANY; i++) writeFileSync(join(vault, `Grande/G${String(i).padStart(3, '0')}.md`), `---\nano: ${1500 + i}\n---\ntexto\n`)
  writeFileSync(join(vault, 'Grande.base'), 'filters:\n  and:\n    - file.inFolder("Grande")\nviews:\n  - type: table\n    name: Tabela\n    order:\n      - file.name\n')
  await soon(() => run(`window.mynotes.pages().then((l) => l.filter((p) => p.path.startsWith('Grande/') && p.props?.length).length === ${MANY})`))
  const { ipcMain } = require('electron')
  const reading = ipcMain._invokeHandlers.get('file:read')
  let [reads, wait] = [0, 50]
  ipcMain.removeHandler('file:read')
  ipcMain.handle('file:read', async (...args) => {
    if (String(args[1]).startsWith('Grande/')) {
      reads++
      await sleep(wait)
    }
    return reading(...args)
  })
  const loading = `document.querySelector('dialog[open] .time-loading')`
  const percents = async (until) => {
    const seen = []
    for (const end = Date.now() + 15000; Date.now() < end; ) {
      const now = await run(`${loading} && [${loading}.querySelector('strong').textContent, ${loading}.querySelector('[role=progressbar]').getAttribute('aria-valuenow'), ${loading}.querySelector('.hint').textContent]`)
      if (now) seen.push(now)
      if (now ? parseInt(now[0]) >= until : seen.length) break
      await sleep(30)
    }
    return seen
  }
  const quiet = read('Museu.timeline')
  const before2 = await marks()
  await dropFromTree('Grande.base')
  const part = await percents(30)
  check('uma base grande mostra a porcentagem', part.length > 1 && part.every(([text, now], i) => /^\d+%$/.test(text) && (now ?? '0') === String(parseInt(text)) && (!i || parseInt(text) >= parseInt(part[i - 1][0]))) && / de 400 páginas$/.test(part.at(-1)[2]), q(part))
  if (process.env.MYNOTES_FOTOS) writeFileSync(join(process.env.MYNOTES_FOTOS, 'progresso.png'), (await t.page.capturePage()).toPNG())
  check('nada entra antes do fim', read('Museu.timeline') === quiet && (await marks()) === before2)
  await t.click('Cancelar')
  await noDialog()
  const stopped = reads
  await sleep(700)
  check('cancelar deixa a timeline como estava', read('Museu.timeline') === quiet && (await marks()) === before2, await marks())
  check('e para de ler', reads - stopped <= 16 && reads < MANY, `${stopped} ${reads}`)
  await dropFromTree('Grande.base')
  await percents(10)
  key('Escape')
  await noDialog()
  await sleep(300)
  check('Esc também cancela', read('Museu.timeline') === quiet)
  await dropFromTree('Grande.base')
  const whole = await percents(101)
  check('até o fim, todas entram juntas', whole.length > 3 && (await museum((d) => d.nodes.length === MANY + 4)) && (await noDialog()), q(whole.at(-1)))
  await sleep(300)
  const after = reads
  undo()
  check('desfazer tira todas num passo', (await museum((d) => d.nodes.length === 4)) && (await order(before2)), await marks())
  wait = 0
  await run(`document.querySelector('[aria-label="Refazer"]').click()`)
  check('refazer não lê tudo de novo', (await museum((d) => d.nodes.length === MANY + 4)) && reads === after, `${after} ${reads}`)
  undo()
  await museum((d) => d.nodes.length === 4)
  ipcMain.removeHandler('file:read')
  ipcMain.handle('file:read', reading)

  // Marcações: um período com nome e cor
  const products = { SK4: 1956, T3: 1958, T1000: 1963, TP1: 1959, 'Vitsœ 606': 1960, 'Aromaster': 1972, ET22: 1976, AB1: 1987 }
  for (const [name, year] of Object.entries(products)) writeFileSync(join(vault, `${name}.md`), `---\nano: ${year}\n---\n`)
  writeFileSync(join(vault, 'Rams.timeline'), JSON.stringify({ nodes: Object.keys(products).map((name, i) => ({ id: String(i), type: 'file', file: `${name}.md` })) }))
  const rams = (test) => file('Rams.timeline', test)
  await row('Rams.timeline')
  await order('SK4, 1956 | T3, 1958 | TP1, 1959 | Vitsœ 606, 1960 | T1000, 1963 | Aromaster, 1972 | ET22, 1976 | AB1, 1987')
  await sleep(300)
  const plainStrip = await run(`document.querySelector('.time-strip').offsetHeight`)
  const markForm = () => waitFor(`document.querySelector('dialog[open] .time-colors')`, 'janela da marcação')
  const mark = async (name, start, end, color) => {
    await fromBar('Adicionar', 'Marcação')
    await markForm()
    await write(0, name)
    await write(1, start)
    await write(2, end)
    await run(`document.querySelector('dialog[open] .time-colors [aria-label=${q(color)}]').click()`)
    await sleep(50)
  }
  const save = () => run(`document.querySelector('dialog[open] [type=submit]').click()`)
  await mark('Rádios', '1970', '1950', 'Coral')
  check('uma marcação ao contrário avisa e não salva', (await run(`document.querySelector('dialog[open] [type=submit]').disabled && document.querySelector('dialog[open] [role=alert]').textContent`)) === 'O fim vem antes do início.')
  await write(1, '1956')
  await write(2, '1959')
  await save()
  check('uma marcação vai para o arquivo, com a cor do post-it', await rams((d) => d.marks?.length === 1 && d.marks[0].name === 'Rádios' && d.marks[0].color === '1' && d.marks[0].start === '1956' && d.marks[0].end === '1959'), read('Rams.timeline'))
  await noDialog()
  await mark('Era espacial', '1957', '1975', 'Azul')
  await save()
  await noDialog()
  await rams((d) => d.marks.length === 2)
  await sleep(300)
  /** Onde estão a bandeira, a barra de baixo e os pontos das páginas. */
  const seen = () => run(`(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { text: e.textContent, x: r.x, right: r.right, y: r.y, bottom: r.bottom, color: getComputedStyle(e).backgroundColor } }
    const road = box(document.querySelector('.time-road'))
    return { road, strip: box(document.querySelector('.time-strip')), flags: [...document.querySelectorAll('.time-flag')].map(box) }
  })()`)
  const now2 = await seen()
  check('as bandeiras ficam do lado esquerdo', now2.flags.length >= 3 && now2.flags.every((f) => f.x >= now2.road.x && f.right < now2.road.x + (now2.road.right - now2.road.x) / 2), q(now2.flags))
  const letters = await run(`[...new Set([...document.querySelectorAll('.time-flag')].map((f) => getComputedStyle(f).fontSize))].join()`)
  const tints = await run(`[getComputedStyle(document.querySelector('.time-flag:not([data-end=true])')).color, getComputedStyle(document.querySelector('.time-floor')).fill].join(' | ')`)
  check('as bandeiras e a pista têm as cores do tema', ['rgb(30, 30, 30) | rgb(243, 243, 243)', 'rgb(30, 30, 30) | rgb(33, 33, 33)'].includes(tints), tints)
  check('o texto das bandeiras tem 14px, perto e longe', letters === '14px', letters)
  const middles = await run(`(() => {
    const top = document.querySelector('.time-road').getBoundingClientRect().y
    const lines = [...document.querySelectorAll('.time-area-lines')].flatMap((p) => [...p.getAttribute('d').matchAll(/M\\S+ (\\S+?)L/g)].map((m) => top + Number(m[1])))
    return [...document.querySelectorAll('.time-flag')].map((f) => { const r = f.getBoundingClientRect(); return Math.min(...lines.map((y) => Math.abs(y - (r.y + r.height / 2)))) })
  })()`)
  check('a linha passa no meio de cada bandeira', middles.length >= 3 && middles.every((away) => away < 1), q(middles))
  check('e não ficam uma sobre a outra', now2.flags.every((a, i) => now2.flags.every((b, j) => i >= j || a.bottom <= b.y || b.bottom <= a.y || a.right <= b.x || b.right <= a.x)), q(now2.flags))
  check('a linha de baixo tem só as datas, com a altura de sempre', plainStrip === 60 && now2.strip.bottom - now2.strip.y === 60 && now2.strip.text === '1956195819591960196319721976' + '1987', q(now2.strip))
  key('Home')
  for (let i = 0; i < 4; i++) key('Up')
  await soon(async () => / 5 de /.test(await now()))
  await calm()
  const inside = await seen()
  check('dentro do período, o nome continua à vista', inside.flags.some((f) => f.text === 'Era espacial' && f.y > inside.road.y && f.bottom < inside.road.bottom) && !inside.flags.some((f) => f.text === 'Rádios'), q(inside.flags))
  if (process.env.MYNOTES_FOTOS) {
    writeFileSync(join(process.env.MYNOTES_FOTOS, 'marcas-dentro.png'), (await t.page.capturePage()).toPNG())
    await home()
    writeFileSync(join(process.env.MYNOTES_FOTOS, 'marcas.png'), (await t.page.capturePage()).toPNG())
  }
  await run(`[...document.querySelectorAll('.time-flag')].find((f) => f.textContent === 'Era espacial').click()`)
  await markForm()
  if (process.env.MYNOTES_FOTOS) {
    await sleep(300)
    writeFileSync(join(process.env.MYNOTES_FOTOS, 'marcas-janela.png'), (await t.page.capturePage()).toPNG())
  }
  const flagNamed = (name) => run(`(() => { const f = [...document.querySelectorAll('.time-flag')].find((f) => f.textContent === ${q(name)}); return f ? getComputedStyle(f).backgroundColor : '' })()`)
  check('ao mudar, não há botão de salvar', await run(`!document.querySelector('dialog[open] [type=submit]')`))
  await sleep(300)
  check('a janela não cobre as bandeiras', await run(`(() => { const d = document.querySelector('dialog[open]').getBoundingClientRect(); return [...document.querySelectorAll('.time-flag')].every((f) => f.getBoundingClientRect().right < d.x) })()`))
  await write(0, 'Corrida espacial')
  check('o nome muda na hora, com a janela aberta', (await soon(() => flagNamed('Corrida espacial'))) && (await rams((d) => d.marks[1].name === 'Corrida espacial' && d.marks[1].start === '1957' && d.marks.length === 2)) && (await run(`!!document.querySelector('dialog[open]')`)), read('Rams.timeline'))
  await run(`document.querySelector('dialog[open] .time-colors [aria-label="Laranja"]').click()`)
  check('a cor também', await soon(async () => (await flagNamed('Corrida espacial')) === 'rgb(255, 196, 112)'))
  await write(1, '19x')
  await sleep(200)
  check('uma data errada não vale, e a última certa fica', (await run(`!!document.querySelector('dialog[open] [role=alert]')`)) && (await rams((d) => d.marks[1].start === '1957' && d.marks[1].color === '2')), read('Rams.timeline'))
  await write(1, '1958')
  await rams((d) => d.marks[1].start === '1958')
  key('Return')
  check('Enter fecha a janela', await noDialog())
  undo()
  check('tudo o que mudou na janela é um passo só ao desfazer', await rams((d) => d.marks[1].name === 'Era espacial' && d.marks[1].start === '1957' && d.marks[1].color === '#b9d4ff' && d.marks.length === 2), read('Rams.timeline'))
  await run(`document.querySelector('[aria-label="Refazer"]').click()`)
  await rams((d) => d.marks[1].start === '1958')
  await run(`[...document.querySelectorAll('.time-flag')].find((f) => f.textContent === 'Corrida espacial').click()`)
  await markForm()
  await write(1, '1957')
  await rams((d) => d.marks[1].start === '1957')
  key('Escape')
  await noDialog()
  const spanMenu = (name, label) => run(`(async () => {
    const e = [...document.querySelectorAll('.time-flag')].find((s) => s.textContent.endsWith(${q(name)})); const r = e.getBoundingClientRect()
    e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 }))
    await new Promise((d) => setTimeout(d, 100));
    [...document.querySelectorAll('.menu button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === ${q(label)}).click()
  })()`)
  await spanMenu('Corrida espacial', 'Verde')
  check('o menu da bandeira troca a cor', await rams((d) => d.marks[1].color === '4'), read('Rams.timeline'))
  /** Até onde vão as linhas e o fundo da marcação, medidos contra o chão da pista. */
  const reach = () => run(`(() => {
    const right = (e) => e && Math.round(e.getBoundingClientRect().right)
    const line = document.querySelector('.time-area-lines'); const p = line.getPointAtLength(line.getTotalLength()); const floor = document.querySelector('.time-floor')
    const at = (x) => floor.isPointInFill(new DOMPoint(x, p.y))
    return { touches: at(p.x - 3) && !at(p.x + 3) && p.x > floor.getBBox().width / 2, floors: document.querySelectorAll('.time-area-floor').length, edges: document.querySelectorAll('.time-area-edge').length, lines: document.querySelectorAll('.time-area-lines').length }
  })()`)
  await home()
  const full = await reach()
  check('as linhas vão até a borda direita da pista', full.touches, q(full))
  check('e há um fundo para cada marcação', full.floors === 2 && full.edges === 2, q(full))
  await spanMenu('Corrida espacial', 'Fundo colorido')
  const less = await rams((d) => d.marks[1].background === false) && (await reach())
  check('sem fundo, ficam só as linhas e as bandeiras', less.floors === 1 && less.edges === 1 && less.lines === 2 && (await seen()).flags.some((f) => f.text === 'Corrida espacial'), q(less))
  if (process.env.MYNOTES_FOTOS) writeFileSync(join(process.env.MYNOTES_FOTOS, 'marcas-sem-fundo.png'), (await t.page.capturePage()).toPNG())
  await run(`[...document.querySelectorAll('.time-flag')].find((f) => f.textContent === 'Corrida espacial').click()`)
  await markForm()
  check('a janela mostra o fundo desligado', await run(`!document.querySelector('dialog[open] [type=checkbox]').checked`))
  await run(`document.querySelector('dialog[open] [type=checkbox]').click()`)
  if (process.env.MYNOTES_FOTOS) {
    await sleep(300)
    writeFileSync(join(process.env.MYNOTES_FOTOS, 'marcas-janela.png'), (await t.page.capturePage()).toPNG())
  }
  check('e liga de novo, sem deixar nada no arquivo', await rams((d) => !('background' in d.marks[1])))
  key('Escape')
  await noDialog()
  await spanMenu('Corrida espacial', 'Ir para o fim')
  check('e leva até o fim do período', await isAt('1972 6 de 8') || (await isAt('1976 7 de 8')), await now())
  // A linha de baixo pode ser escondida
  const layout = () => run(`(() => { const [road, board] = ['.time-road', '.timeline'].map((s) => document.querySelector(s).getBoundingClientRect()); return { strip: !!document.querySelector('.time-strip'), left: Math.round(board.bottom - road.bottom), on: document.querySelector('[aria-label="Linha de baixo"]').getAttribute('aria-pressed') } })()`)
  const saved = read('Rams.timeline')
  const withStrip = await layout()
  await t.press('Linha de baixo')
  await sleep(300)
  const without = await layout()
  check('o botão esconde a linha de baixo, e a pista ocupa o lugar', withStrip.strip && withStrip.left === 60 && withStrip.on === 'true' && !without.strip && without.left === 0 && without.on === 'false', q([withStrip, without]))
  if (process.env.MYNOTES_FOTOS) writeFileSync(join(process.env.MYNOTES_FOTOS, 'sem-linha.png'), (await t.page.capturePage()).toPNG())
  await home()
  key('Up')
  check('sem ela, a rolagem continua', await isAt('1958 2 de 8'), await now())
  await row('Museu.timeline')
  await soon(async () => (await now()).includes('de 4'))
  check('vale também para as outras timelines', !(await layout()).strip)
  await row('Rams.timeline')
  await soon(async () => (await now()).includes('de 8'))
  await t.press('Linha de baixo')
  await sleep(300)
  check('o mesmo botão mostra de novo, sem mudar o arquivo', (await layout()).strip && read('Rams.timeline') === saved)

  // Sem fim: só a linha e a bandeira
  await home()
  const beforePoint = await reach()
  await mark('Fundação', '1957', '', 'Lilás')
  check('sem fim, não há fundo para escolher', await run(`!document.querySelector('dialog[open] [type=checkbox]')`))
  await save()
  check('uma marcação pode não ter fim', await rams((d) => d.marks.length === 3 && d.marks[2].start === '1957' && !('end' in d.marks[2]) && !('background' in d.marks[2])), read('Rams.timeline'))
  await noDialog()
  await mark('Hoje', '1987', '', 'Ciano')
  await save()
  await rams((d) => d.marks.length === 4)
  await noDialog()
  await sleep(300)
  const single = await reach()
  check('ela é só uma linha, sem fundo', single.lines === beforePoint.lines + 1 && single.floors === beforePoint.floors && single.edges === beforePoint.edges, q([beforePoint, single]))
  const names2 = (await seen()).flags.map((f) => f.text)
  check('com uma bandeira só, com o nome', names2.filter((name) => name.includes('Fundação')).join() === 'Fundação', q(names2))
  if (process.env.MYNOTES_FOTOS) {
    writeFileSync(join(process.env.MYNOTES_FOTOS, 'marcas-ponto.png'), (await t.page.capturePage()).toPNG())
  }
  undo()
  await rams((d) => d.marks.length === 3)
  undo()
  await rams((d) => d.marks.length === 2)
  await spanMenu('Rádios', 'Excluir a marcação')
  check('e exclui', await rams((d) => d.marks.length === 1))
  undo()
  check('desfazer traz de volta', await rams((d) => d.marks.length === 2 && d.marks[0].name === 'Rádios'))

  // Criar e erros
  await t.press('Nova timeline')
  await waitFor(`document.querySelector('.time-empty') || document.querySelector('.name-input')`, 'timeline nova')
  check('uma timeline nova é um arquivo do cofre', await soon(() => readdirSync(vault).some((name) => /^Sem título.*\.timeline$/.test(name))), readdirSync(vault).join())
  key('Escape')
  await row('Errada.timeline')
  check('uma timeline com erro avisa e não é alterada', (await soon(async () => (await t.text('.empty')).includes('erro no arquivo'))) && read('Errada.timeline') === '{"nodes":[{"file":1}]}')
})
