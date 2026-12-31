import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, Notification, safeStorage, shell, Tray } from 'electron'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createCore } from '../core/core.js'

const root = path.join(import.meta.dirname, '..'), home = os.homedir(), WIN = process.platform === 'win32'
const page = pathToFileURL(path.join(root, 'ui/index.html')).href
if (process.env.S_DATA_DIR) app.setPath('userData', process.env.S_DATA_DIR)
const HIDDEN = !!process.env.S_HIDDEN // denemeler ekranı çalmasın
if (HIDDEN && process.platform === 'darwin') app.setActivationPolicy('prohibited')
if (WIN) app.setAppUserModelId('local.s.app') // bildirimler için gerekli
if (!app.requestSingleInstanceLock()) app.exit()

// Finder'dan açılan uygulama terminalin PATH'ini görmez; ajanların araçları için gerekli
function shellPath() {
  // Resmî Windows kurulumlarının klasörleri; agy kurucusu PATH'i kendisi değiştirmez
  if (WIN) return [process.env.PATH, `${home}\\.local\\bin`, `${process.env.LOCALAPPDATA}\\agy\\bin`].filter(Boolean).join(';')
  const extra = [`${home}/.local/bin`, '/opt/homebrew/bin', '/usr/local/bin']
  let p = ''
  try { p = execFileSync(process.env.SHELL || '/bin/zsh', ['-lic', 'printf "\\n@@%s@@" "$PATH"'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).match(/@@(.*)@@/)?.[1] || '' } catch { /* varsayılan yeter */ }
  return [...new Set([...p.split(':'), ...extra, ...(process.env.PATH || '').split(':')])].filter(Boolean).join(':')
}

let win, core, tray
function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 820, minHeight: 560, title: 'S', show: !HIDDEN,
    ...(WIN ? { icon: path.join(root, 'assets/icon.ico'), autoHideMenuBar: true } : { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#181b24' : '#e8ecf5',
    webPreferences: { preload: path.join(root, 'main/preload.cjs'), sandbox: true, contextIsolation: true },
  })
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e, url) => { if (url !== page) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url) } })
  win.on('closed', () => { win = null })
  win.loadURL(page)
}

app.whenReady().then(() => {
  core = createCore({
    dataDir: app.getPath('userData'), home, env: { ...process.env, PATH: shellPath() },
    nodeEnv: { ELECTRON_RUN_AS_NODE: '1' }, opencode: path.join(root, 'node_modules/opencode-ai/bin/opencode.exe'),
    // Anahtar zincirine yalnızca API anahtarı eklenince ya da okununca dokunulur
    encrypt: s => { if (!safeStorage.isEncryptionAvailable()) throw new Error('Anahtar zinciri kullanılamıyor'); return safeStorage.encryptString(s).toString('base64') },
    decrypt: s => safeStorage.decryptString(Buffer.from(s, 'base64')),
  })
  const only = f => (e, ...a) => { if (e.senderFrame?.url.split('#')[0] !== page) throw new Error('Yetkisiz'); return f(...a) }
  ipcMain.handle('call', only(async (method, ...args) => {
    try { return { ok: true, value: await core.call(method, ...args) } } catch (e) { return { ok: false, error: e.message } }
  }))
  ipcMain.handle('pick', only(async kind => {
    const r = await dialog.showOpenDialog(win, kind === 'folder' ? { properties: ['openDirectory', 'createDirectory'] } : { properties: ['openFile'], filters: [{ name: 'Dışa aktarma', extensions: ['zip', 'json'] }] })
    return r.canceled ? null : r.filePaths[0]
  }))
  ipcMain.handle('reveal', only(p => fs.existsSync(p) && shell.showItemInFolder(p)))
  ipcMain.handle('gemini', only(() => { shell.openPath('/Applications/Gemini.app') }))
  core.on(e => {
    if (e.type !== 'notice') return win?.webContents.send('event', e)
    const report = e.kind === 'report'
    const n = new Notification({ title: e.title, body: report ? 'İş bitti. Gemini\'ye "raporları al" yaz.' : 'Devam etmek için S\'te onayını bekliyor.' })
    n.on('click', () => { if (report) return shell.openPath('/Applications/Gemini.app'); if (!win) createWindow(); win.show() })
    n.show()
  })
  createWindow()
  if (WIN) { // Dock yok: pencere kapanınca uygulamaya buradan dönülür ya da çıkılır
    const show = () => { if (!win) createWindow(); win.show() }
    tray = new Tray(path.join(root, 'assets/icon.ico'))
    tray.setToolTip('S')
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'S\'i aç', click: show }, { label: 'Çıkış', click: () => app.quit() }]))
    tray.on('click', show)
  }
  core.resume()
  core.call('refreshUsage')
  const daily = async () => {
    const { settings: s } = await core.call('state')
    if (s.backupDir && Date.now() - Date.parse(s.lastBackup || 0) > 86_400_000) await core.call('backupNow').catch(e => console.error('Yedek alınamadı:', e.message))
  }
  daily(); setInterval(daily, 3_600_000)
  app.on('activate', () => { if (!win) createWindow() })
})
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } else createWindow() })
app.on('window-all-closed', () => {}) // thread'ler pencere kapalıyken de sürer
app.on('before-quit', () => core?.close())
