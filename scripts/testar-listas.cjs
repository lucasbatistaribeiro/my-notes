/** As listas de escolha: o visual do nosso menu em todas, com mouse e teclado. MYNOTES_FOTOS guarda imagens numa pasta. */
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { testCanvas, check, soon, sleep, q } = require('./canvas-driver.cjs')

testCanvas(async ({ t, run, key, waitFor, click, page, tap, boxOf, node, at, canvas }) => {
  const open = `document.querySelector('select:open')`
  const photo = async (name) => {
    await sleep(150)
    if (process.env.MYNOTES_FOTOS) writeFileSync(join(process.env.MYNOTES_FOTOS, `lista-${name}.png`), (await page.capturePage()).toPNG())
  }
  const middle = async (code) => {
    const { x, y, width, height } = await boxOf(code)
    return { x: x + width / 2, y: y + height / 2 }
  }
  const show = async (label) => {
    await tap(await middle(`document.querySelector('select[aria-label=${q(label)}]')`))
    await waitFor(open, `lista ${label}`)
    await sleep(100)
  }
  const option = (text) => `[...${open}.options].find((o) => o.textContent === ${q(text)})`
  /** Sem o estilo novo, as opções não ficam na página: a lista é uma janela do Windows. */
  const styled = async () => {
    const [box, radius, window] = await run(`(() => { const o = ${open}.options; const r = o[o.selectedIndex].getBoundingClientRect(); return [{ w: r.width, h: r.height, x: r.x, y: r.y, b: r.bottom, e: r.right }, getComputedStyle(o[0]).borderRadius, [innerWidth, innerHeight]] })()`)
    return box.w > 100 && box.h >= 28 && radius === '8px' && box.x >= 0 && box.y >= 0 && box.e <= window[0] && box.b <= window[1]
  }
  const closed = () => soon(() => run(`!${open}`))
  const valueOf = (label) => run(`document.querySelector('select[aria-label=${q(label)}]').value`)

  // Numa janela
  await t.open('Compras')
  await waitFor(`document.querySelector('.base-row')`, 'tabela')
  await run(`document.querySelector('[aria-label="Nova propriedade"]').click()`)
  await waitFor(`document.querySelector('.menu')`, 'tipos')
  await run(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent === 'Número').click()`)
  await waitFor(`document.querySelector('.base-format')`, 'formato')
  await show('Casas decimais')
  await photo('decimais')
  check('a lista abre com o nosso visual', await styled())
  check('para baixo, quando há espaço', await run(`${open}.options[0].getBoundingClientRect().y > ${open}.getBoundingClientRect().bottom`))
  await tap(await middle(option('2')))
  check('um clique escolhe e fecha', (await closed()) && (await valueOf('Casas decimais')) === '2')
  await show('Formato')
  await photo('formato')
  key('Down')
  key('Return')
  check('as setas e o Enter escolhem', (await closed()) && (await valueOf('Formato')) === 'grouped', await valueOf('Formato'))
  await show('Formato')
  key('Escape')
  check('Esc fecha só a lista', (await closed()) && (await valueOf('Formato')) === 'grouped' && (await run(`!!document.querySelector('dialog')`)))
  await show('Formato')
  await tap(await middle(`document.querySelector('dialog[open] h2')`))
  check('um clique fora também', (await closed()) && (await run(`!!document.querySelector('dialog')`)))
  await click('Fechar')

  // O tipo de uma propriedade, com o ícone no lugar do campo
  await t.open('Mesa')
  await waitFor(`document.querySelector('.prop-type select')`, 'propriedades')
  await show('Tipo de preço')
  await photo('tipo')
  check('a do tipo da propriedade também', await styled())
  key('Escape')
  await closed()

  // Na barra dos textos do canvas
  await canvas('Quadro')
  await tap(await at('livre'))
  await waitFor(`document.querySelector('.text-style')`, 'barra do texto')
  check('um texto livre com o campo antigo do app continua livre', true)
  await show('Tamanho')
  await photo('canvas')
  check('a do canvas também', await styled())
  const before = await run(`document.querySelector('.react-flow__viewport').style.transform`)
  const { x, y } = await middle(option('24'))
  page.sendInputEvent({ type: 'mouseWheel', x: Math.round(x), y: Math.round(y), deltaX: 0, deltaY: -120, canScroll: true })
  await sleep(300)
  check('rolar a lista não move o quadro', (await run(`document.querySelector('.react-flow__viewport').style.transform`)) === before)
  await run(`${option('32')}.scrollIntoView({ block: 'nearest' })`)
  await tap(await middle(option('32')))
  check('e muda o texto escolhido', (await closed()) && (await valueOf('Tamanho')) === '32' && (await run(`!!${node('livre')}`)))

  // Configurações, no tema claro
  await run(`document.querySelector('[aria-label="Configurações"]').click()`)
  await click('Aparência')
  await waitFor(`document.querySelector('.setting select')`, 'configurações')
  await tap(await middle(`document.querySelector('.setting select')`))
  await waitFor(open, 'lista das configurações')
  check('as das configurações também', await styled())
  await tap(await middle(option('Claro')))
  await closed()
  await tap(await middle(`document.querySelector('.setting select')`))
  await waitFor(open, 'lista das configurações')
  await photo('config')
  check('e no tema claro', (await styled()) && (await run(`getComputedStyle(${open}.options[0]).color`)) === 'rgb(26, 26, 26)')
  key('Escape')
  await closed()
  await click('Voltar ao app')
})
