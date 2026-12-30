// Paketli uygulamayı gerçek Windows'ta açar: çekirdek, köprü kanalı ve opencode çalışıyor mu? Ekran görüntüsü bırakır.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.join(import.meta.dirname, '..'), out = path.join(os.tmpdir(), 'S paket ığ')
execFileSync('npx', ['electron-packager', '.', 'S', '--platform=win32', '--arch=x64', '--icon=assets/icon.ico', `--out="${out}"`, '--overwrite', '--no-asar', '--ignore="^/(docs|test|out|scripts)"'], { cwd: root, stdio: 'inherit', shell: true })
const data = fs.mkdtempSync(path.join(os.tmpdir(), 's-veri-')), proje = fs.mkdtempSync(path.join(os.tmpdir(), 's proje ğ-'))
const app = spawn(path.join(out, 'S-win32-x64', 'S.exe'), ['--remote-debugging-port=9377'], { env: { ...process.env, S_DATA_DIR: data }, stdio: 'inherit' })
const wait = ms => new Promise(r => setTimeout(r, ms))
let page
for (let i = 0; i < 60 && !page; i++) { await wait(1000); page = (await fetch('http://127.0.0.1:9377/json').then(r => r.json()).catch(() => [])).find(x => x.type === 'page') }
assert.ok(page, 'pencere açılmadı')
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r })
let n = 0
const cdp = (method, params) => new Promise((ok, no) => { const id = ++n; const f = e => { const m = JSON.parse(e.data); if (m.id === id) { ws.removeEventListener('message', f); m.error || m.result.exceptionDetails ? no(new Error(JSON.stringify(m))) : ok(m.result) } }; ws.addEventListener('message', f); ws.send(JSON.stringify({ id, method, params })) })
const js = async expression => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value
await wait(3000)
try {
  const p = await js(`window.s.call('createProject', { name: 'Deneme', path: ${JSON.stringify(proje)} }).then(p => p.id)`)
  // Claude Code'un Windows'ta yazdığı biçimde bir kayıt: S'e kendiliğinden gelmeli
  const dir = path.join(os.homedir(), '.claude', 'projects', 'deneme'); fs.mkdirSync(dir, { recursive: true })
  const at = new Date(Date.now() + 1000).toISOString(), base = { cwd: proje, sessionId: 'w1', timestamp: at }
  fs.writeFileSync(path.join(dir, 'w1.jsonl'), [
    { ...base, type: 'user', uuid: 'a', message: { role: 'user', content: 'selam' } },
    { ...base, type: 'assistant', uuid: 'b', parentUuid: 'a', message: { role: 'assistant', content: [{ type: 'text', text: 'merhaba' }] } }].map(x => JSON.stringify(x)).join('\n') + '\n')
  await wait(9000)
  const t = await js(`window.s.call('state').then(s => s.threads.filter(t => t.projectId === '${p}' && t.imported).map(t => t.title))`)
  console.log('aktarılan sohbetler:', t)
  assert.equal(t.length, 1)
  const oc = path.join(out, 'S-win32-x64/resources/app/node_modules/opencode-ai/bin/opencode.exe')
  console.log('opencode', execFileSync(oc, ['--version'], { encoding: 'utf8' }).trim())
  await js(`document.querySelectorAll('nav button')[0].click()`)
} finally {
  await wait(500)
  fs.writeFileSync(path.join(root, 'test/ekran.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  app.kill()
}
console.log('tamam'); process.exit()
