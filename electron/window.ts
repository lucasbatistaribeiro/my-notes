/** A janela do app. */
import { join } from 'node:path'
import { app, BrowserWindow, Menu, shell } from 'electron'
import type { UpdateState, VaultEvent } from '../src/platform/types'
import { opensOutside } from '../src/vault/names'
import { rememberWindow, windowButtons, windowColor, windowPlace } from './preferences'
import { textMenu } from './spelling'
import { hidden } from './startup'

let win: BrowserWindow | null = null

/** A janela aberta, ou null se ela já fechou. */
export const openWindow = () => (win && !win.isDestroyed() ? win : null)

/** Avisa a tela de algo que mudou no cofre. */
export const emit = (event: VaultEvent) => openWindow()?.webContents.send('vault:event', event)
export const emitUpdate = (state: UpdateState) => openWindow()?.webContents.send('update:event', state)

/** As cores da moldura, que o Windows desenha. */
export function paintWindow() {
  const win = openWindow()
  win?.setBackgroundColor(windowColor())
  win?.setTitleBarOverlay(windowButtons())
}

/** Traz a janela para a frente, quando o app é aberto de novo. */
export function focusWindow() {
  const win = openWindow()
  if (!win || hidden) return
  if (win.isMinimized()) win.restore()
  win.focus()
}

export function createWindow() {
  const place = windowPlace()
  win = new BrowserWindow({
    ...place.bounds,
    show: !hidden,
    minWidth: 500,
    minHeight: 400,
    backgroundColor: windowColor(),
    autoHideMenuBar: true,
    // O nome só aparece na barra de tarefas.
    title: 'My Notes',
    titleBarStyle: 'hidden',
    titleBarOverlay: windowButtons(),
    webPreferences: {
      preload: join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // A sincronização ainda não foi testada pela internet: só aparece rodando pelo código.
      additionalArguments: app.isPackaged ? [] : ['--sincronizacao'],
      // Sem isto, uma janela oculta desenha um quadro por segundo depois do primeiro arrasto.
      offscreen: hidden
    }
  })
  if (place.maximized && !hidden) win.maximize()
  win.on('close', () => rememberWindow(win!))
  textMenu(win)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (opensOutside(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_, __, allow) => allow(false))
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** O menu padrão do Electron fecha a janela com Ctrl+W e recarrega com Ctrl+R. Os atalhos do app, zoom incluído, ficam na tela. */
export function createMenu() {
  Menu.setApplicationMenu(app.isPackaged ? null : Menu.buildFromTemplate([{ label: 'Exibir', submenu: [{ role: 'toggleDevTools' }] }]))
}
