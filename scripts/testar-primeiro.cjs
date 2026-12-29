/** O app aberto pela primeira vez, sem nenhum cofre. */
const { existsSync, mkdirSync, renameSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { dialog, shell } = require('electron')
const { start, sleep, until } = require('./driver.cjs')

const place = join(process.env.MYNOTION_DADOS, '..', 'documentos')
let failed = 0
const check = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}${ok ? '' : ` ${detail}`}`)
}

async function main() {
  mkdirSync(place, { recursive: true })
  const t = await start()
  const photo = async (name) => {
    await sleep(200)
    if (process.env.MYNOTION_FOTOS) writeFileSync(join(process.env.MYNOTION_FOTOS, `primeiro-${name}.png`), (await t.page.capturePage()).toPNG())
  }
  await t.waitFor(`document.querySelector('.welcome')`, 'boas-vindas')
  await photo('boas-vindas')
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [place] })
  await t.click('Criar cofre')
  await t.click('Criar a pasta mynotion…')
  await t.waitFor(`document.activeElement?.ariaLabel === 'Nome do cofre'`, 'nome')
  await t.page.insertText('Pessoal')
  await sleep(150)
  t.key('Return')
  await t.waitFor(`document.querySelector('.ribbon-vault[aria-current]')`, 'cofre aberto')
  check('o primeiro cofre nasce na pasta mynotion e abre', (await t.run(`document.querySelector('.ribbon-vault').ariaLabel`)) === 'Cofre Pessoal' && existsSync(join(place, 'mynotion', 'Pessoal')))
  check('a janela de criar fecha', await until(() => t.run(`!document.querySelector('dialog')`), 'janela fechada'))
  await photo('aberto')
  shell.trashItem = async (path) => renameSync(path, join(place, 'lixo'))
  await t.run(`document.querySelector('.ribbon-vault').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 80 }))`)
  await t.click('Excluir…')
  await t.click('Excluir cofre')
  check('excluir o último cofre volta para o começo', !!(await until(() => t.run(`!!document.querySelector('.welcome') && !document.querySelector('.vault-item')`), 'boas-vindas de novo')) && !existsSync(join(place, 'mynotion', 'Pessoal')))
  // Quem já tem cofres: basta apontar a pasta deles.
  mkdirSync(join(place, 'ob', 'Casa'), { recursive: true })
  mkdirSync(join(place, 'ob', 'Trabalho'))
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [join(place, 'ob')] })
  await t.click('Escolher a pasta dos cofres')
  check('no começo, escolher a pasta mostra os cofres dela', !!(await until(() => t.run(`[...document.querySelectorAll('.vault-open > span')].map((e) => e.textContent).join() === 'Casa,Trabalho'`), 'cofres da pasta')))
  await photo('pasta')
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  t.app.exit(failed ? 1 : 0)
}
main().catch((error) => {
  console.error(error)
  console.log(`FALHA ${error.message}`)
  require('electron').app.exit(1)
})
