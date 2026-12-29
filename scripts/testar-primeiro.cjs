/** O app aberto pela primeira vez, sem nenhum cofre. */
const { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { dialog, shell } = require('electron')
const { start, sleep, until } = require('./driver.cjs')

const place = join(process.env.MYNOTES_DADOS, '..', 'documentos')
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
    if (process.env.MYNOTES_FOTOS) writeFileSync(join(process.env.MYNOTES_FOTOS, `primeiro-${name}.png`), (await t.page.capturePage()).toPNG())
  }
  await t.waitFor(`document.querySelector('.welcome')`, 'boas-vindas')
  await photo('boas-vindas')
  check('sem a pasta dos cofres, não há outro botão', (await t.run(`[...document.querySelectorAll('.welcome button')].map((b) => b.textContent).join()`)) === 'Usar uma pasta que já tenho…,Criar a pasta My Notes…')
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [place] })
  await t.click('Criar a pasta My Notes…')
  await t.click('Criar cofre')
  await t.waitFor(`document.activeElement?.ariaLabel === 'Nome do cofre'`, 'nome')
  await t.page.insertText('Pessoal')
  await sleep(150)
  t.key('Return')
  await t.waitFor(`document.querySelector('.ribbon-vault[aria-current]')`, 'cofre aberto')
  check('o primeiro cofre nasce na pasta My Notes e abre', (await t.run(`document.querySelector('.ribbon-vault').ariaLabel`)) === 'Cofre Pessoal' && existsSync(join(place, 'My Notes', 'Pessoal')))
  check('a janela de criar fecha', await until(() => t.run(`!document.querySelector('dialog')`), 'janela fechada'))
  await photo('aberto')
  shell.trashItem = async (path) => renameSync(path, join(place, 'lixo'))
  await t.run(`document.querySelector('.ribbon-vault').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 80 }))`)
  await t.click('Excluir…')
  await t.click('Excluir cofre')
  check('excluir o último cofre volta para o começo', !!(await until(() => t.run(`!!document.querySelector('.welcome') && !document.querySelector('.vault-item')`), 'boas-vindas de novo')) && !existsSync(join(place, 'My Notes', 'Pessoal')))
  // Quem já usava o app sem uma pasta dos cofres.
  const old = join(place, 'antigo', 'Diário')
  mkdirSync(old, { recursive: true })
  mkdirSync(join(place, 'ob', 'Trabalho'), { recursive: true })
  writeFileSync(join(old, 'Nota.md'), 'minha nota')
  rmSync(join(process.env.MYNOTES_DADOS, 'pasta-dos-cofres.json'))
  writeFileSync(join(process.env.MYNOTES_DADOS, 'cofres.json'), JSON.stringify([old]))
  t.page.reload()
  await t.waitFor(`document.querySelector('.welcome')?.textContent.includes('Qual é a pasta')`, 'pergunta da pasta')
  check('um cofre de fora não abre sozinho', !(await t.run(`!!document.querySelector('.ribbon')`)))
  await photo('escolher')
  let offered = ''
  dialog.showOpenDialog = async (_, options) => ((offered = options.defaultPath), { canceled: false, filePaths: [join(place, 'ob')] })
  await t.click('Usar uma pasta que já tenho…')
  await t.waitFor(`document.querySelector('dialog[open][aria-label="Trazer o cofre"]')`, 'pergunta')
  check('a janela do Windows começa onde os cofres já estão', offered === join(place, 'antigo'), offered)
  await photo('trazer')
  await t.click('Copiar')
  check('o cofre vem para a pasta e abre', !!(await until(() => t.run(`document.querySelector('.ribbon-vault[aria-current]')?.ariaLabel === 'Cofre Diário'`), 'cofre trazido')) && existsSync(join(place, 'ob', 'Diário', 'Nota.md')) && existsSync(join(old, 'Nota.md')))
  t.page.reload()
  await t.waitFor(`document.querySelector('.ribbon-vault[aria-current]')?.ariaLabel === 'Cofre Diário'`, 'abrir de novo')
  await sleep(300)
  check('e na próxima vez abre direto, sem perguntar', !(await t.run(`!!document.querySelector('dialog')`)))
  check('sem erros no console', t.errors.length === 0, t.errors.join(' | '))
  console.log(failed ? `${failed} falha(s)` : 'Tudo certo')
  t.app.exit(failed ? 1 : 0)
}
main().catch((error) => {
  console.error(error)
  console.log(`FALHA ${error.message}`)
  require('electron').app.exit(1)
})
