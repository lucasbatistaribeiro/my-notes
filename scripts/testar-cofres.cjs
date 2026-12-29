/** A barra dos cofres e a aparência deles. MYNOTION_FOTOS guarda imagens numa pasta. */
const { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { dialog, shell } = require('electron')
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

  // Janela baixa, com muitos cofres
  const more = ['Um', 'Dois', 'Três', 'Quatro', 'Cinco', 'Seis'].map((name) => join(casa, '..', name))
  for (const path of more) mkdirSync(path)
  const listed = join(process.env.MYNOTION_DADOS, 'cofres.json')
  writeFileSync(listed, JSON.stringify([...JSON.parse(readFileSync(listed, 'utf8')), ...more]))
  await run(`dispatchEvent(new Event('focus'))`)
  await waitFor(`document.querySelectorAll('.ribbon-vault').length === 9`, 'muitos cofres')
  t.win.setContentSize(900, 360)
  await sleep(400)
  check('numa janela baixa, a configuração continua na tela', await run(`document.querySelector('.ribbon-settings').getBoundingClientRect().bottom <= innerHeight && document.querySelector('.ribbon-vaults').scrollHeight > document.querySelector('.ribbon-vaults').clientHeight`))
  const list = `document.querySelector('.ribbon-vaults')`
  check('a lista de cofres não mostra barra de rolagem', await run(`${list}.offsetWidth === ${list}.clientWidth`))
  await run(`${list}.scrollTop = 0`)
  page.sendInputEvent({ type: 'mouseWheel', ...(await middle(list)), deltaX: 0, deltaY: -120, canScroll: true })
  check('a roda do mouse rola os cofres', await soon(() => run(`${list}.scrollTop > 0`)), await run(`${list}.scrollTop`))
  await sleep(300)
  await run(`${list}.scrollTop = 0`)
  await run(`${vault('Seis')}.click()`)
  const inside = `(() => { const a = ${list}.getBoundingClientRect(), b = document.querySelector('.ribbon-vault[aria-current]').getBoundingClientRect(); return b.top >= a.top - 1 && b.bottom <= a.bottom + 1 })()`
  check('o cofre aberto fica à vista', await soon(async () => (await names()).includes('*Seis') && (await run(inside)) && (await run(`${list}.scrollTop > 0`))), await names())
  await photo('baixa')

  // Criar um cofre. A janela do Windows que escolhe a pasta é trocada por uma resposta pronta.
  t.win.setContentSize(1280, 820)
  await sleep(300)
  const places = join(casa, '..', '..', 'lugar')
  mkdirSync(join(places, 'outro'), { recursive: true })
  let asked = 0
  const answer = (path) => (dialog.showOpenDialog = async () => (asked++, path ? { canceled: false, filePaths: [path] } : { canceled: true, filePaths: [] }))
  const inDialog = () => run(`document.querySelector('.new-vault')?.textContent ?? ''`)
  const plus = async () => tap(await middle(`document.querySelector('.ribbon-square')`))
  const nameIt = async (name) => {
    await waitFor(`document.querySelector('.new-vault input')`, 'nome do cofre')
    await run(`(() => { const i = document.querySelector('.new-vault input'); i.focus(); i.select() })()`)
    await page.insertText(name)
    await sleep(150)
    key('Return')
  }
  answer(null)
  await plus()
  check('na primeira vez, o + pergunta onde criar a pasta mynotion', await soon(async () => (await inDialog()).includes('Onde você quer criar a pasta mynotion?')), await inDialog())
  await photo('onde')
  await click('Escolher o lugar…')
  await soon(() => asked === 1)
  await sleep(200)
  check('desistir não cria nada', asked === 1 && (await inDialog()).includes('Onde você quer') && !existsSync(join(places, 'mynotion')))
  answer(estudos)
  await click('Escolher o lugar…')
  check('um lugar dentro de um cofre é recusado', (await soon(async () => (await inDialog()).includes('faz parte do cofre Estudos'))) && !existsSync(join(estudos, 'mynotion')), await inDialog())
  answer(places)
  await click('Escolher o lugar…')
  check('a pasta mynotion é criada no lugar escolhido', (await soon(async () => (await inDialog()).includes(join(places, 'mynotion')))) && existsSync(join(places, 'mynotion')), await inDialog())
  check('o nome já recebe o texto', await run(`document.activeElement === document.querySelector('.new-vault input')`))
  await photo('nome')
  await nameIt('a:b')
  check('um nome que o Windows recusa é explicado', await soon(async () => (await inDialog()).includes('O nome não pode ter')), await inDialog())
  await nameIt('Viagens')
  check('o cofre novo é criado e abre', (await soon(async () => (await names()).endsWith('*Viagens') && !(await inDialog()))) && existsSync(join(places, 'mynotion', 'Viagens')), await names())
  asked = 0
  await plus()
  await nameIt('viagens')
  check('nome repetido é recusado, sem perguntar o lugar de novo', (await soon(async () => (await inDialog()).includes('Já existe'))) && asked === 0, await inDialog())
  await nameIt('Receitas')
  check('o segundo cofre só pede o nome', (await soon(async () => (await names()).endsWith('*Receitas'))) && existsSync(join(places, 'mynotion', 'Receitas')) && asked === 0, await names())
  answer(join(places, 'mynotion'))
  await plus()
  await click('Mudar…')
  await soon(() => asked === 1)
  await sleep(200)
  check('escolher a própria pasta mynotion não cria outra dentro', !existsSync(join(places, 'mynotion', 'mynotion')) && !(await inDialog()).includes(join('mynotion', 'mynotion')), await inDialog())
  await click('Fechar')
  writeFileSync(join(process.env.MYNOTION_DADOS, 'pasta-dos-cofres.json'), JSON.stringify(join(places, 'sumiu', 'mynotion')))
  await plus()
  check('se a pasta sumiu, pergunta de novo', await soon(async () => (await inDialog()).includes('não foi encontrada. Onde ela deve ficar agora?')), await inDialog())
  answer(join(places, 'outro'))
  await click('Abrir uma pasta que já existe…')
  check('uma pasta que já existe ainda pode ser aberta', await soon(async () => (await names()).endsWith('*outro')), await names())

  // Renomear
  const home = join(places, 'mynotion')
  const box = () => run(`document.querySelector('dialog')?.textContent ?? ''`)
  const rename = async (from, to) => {
    await menu(from, 'Renomear…')
    await waitFor(`document.querySelector('dialog[aria-label="Renomear cofre"] input')`, 'renomear')
    await run(`document.querySelector('dialog input').select()`)
    await page.insertText(to)
    await sleep(150)
    key('Return')
  }
  check('o menu tem renomear e excluir', (await menu('Viagens')) === 'Renomear…,Mudar a aparência…,Mover para cima,Mover para baixo,Tirar da lista,Excluir…', await menu('Viagens'))
  check('o rodapé do painel só tem a lixeira', (await run(`document.querySelector('.side-foot').textContent + document.querySelectorAll('.side-foot button').length`)) === '1')
  await tap(await middle(vault('Viagens')))
  await soon(async () => (await names()).includes('*Viagens'))
  key('n', ['control'])
  check('uma nota no cofre', await soon(() => existsSync(join(home, 'Viagens', 'Sem título.md'))))
  const color = await back('Viagens')
  const order = await names()
  await rename('Viagens', 'Receitas')
  check('renomear não usa um nome que já existe', (await soon(async () => (await box()).includes('Já existe Receitas'))) && existsSync(join(home, 'Viagens')), await box())
  await photo('renomear')
  key('Escape')
  await waitFor(`!document.querySelector('dialog')`, 'janela fechada')
  await rename('Viagens', 'Férias 2026')
  check('renomear o cofre aberto muda a pasta e o mantém no lugar', (await soon(async () => (await names()) === order.replace('Viagens', 'Férias 2026') && !(await box()))) && existsSync(join(home, 'Férias 2026', 'Sem título.md')) && !existsSync(join(home, 'Viagens')), `${await names()} ${await box()}`)
  check('com a mesma aparência', (await back('Férias 2026')) === color)
  check('e as mesmas abas', await soon(() => run(`[...document.querySelectorAll('[role=tab]')].some((t) => t.textContent.includes('Sem título'))`)))
  writeFileSync(join(home, 'Férias 2026', 'De fora.md'), 'x')
  check('e continua atento à pasta', await soon(() => run(`[...document.querySelectorAll('.row')].some((r) => r.textContent.includes('De fora'))`)))
  await rename('Receitas', 'Cozinha')
  check('também um que está fechado', (await soon(async () => (await names()).includes('Cozinha'))) && existsSync(join(home, 'Cozinha')) && (await names()).includes('*Férias 2026'), await names())

  // Excluir. Nos testes, a Lixeira do Windows é outra pasta.
  const bin = join(places, 'lixo')
  mkdirSync(bin)
  let sent = []
  shell.trashItem = async (path) => (renameSync(path, join(bin, `${sent.length}`)), sent.push(path))
  const remove = async (name) => {
    await menu(name, 'Excluir…')
    await waitFor(`document.querySelector('dialog[aria-label="Excluir cofre"]')`, 'excluir')
  }
  await remove('Cozinha')
  check('excluir mostra a pasta e começa no Cancelar', (await box()).includes(join(home, 'Cozinha')) && (await run(`document.activeElement.textContent`)) === 'Cancelar', await box())
  await photo('excluir')
  await click('Cancelar')
  await sleep(200)
  check('cancelar não exclui', !sent.length && existsSync(join(home, 'Cozinha')) && (await names()).includes('Cozinha'))
  await remove('Cozinha')
  await click('Excluir cofre')
  check('excluir manda a pasta para a lixeira e tira da barra', (await soon(async () => !(await names()).includes('Cozinha'))) && sent.join() === join(home, 'Cozinha'), `${sent} ${await names()}`)
  const indexes = () => readdirSync(join(process.env.MYNOTION_DADOS, 'indices')).filter((name) => name.endsWith('.db')).length
  const indexed = indexes()
  await remove('Férias 2026')
  await click('Excluir cofre')
  check('excluir o aberto abre outro', (await soon(async () => !(await names()).includes('Férias') && (await names()).includes('*'))) && existsSync(join(bin, '1', 'Sem título.md')), await names())
  check('e apaga o índice dele', indexes() <= indexed, `${indexed} ${indexes()}`)
  const now = (await names()).split(',').find((name) => name.startsWith('*')).slice(1)
  shell.trashItem = async () => { throw new Error('presa') }
  await remove(now)
  await click('Excluir cofre')
  check('se a lixeira falhar, o cofre continua aberto', (await soon(async () => (await box()).includes('Não deu para mandar a pasta'))) && (await names()).includes(`*${now}`), await box())
  key('Escape')
  await waitFor(`!document.querySelector('dialog')`, 'janela fechada')
  check('e funcionando', (await run(`window.mynotion.vaultSettings().then(() => 'sim', (e) => e.message)`)) === 'sim')

  // Uma pasta com outro cofre dentro
  shell.trashItem = async (path) => sent.push(path)
  const around = join(casa, '..')
  writeFileSync(listed, JSON.stringify([...JSON.parse(readFileSync(listed, 'utf8')), around]))
  const before = sent.length
  const refused = (call) => run(`${call}.then(() => 'aceitou', (e) => e.message)`)
  check('uma pasta com outro cofre dentro não pode ser excluída', (await refused(`window.mynotion.deleteVault(${q(around)})`)).includes('fica dentro dessa pasta') && sent.length === before)
  check('nem renomeada', (await refused(`window.mynotion.renameVault(${q(around)}, 'x')`)).includes('fica dentro dessa pasta'))
  check('nem uma pasta fora da lista', (await refused(`window.mynotion.deleteVault(${q(places)})`)).includes('não está na lista') && sent.length === before)
})
