/** As animações, quadro a quadro: janelas, menu, avisos, arquivos e o painel direito. */
const { testCanvas, check, soon, sleep, q } = require('./canvas-driver.cjs')

testCanvas(async ({ t, run, key, click, waitFor }) => {
  /** Faz algo na página e anota um elemento a cada quadro. null: não está na tela. */
  const frames = (action, selector, more = '') =>
    run(`(async () => {
      const seen = [];
      ${action}
      for (const end = performance.now() + 420; performance.now() < end; ) {
        await new Promise(requestAnimationFrame)
        const e = [...document.querySelectorAll(${q(selector)})].at(-1)
        const css = e && getComputedStyle(e)
        const r = e?.getBoundingClientRect()
        seen.push(e && css.display !== 'none' ? { o: +css.opacity, w: r.width, x: r.x, clicks: css.pointerEvents ${more} } : null)
      }
      return seen
    })()`)
  const steady = (list, key, up) => list.every((f, i) => !i || (up ? f[key] >= list[i - 1][key] - 0.001 : f[key] <= list[i - 1][key] + 0.001))
  const between = (list) => list.filter((f) => f.o > 0 && f.o < 1).length > 2
  /** Entra: da transparência ao normal, sem voltar atrás. */
  const enters = (name, list) => {
    const seen = list.filter(Boolean)
    check(name, seen.length && between(seen) && steady(seen, 'o', true) && seen.at(-1).o === 1, q(list.map((f) => f?.o)))
  }
  /** Sai: do normal à transparência, sem prender cliques nem voltar depois. */
  const leaves = (name, list) => {
    const end = list.indexOf(null)
    const seen = list.slice(0, end)
    check(name, end > 0 && between(seen) && steady(seen, 'o', false) && seen.every((f) => f.clicks === 'none') && list.slice(end).every((f) => f === null), q(list.map((f) => f && [f.o, f.clicks])))
  }
  const button = (text) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${q(text)} && !b.closest('dialog:not([open])')).click();`
  const label = (name) => `document.querySelector('button[aria-label="${name}"]').click();`
  const row = (name) => `[...document.querySelectorAll('.row')].find((r) => r.querySelector('.ellipsis, span')?.textContent.startsWith(${q(name)}) || r.textContent.startsWith(${q(name)})).click();`

  // Janelas
  enters('uma janela aparece aos poucos', await frames(label('Novo cofre'), 'dialog'))
  leaves('e some aos poucos', await frames(button('Fechar'), 'dialog'))
  check('e sai mesmo da página', await run(`!document.querySelector('dialog')`))
  await frames(label('Novo cofre'), 'dialog')
  await run(`(() => { ${button('Fechar')} setTimeout(() => ${label('Novo cofre').slice(0, -1)}, 40) })()`)
  check('aberta de novo durante a saída, ela fica', (await sleep(400), await run(`document.querySelectorAll('dialog').length === 1 && document.querySelector('dialog').open`)))
  key('Escape')
  check('Esc também fecha', await soon(() => run(`!document.querySelector('dialog')`)))
  key('p', ['control'])
  await waitFor(`document.querySelector('.picker[open]')`, 'paleta')
  await sleep(300)
  leaves('a paleta some aos poucos', await frames(`document.querySelector('.picker').close();`, '.picker'))

  // Arquivos. O segundo reaproveita o editor do primeiro.
  for (const [name, what] of [['Uma', 'uma página'], ['Outra', 'outra página'], ['Quadro', 'um canvas'], ['Linha', 'uma timeline'], ['Lista', 'uma base']]) {
    const list = await frames(row(name), 'section.content')
    // Antes de o arquivo ser lido, a área ainda mostra o anterior.
    const start = list.findIndex((f) => f.o < 1)
    enters(`abrir ${what} é suave`, start < 0 ? list : list.slice(start))
  }
  await frames(row('Uma'), 'section.content')
  const typed = await frames(`document.querySelector('.cm-content').focus(); document.execCommand('insertText', false, 'x');`, 'section.content')
  check('escrever não anima nada', typed.every((f) => f.o === 1), q(typed.map((f) => f.o)))
  await sleep(900)

  // Menu e aviso
  enters('um menu aparece aos poucos', await frames(`document.querySelector('.tree').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 300 }));`, '.menu'))
  key('Escape')
  await waitFor(`!document.querySelector('.menu')`, 'menu fechado')
  await t.menuOf('Outra')
  enters('o aviso de excluir aparece aos poucos', await frames(button('Excluir'), '.toast'))
  leaves('e some aos poucos', await frames(`[...document.querySelectorAll('.toast button')].find((b) => b.textContent === 'Fechar').click();`, '.toast'))

  // Painel direito, com os botões da janela livres o tempo todo
  const more = `, free: innerWidth - navigator.windowControlsOverlay.getTitlebarAreaRect().right, button: innerWidth - document.querySelector('[aria-label="Painel direito"]').getBoundingClientRect().right, main: document.querySelector('.shell > main').getBoundingClientRect().right, page: innerWidth`
  const opening = (await frames(label('Painel direito'), '.reveal.right', more)).filter(Boolean)
  const smooth = (list) => new Set(list.map((f) => Math.round(f.w))).size > 5
  check('o painel direito desliza ao abrir', smooth(opening) && steady(opening, 'w', true), q(opening.map((f) => f.w)))
  check('os botões da janela não cobrem nada no caminho', opening.every((f) => f.button >= f.free - 1), q(opening.map((f) => [f.button, f.free])))
  const closing = await frames(label('Painel direito'), '.reveal.right', more)
  const seen = closing.filter(Boolean)
  check('e ao fechar', smooth(seen) && steady(seen, 'w', false) && closing.at(-1) === null, q(closing.map((f) => f?.w)))
  check('também sem cobrir', seen.every((f) => f.button >= f.free - 1), q(seen.map((f) => [f.button, f.free])))
  const right = () => run(`Math.round(innerWidth - document.querySelector('.shell > main').getBoundingClientRect().right)`)
  check('fechado, a página vai até a borda', (await right()) === 8, await right())
  await click('Uma')
})
