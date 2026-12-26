// O zoom das páginas. Iniciado por testar.mjs.
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { start, sleep, until } = require('./driver.cjs')

const read = (path) => readFileSync(join(process.env.MYNOTION_COFRE, path), 'utf8')
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : `\n      ${detail}`}`)
}

async function main() {
  const { win, page, errors, run, open, ready, key, press, waitFor, click } = await start()
  const q = JSON.stringify
  const soon = (test) => until(async () => test(), '', 4000).then(() => true, () => false)
  const percent = () => run(`document.querySelector('.page-zoom .zoom')?.textContent ?? null`)
  const zoomIs = (wanted) => soon(async () => (await percent()) === wanted)
  /** Onde está um trecho do texto, na tela. */
  const boxOf = (text) =>
    run(`(() => { const w = document.createTreeWalker(document.querySelector('.cm-content'), 4); for (let e; (e = w.nextNode()); ) { const i = e.data.indexOf(${q(text)}); if (i < 0) continue; const r = document.createRange(); r.setStart(e, i); r.setEnd(e, i + ${text.length}); const b = r.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, height: b.height, y: b.y + b.height / 2 } } return null })()`)
  const box = (selector) => run(`(() => { const r = document.querySelector(${q(selector)})?.getBoundingClientRect(); return r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, y: r.y + r.height / 2 } })()`)
  const mouse = (type, x, y, more = {}) => page.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), ...more })
  const clickAt = async (x, y) => {
    mouse('mouseDown', x, y, { button: 'left', clickCount: 1 })
    mouse('mouseUp', x, y, { button: 'left', clickCount: 1 })
    await sleep(100)
  }
  const wheel = (x, y, deltaY) => page.sendInputEvent({ type: 'mouseWheel', x: Math.round(x), y: Math.round(y), deltaX: 0, deltaY, modifiers: ['control'], canScroll: true })
  const near = (a, b, slack = 2) => Math.abs(a - b) <= slack
  win.setBounds({ width: 1500, height: 900 })
  await ready()

  // Os jeitos de mudar
  await open('Texto')
  check('começa em 100%', (await percent()) === '100%', await percent())
  const normal = { word: await boxOf('primeira'), title: await box('.page-title textarea'), image: await box('.lp-image'), column: await box('.cm-content') }
  await press('Aproximar')
  check('o + da barra de baixo aumenta', await zoomIs('110%'), await percent())
  await press('Afastar')
  check('e o - diminui', await zoomIs('100%'), await percent())
  await run(`document.querySelector('.cm-content').focus()`)
  key('=', ['control'])
  check('Ctrl e + aumentam', await zoomIs('110%'), await percent())
  key('=', ['control', 'shift'])
  check('também com Shift', await zoomIs('120%'), await percent())
  await run(`document.querySelector('.page-title textarea').focus()`)
  key('=', ['control'])
  check('e com o cursor no nome da página', await zoomIs('130%'), await percent())
  key('-', ['control'])
  check('Ctrl e - diminuem', await zoomIs('120%'), await percent())
  check('o zoom do app não muda junto', page.getZoomFactor() === 1, String(page.getZoomFactor()))
  await press('Voltar a 100%')
  check('a porcentagem volta a 100%', await zoomIs('100%'), await percent())
  for (let n = 1; n <= 5; n++) {
    key('=', ['control'])
    await zoomIs(`${100 + n * 10}%`)
  }
  await sleep(150)

  // O que muda
  const big = { word: await boxOf('primeira'), title: await box('.page-title textarea'), image: await box('.lp-image'), column: await box('.cm-content') }
  check('o texto cresce', near(big.word.height / normal.word.height, 1.5, 0.05), q([normal.word, big.word]))
  check('o nome, a imagem e a coluna também', near(big.title.height / normal.title.height, 1.5, 0.05) && big.image.width > normal.image.width * 1.3 && big.column.width > normal.column.width * 1.2, q([normal, big]))
  check('nada passa da largura da página', await run(`(() => { const s = document.querySelector('.cm-scroller'); return s.scrollWidth <= s.clientWidth + 1 })()`))
  check('a barra de baixo continua do mesmo tamanho', (await box('footer')).height < 40)
  await page.capturePage().then((image) => process.env.MYNOTION_FOTO && require('node:fs').writeFileSync(process.env.MYNOTION_FOTO, image.toPNG()))

  // O mouse acerta o lugar
  const word = await boxOf('segunda')
  await clickAt(word.right - 1, word.y)
  await page.insertText('X')
  check('clicar põe o cursor no lugar certo', await soon(() => read('Texto.md').includes('segundaX')), read('Texto.md').slice(0, 80))
  const caret = await box('.cm-cursor-primary')
  const typed = await boxOf('segundaX')
  check('e o cursor aparece ali', near(caret.left, typed.right, 3) && near(caret.y, typed.y, 4), q([caret, typed]))
  key('Backspace')
  await soon(() => !read('Texto.md').includes('segundaX'))

  // Os botões do lado e arrastar
  const target = await boxOf('terceira')
  mouse('mouseMove', target.left + 9, target.y)
  mouse('mouseMove', target.left + 5, target.y)
  await waitFor(`document.querySelector('.block-tools:not([hidden])')`, 'botões do bloco')
  await sleep(100)
  const grip = await box('.drag-block')
  check('os botões ficam ao lado da linha', near(grip.y, target.y, 5) && grip.right <= target.left + 2 && target.left - grip.right < 20, q([grip, target]))
  const first = await boxOf('primeira')
  const [x, y] = [(grip.left + grip.right) / 2, grip.y]
  const to = { x: first.left - 10, y: first.top + 4 }
  mouse('mouseMove', x, y)
  mouse('mouseDown', x, y, { button: 'left', clickCount: 1 })
  for (const part of [0.3, 0.7, 1]) {
    mouse('mouseMove', x + (to.x - x) * part, y + (to.y - y) * part, { button: 'left', modifiers: ['leftButtonDown'] })
    await sleep(40)
  }
  await soon(() => run(`!!document.querySelector('.drop-line:not([hidden])')`))
  const [ghost, mark] = [await box('.drag-ghost'), await box('.drop-line')]
  check('a sombra segue o mouse', ghost && near(ghost.left, to.x + 12, 4) && near(ghost.top, to.y - 12, 4), q([ghost, to]))
  check('e a linha aparece no destino', mark && near(mark.top, first.top, 10) && near(mark.left, first.left, 6 * 1.5 + 1), q([mark, first]))
  mouse('mouseUp', to.x, to.y, { button: 'left', clickCount: 1 })
  check('soltar muda o bloco de lugar', await soon(() => read('Texto.md').startsWith('terceira\nprimeira')), read('Texto.md').slice(0, 80))

  // Os menus continuam do tamanho normal
  await run(`document.querySelector('.cm-content').focus()`)
  key('End', ['control'])
  await sleep(100)
  await page.insertText('/')
  await waitFor(`document.querySelector('.add-menu')?.getBoundingClientRect().y > 0`, 'menu /')
  await sleep(150)
  const [menu, slash] = [await box('.add-menu'), await box('.cm-cursor-primary')]
  check('o menu / não cresce e abre junto do cursor', near(menu.width, 324, 3) && near(menu.left, slash.left, 30) && (near(menu.top, slash.bottom, 20) || near(menu.bottom, slash.top, 20)), q([menu, slash]))
  key('Escape')
  await sleep(100)
  key('Backspace')

  // A roda do mouse
  await open('Longa')
  check('as outras páginas usam o mesmo zoom', (await percent()) === '150%' && near((await boxOf('linha 1')).height, big.word.height, 1))
  await run(`document.querySelector('.cm-scroller').scrollTop = 4000`)
  await sleep(300)
  const area = await box('.cm-scroller')
  const at = { x: (area.left + area.right) / 2, y: area.top + 300 }
  /** A linha que está na altura do mouse. */
  const under = () => run(`(() => { const l = [...document.querySelectorAll('.cm-line')].find((l) => { const r = l.getBoundingClientRect(); return r.top <= ${at.y} && r.bottom > ${at.y} }); return l?.textContent })()`)
  const before = await under()
  wheel(at.x, at.y, 100)
  check('Ctrl e rolar para cima aumentam', await zoomIs('160%'), await percent())
  await sleep(200)
  check('o texto embaixo do mouse fica no lugar', !!before && (await under()) === before, q([before, await under()]))
  for (const [n, wanted] of [[1, '150%'], [2, '140%'], [3, '130%'], [4, '120%'], [5, '110%'], [6, '100%']]) {
    wheel(at.x, at.y, -100)
    if (!(await zoomIs(wanted))) check(`descer ${n}`, false, await percent())
  }
  await sleep(200)
  const now = await boxOf(before)
  check('e continua à vista ao voltar', now && Math.abs(now.y - at.y) < 60, q([now, at]))
  for (let n = 0; n < 16; n++) {
    key('=', ['control'])
    await sleep(30)
  }
  check('vai até 200%', await zoomIs('200%'), await percent())
  for (let n = 0; n < 20; n++) {
    key('-', ['control'])
    await sleep(30)
  }
  check('e até 50%', await zoomIs('50%'), await percent())
  key('0', ['control'])
  check('Ctrl e 0 voltam a 100%', await zoomIs('100%'), await percent())

  // Uma base dentro da página
  await open('Com base')
  for (let n = 1; n <= 5; n++) {
    key('=', ['control'])
    await zoomIs(`${100 + n * 10}%`)
  }
  await waitFor(`document.querySelector('.lp-embed .base-grip')`, 'base na página')
  await sleep(300)
  const edge = await box('.lp-embed .base-grip')
  const ex = (edge.left + edge.right) / 2
  mouse('mouseMove', ex, edge.y)
  mouse('mouseDown', ex, edge.y, { button: 'left', clickCount: 1 })
  mouse('mouseMove', ex + 40, edge.y, { button: 'left', modifiers: ['leftButtonDown'] })
  mouse('mouseMove', ex + 90, edge.y, { button: 'left', modifiers: ['leftButtonDown'] })
  await sleep(100)
  const moved = await box('.lp-embed .base-grip')
  mouse('mouseUp', ex + 90, edge.y, { button: 'left', clickCount: 1 })
  check('a coluna da base acompanha o mouse', near((moved.left + moved.right) / 2, ex + 90, 8), q([edge, moved]))

  // Fora das páginas
  await open('Quadro')
  await waitFor(`document.querySelector('.card')`, 'canvas')
  check('os cartões do canvas não mudam', near(await run(`parseFloat(getComputedStyle(document.querySelector('.card')).zoom)`), 1, 0) && (await percent()) === null)
  await run(`document.activeElement.blur()`)
  key('-', ['control'])
  check('ali, Ctrl e - mudam o zoom do app', await soon(() => page.getZoomFactor() < 1), String(page.getZoomFactor()))
  key('0', ['control'])
  await soon(() => page.getZoomFactor() === 1)
  await open('Texto')
  check('o zoom continua ao voltar para a página', (await percent()) === '150%', await percent())
  key('-', ['control', 'alt'])
  check('Ctrl, Alt e - mudam o do app também na página', (await soon(() => page.getZoomFactor() < 1)) && (await percent()) === '150%', `${page.getZoomFactor()} ${await percent()}`)
  key('0', ['control', 'alt'])
  await soon(() => page.getZoomFactor() === 1)

  // Fica guardado
  const loaded = new Promise((done) => page.once('did-finish-load', done))
  page.reload()
  await loaded
  await ready()
  check('continua ao abrir o app de novo', await zoomIs('150%'), await percent())
  await click('Texto')
  check('sem erros no console', !errors.length, errors.join(' | '))
}

main()
  .catch((error) => {
    failed++
    console.log(`FALHA ${error.stack}`)
  })
  .finally(() => require('electron').app.exit(failed ? 1 : 0))
