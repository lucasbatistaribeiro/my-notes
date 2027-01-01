/** Como o app foi aberto. Carregado antes de tudo, porque muda de onde vêm os dados do app. */
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { adoptOldData } from './old-name'

// Antes de qualquer leitura dos dados do app.
if (app.isPackaged) adoptOldData()
else if (process.env.MYNOTES_DADOS) app.setPath('userData', process.env.MYNOTES_DADOS)

// Usados nos testes. O app instalado ignora.
export const testVault = app.isPackaged ? undefined : process.env.MYNOTES_COFRE
// Nos testes a janela não aparece, para não atrapalhar quem está usando o computador.
// No app instalado, quem diz é um arquivo na pasta de dados do teste, que continua valendo quando a atualização reabre o app.
// Ele só vale por meia hora: se sobrar de um teste, o app volta a aparecer.
const HIDDEN_FOR = 30 * 60_000
const hiddenByFile = () => {
  const made = statSync(join(app.getPath('userData'), 'janela-oculta'), { throwIfNoEntry: false })?.mtimeMs
  return made !== undefined && Date.now() - made < HIDDEN_FOR
}
export const hidden = app.isPackaged ? hiddenByFile() : process.env.MYNOTES_OCULTA === '1'
// Sincronização experimental, só nos testes: {"url", "user", "password"}.
export const testSync = app.isPackaged ? undefined : process.env.MYNOTES_SYNC
