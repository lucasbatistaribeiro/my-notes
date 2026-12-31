// Abre o app compilado e o controla como uma pessoa faria: teclado, mouse e tela.
const { app, BrowserWindow } = require('electron')
const { spawn } = require('node:child_process')
const { join } = require('node:path')

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
/** Quanto tempo o app precisa ficar sem nada para gravar, para o teste acreditar. */
const QUIET = 200

async function until(check, what, timeout = 8_000) {
  const end = Date.now() + timeout
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error(`Tempo esgotado: ${what}`)
    await sleep(20)
  }
}

/**
 * Outro programa segurando um arquivo, como o antivírus ou o backup: enquanto isso, ninguém mais lê nem grava nele.
 * Com text, o texto é gravado antes. held chega quando o arquivo está preso, e released quando foi solto.
 */
function hold(file, ms, text) {
  const script = `${text === undefined ? '' : '[IO.File]::WriteAllText($env:MYNOTES_PRESO, $env:MYNOTES_TEXTO); '}$f = [IO.File]::Open($env:MYNOTES_PRESO, 'Open', 'Read', 'None'); 'preso'; Start-Sleep -Milliseconds ${Number(ms)}; $f.Close()`
  const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, env: { ...process.env, MYNOTES_PRESO: file, MYNOTES_TEXTO: text ?? '' } })
  const held = new Promise((done, fail) => {
    child.stdout.on('data', (part) => String(part).includes('preso') && done())
    child.on('close', () => fail(new Error(`Não deu para segurar ${file}`)))
  })
  const released = new Promise((done) => child.on('close', done))
  return { held, released }
}

async function start() {
  // Sem isto, a página para de desenhar quando outra janela cobre a do teste, e o mouse simulado falha.
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  // A janela não aparece nem tira o foco de outro programa. Para ver o teste: MYNOTES_OCULTA=0.
  process.env.MYNOTES_OCULTA ??= '1'
  require(join(__dirname, '../out/main/main.js'))
  await app.whenReady()
  const win = await until(() => BrowserWindow.getAllWindows()[0], 'janela')
  const page = win.webContents
  const errors = []
  page.on('console-message', (event) => event.level === 'error' && errors.push(event.message))
  if (page.isLoading()) await new Promise((done) => page.once('did-finish-load', done))
  const run = (code) => page.executeJavaScript(code)
  // Roda qualquer teste com as páginas em outro zoom: MYNOTES_ZOOM=150.
  if (process.env.MYNOTES_ZOOM) {
    // Mais alta, para caber na tela o que os testes procuram.
    win.setBounds({ width: 1500, height: 1400 })
    await run(`localStorage.setItem('zoom-paginas', ${Number(process.env.MYNOTES_ZOOM)})`)
    const loaded = new Promise((done) => page.once('did-finish-load', done))
    page.reload()
    await loaded
  }
  const text = (selector) => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`)
  const waitFor = (code, what, timeout) => until(() => run(`!!(${code})`), what ?? code, timeout)
  /** Dois quadros desenhados: o que a tela fez com o último passo já aparece. */
  const frame = () => run('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  /** Espera o app não ter mais nada para gravar no arquivo aberto. Vem antes de conferir que um arquivo NÃO mudou, sem apostar no tempo do salvamento. */
  const saved = async () => {
    let since = Date.now()
    await until(async () => {
      if ((await text('.save-status')) !== 'Salvo') since = Date.now()
      return Date.now() - since >= QUIET
    }, 'gravar o que falta', 15_000)
  }
  /** Espera a tela parar: o valor fica igual por alguns quadros seguidos. É o fim de uma animação, sem apostar no tempo dela. */
  const still = (code, frames = 6) =>
    Promise.race([
      run(`new Promise((done) => { let last; let same = 0; const step = () => { const now = JSON.stringify(${code}); same = now === last ? same + 1 : 0; last = now; if (same >= ${frames}) done(true); else requestAnimationFrame(step) }; step() })`),
      sleep(8_000).then(() => Promise.reject(new Error(`Tempo esgotado: a tela não para (${code})`)))
    ])
  const click = (label) =>
    waitFor(
      `(() => { const b = [...document.querySelectorAll('button')].find((b) => !b.closest('dialog:not([open]), [data-leaving]') && b.textContent.trim() === ${JSON.stringify(label)}); b?.click(); return !!b })()`,
      `botão ${label}`
    )
  const key = (keyCode, modifiers = []) => {
    page.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    // Um Enter de verdade também envia o caractere, que confirma formulários.
    if (keyCode === 'Return') page.sendInputEvent({ type: 'char', keyCode, modifiers })
    page.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
  }
  const type = async (value, gap = 0) => {
    for (const char of value) {
      page.sendInputEvent({ type: 'keyDown', keyCode: char })
      page.sendInputEvent({ type: 'char', keyCode: char })
      page.sendInputEvent({ type: 'keyUp', keyCode: char })
      if (gap) await sleep(gap)
    }
  }
  const open = async (name) => {
    await click(name)
    await waitFor(`document.querySelector('header .title')?.textContent === ${JSON.stringify(name)}`, `abrir ${name}`)
  }
  const ready = () => waitFor(`/lidos em/.test(document.querySelector('.index-status')?.textContent)`, 'índice', 60_000)
  // Seleciona o conteúdo do campo e escreve por cima.
  const fill = async (value, enter = true) => {
    await waitFor(`/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)`, 'campo aberto')
    // Teclas e texto chegam à página por caminhos diferentes, então cada passo espera o anterior.
    await run(`document.activeElement.select()`)
    await page.insertText(value)
    await waitFor(`document.activeElement.value === ${JSON.stringify(value)}`, `campo com ${value}`)
    if (enter) key('Return')
  }
  const menuOf = async (name) => {
    await waitFor(
      `(() => { const row = [...document.querySelectorAll('.row')].find((b) => b.textContent === ${JSON.stringify(name)}); if (!row) return false; const r = row.getBoundingClientRect(); row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + 40, clientY: r.y + 10 })); return true })()`,
      `menu de ${name}`
    )
    await waitFor(`document.querySelector('.menu')`, 'menu')
  }
  /**
   * O que o app entrega a uma tela, tirado da árvore do React: os valores do primeiro componente que passa no teste.
   * Serve para conferir que o app não entrega funções novas a cada desenho, o que redesenharia tudo o que as usa. Devolve o código, para rodar na página.
   */
  const given = (test) => `(() => {
    const host = document.getElementById('root')
    const stack = [host[Object.keys(host).find((key) => key.startsWith('__reactContainer$'))].stateNode.current]
    while (stack.length) {
      const fiber = stack.pop()
      const props = fiber.memoizedProps
      if (props && typeof props === 'object' && (${test})(props)) return props
      if (fiber.sibling) stack.push(fiber.sibling)
      if (fiber.child) stack.push(fiber.child)
    }
    return null
  })()`
  /** Faz o app se desenhar de novo sem mudar nada na tela aberta: abre e fecha a paleta de comandos. */
  const redraw = async () => {
    key('p', ['control'])
    await waitFor(`document.querySelector('dialog[open]') && document.activeElement?.tagName === 'INPUT'`, 'paleta de comandos')
    key('Escape')
    await waitFor(`!document.querySelector('dialog')`, 'paleta fechada')
  }
  const press = (label) => waitFor(`(() => { const b = document.querySelector('button[aria-label=${JSON.stringify(label)}]'); b?.click(); return !!b })()`, label)
  /** Começa de novo com as capas ocultas nas páginas. */
  const hideCovers = async () => {
    await run(`localStorage.setItem('capas-ocultas', 'true')`)
    const loaded = new Promise((done) => page.once('did-finish-load', done))
    page.reload()
    await loaded
    await ready()
  }
  // A página se comporta como se tivesse o foco, sem a janela precisar dele.
  page.debugger.attach('1.3')
  await page.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (process.env.MYNOTES_OCULTA === '1') {
    win.on('show', () => errors.push('a janela do teste apareceu'))
    win.on('focus', () => errors.push('a janela do teste tomou o foco'))
  }
  return { app, win, page, errors, run, text, waitFor, frame, saved, still, click, key, type, open, ready, fill, menuOf, press, hideCovers, given, redraw }
}

module.exports = { start, sleep, until, hold }
