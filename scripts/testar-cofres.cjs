/** A barra dos cofres e a aparência deles. MYNOTION_FOTOS guarda imagens numa pasta. */
const { existsSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { testCanvas, check, soon, sleep, q } = require('./canvas-driver.cjs')

const [casa, estudos, trabalho] = JSON.parse(process.env.MYNOTION_COFRES)
const lookFile = (vault) => join(vault, '.mynotion', 'aparencia.json')
const saved = (vault) => existsSync(lookFile(vault)) && JSON.parse(readFileSync(lookFile(vault), 'utf8'))

testCanvas(async ({ t, run, key, waitFor, click, page, tap, boxOf }) => {
  const photo = async (name) => {
    await sleep(200)
    if (process.env.MYNOTION_FOTOS) writeFileSync(join(process.env.MYNOTION_FOTOS, `cofres-${name}.png`), (await page.capturePage()).toPNG())
  }
  const names = () => run(`[...document.querySelectorAll('.ribbon-vault')].map((b) => (b.ariaCurrent ? '*' : '') + b.ariaLabel.slice(6)).join(',')`)
  const vault = (name) => `document.querySelector('.ribbon-vault[aria-label="Cofre ${name}"]')`
  const back = (name) => run(`getComputedStyle(${vault(name)}.firstChild).backgroundImage`)
  const middle = async (code) => {
    const { x, y, width, height } = await boxOf(code)
    return { x: x + width / 2, y: y + height / 2 }
  }
  const menu = async (name, item) => {
    await tap(await middle(vault(name)), { button: 'right' })
    await waitFor(`document.querySelector('.menu')`, 'menu')
    const items = await run(`[...document.querySelectorAll('.menu button')].map((b) => b.textContent).join(',')`)
    if (item) await run(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent === ${q(item)}).click()`)
    else key('Escape')
    return items
  }
  const press = (group, at) => run(`document.querySelectorAll('.look-grid[aria-label="${group}"] button')[${at}].click()`)

  await waitFor(`document.querySelectorAll('.ribbon-vault').length === 4`, 'cofres')
  check('cada cofre é um quadrado', (await names()) === '*Casa,Estudos,Trabalho,sumiu', await names())
  const born = [await back('Casa'), await back('Estudos'), await back('Trabalho')]
  check('sem escolha, cada um tem o seu degradê', born.every((css) => css.startsWith('radial-gradient')) && new Set(born).size === 3, born)
  await photo('barra')

  // Trocar
  await tap(await middle(vault('Estudos')))
  check('um clique troca de cofre, e a ordem não muda', await soon(async () => (await names()) === 'Casa,*Estudos,Trabalho,sumiu' && (await run(`[...document.querySelectorAll('.row')].some((r) => r.title === 'Aula.md')`))), await names())
  check('abrir não grava nada no cofre', !existsSync(join(estudos, '.mynotion')))
  await menu('Estudos', 'Mover para cima')
  check('dá para mudar a ordem', await soon(async () => (await names()) === '*Estudos,Casa,Trabalho,sumiu'), await names())
  check('o cofre aberto não sai da lista', !(await menu('Estudos')).includes('Tirar'))
  await tap(await middle(vault('sumiu')))
  check('um que sumiu abre a lista, para localizar', await soon(() => run(`document.querySelector('dialog .vaults')?.textContent.includes('Localizar')`)))
  await click('Fechar')

  // Aparência
  await tap(await middle(vault('Estudos')))
  await waitFor(`document.querySelectorAll('.look-grid').length === 2`, 'aparência')
  const first = await run(`document.querySelector('.look-grid button').style.background`)
  await click('Gerar outros')
  check('gerar outros troca os degradês', (await run(`document.querySelector('.look-grid button').style.background`)) !== first)
  await press('Degradê', 3)
  check('o degradê vale na hora', await soon(async () => (await back('Estudos')) === (await run(`getComputedStyle(document.querySelectorAll('.look-grid button')[3]).backgroundImage`))))
  check('e fica no cofre', await soon(() => saved(estudos)?.type === 'gradient' && saved(estudos).spots.length === 3), saved(estudos))
  await photo('janela')
  await press('Cor', 5)
  check('uma cor da paleta', (await soon(() => saved(estudos)?.type === 'color')) && (await back('Estudos')) === 'none', saved(estudos))
  // Vários cliques seguidos: vale o último.
  for (const at of [0, 1, 2, 3, 7]) await press('Cor', at)
  await soon(() => saved(estudos)?.color === '4')
  await sleep(500)
  check('cliques seguidos ficam com o último', saved(estudos)?.color === '4' && !(await run(`document.querySelector('.notice, dialog .problem')?.textContent ?? ''`)), saved(estudos))

  // Uma imagem do computador
  if (!page.debugger.isAttached()) page.debugger.attach('1.3')
  const send = (method, params) => page.debugger.sendCommand(method, params)
  await send('Page.enable')
  await send('Page.setInterceptFileChooserDialog', { enabled: true })
  const chooser = new Promise((done) => page.debugger.on('message', (_, method, params) => method === 'Page.fileChooserOpened' && done(params)))
  await tap(await middle(`[...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Escolher imagem…')`))
  const { backendNodeId } = await chooser
  await send('DOM.setFileInputFiles', { files: [process.env.MYNOTION_IMAGEM], backendNodeId })
  check('uma imagem do computador', (await soon(() => saved(estudos)?.type === 'image')) && (await back('Estudos')).startsWith('url("data:image/webp'), saved(estudos)?.type)
  check('cortada e pequena', saved(estudos).data.length < 60_000, saved(estudos).data?.length)
  await click('Fechar')
  await menu('Trabalho', 'Mudar a aparência…')
  await waitFor(`document.querySelector('.look')`, 'aparência')
  await press('Cor', 0)
  check('também de um cofre fechado', (await soon(() => saved(trabalho)?.color === '3')) && (await names()).includes('*Estudos'))
  await click('Fechar')

  // Mudanças de fora
  writeFileSync(lookFile(estudos), JSON.stringify({ type: 'color', color: '1' }))
  check('uma mudança de outro computador aparece', await soon(async () => (await back('Estudos')) === 'none'))
  writeFileSync(lookFile(estudos), JSON.stringify({ type: 'image', data: 'https://exemplo.com/a.png' }))
  check('um arquivo estranho é ignorado', await soon(async () => (await back('Estudos')) === born[1]), await back('Estudos'))
  check('só muda cofres da lista', (await run(`window.mynotion.setVaultLook(${q(join(casa, 'Pasta'))}, { type: 'color', color: '1' }).then(() => 'mudou', () => 'recusou')`)) === 'recusou')
  await menu('sumiu', 'Tirar da lista')
  check('tirar da lista tira da barra', await soon(async () => (await names()) === '*Estudos,Casa,Trabalho'), await names())

  // Janela baixa
  t.win.setContentSize(900, 360)
  await sleep(400)
  check('numa janela baixa, as ações continuam na tela', await run(`document.querySelector('.ribbon-actions').getBoundingClientRect().bottom <= innerHeight && document.querySelector('.ribbon-vaults').scrollHeight > document.querySelector('.ribbon-vaults').clientHeight`))
  const list = `document.querySelector('.ribbon-vaults')`
  check('a lista de cofres não mostra barra de rolagem', await run(`${list}.offsetWidth === ${list}.clientWidth`))
  await run(`${list}.scrollTop = 0`)
  page.sendInputEvent({ type: 'mouseWheel', ...(await middle(list)), deltaX: 0, deltaY: -120, canScroll: true })
  check('a roda do mouse rola os cofres', await soon(() => run(`${list}.scrollTop > 0`)), await run(`${list}.scrollTop`))
  await sleep(300)
  await run(`${list}.scrollTop = 0`)
  await run(`${vault('Trabalho')}.click()`)
  const inside = `(() => { const a = ${list}.getBoundingClientRect(), b = document.querySelector('.ribbon-vault[aria-current]').getBoundingClientRect(); return b.top >= a.top - 1 && b.bottom <= a.bottom + 1 })()`
  check('o cofre aberto fica à vista', await soon(async () => (await names()).includes('*Trabalho') && (await run(inside)) && (await run(`${list}.scrollTop > 0`))), await names())
  await photo('baixa')
})
