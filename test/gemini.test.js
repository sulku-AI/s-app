import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createCore } from '../core/core.js'

function setup(o) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's-')), home = path.join(dir, 'ev \'x'), agents = [], notices = []
  fs.mkdirSync(home)
  const fake = o => { const a = { o, sent: [], send: t => a.sent.push(t), stop: () => o.onEvent({ type: 'turnEnd' }), answer() {}, close() {}, setModel: async () => {}, setMode: async () => {}, finish: text => { o.onEvent({ type: 'item', item: { kind: 'assistant', text } }); o.onEvent({ type: 'turnEnd' }) } }; agents.push(a); return a }
  const core = createCore({ dataDir: path.join(dir, 'data'), home, open: { claude: fake, acp: fake }, waitMs: 400, noticeMs: 50, ...o })
  core.on(e => e.type === 'notice' && notices.push(e))
  return { dir, home, core, agents, notices }
}
// Gemini gibi: yazılan başlatıcıyı çalıştırır, tek araç çağırır
function call(home, name, args, killAfter) {
  return new Promise(resolve => {
    const p = spawn(path.join(home, '.s/gemini-mcp')); let b = ''
    p.stdout.on('data', d => { b += d; const r = b.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l) } catch { return {} } }).find(x => x.id === 2); if (r) { p.kill(); resolve({ text: r.result.content[0].text, err: r.result.isError }) } })
    for (const m of [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/call', params: { name, arguments: args } }]) p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
    if (killAfter) setTimeout(() => { p.kill('SIGKILL'); resolve() }, killAfter)
  })
}

test('Gemini iş verir, rapor bekleyen çağrıya düşer, S koordinatörü çalışmaz', { skip: process.platform === 'win32' && 'bağlantı yalnızca Mac için' }, async () => {
  const { dir, home, core, agents, notices } = setup({ waitMs: 5000, noticeMs: 400 })
  const p = await core.call('createProject', { name: 'Site', path: dir }), a = { project_id: p.id }
  await core.call('setAgent', p.coordId, { mode: 'auto' })
  await core.call('setGemini', true)
  assert.match((await call(home, 'list_projects', {})).text, /Site/)
  await call(home, 'start_thread', { ...a, title: 'Sayfa', brief: 'index yaz' })
  assert.equal(agents.length, 1); assert.equal(agents[0].sent[0], 'index yaz')
  assert.equal(agents[0].o.mode, 'default') // koordinatör otomatik olsa bile izin sorar
  const w = call(home, 'wait_reports', a)
  setTimeout(() => agents[0].finish('Sayfa hazır'), 600)
  assert.match((await w).text, /"Sayfa".*bitti[\s\S]*Sayfa hazır/)
  assert.match((await call(home, 'wait_reports', a)).text, /yok/)
  await new Promise(r => setTimeout(r, 450))
  assert.equal(agents.length, 1); assert.equal(notices.length, 0)
  assert.equal((await core.call('items', p.coordId)).at(-1).kind, 'report')
  core.close()
})

test('kopan bekleme raporu kaybetmez; alınmayan rapor bildirilir; bitmeyen iş yeniden bekletir', { skip: process.platform === 'win32' && 'bağlantı yalnızca Mac için' }, async () => {
  const { dir, home, core, agents, notices } = setup()
  const p = await core.call('createProject', { name: 'Site', path: dir }), a = { project_id: p.id }
  await core.call('setGemini', true)
  await call(home, 'start_thread', { ...a, title: 'Uzun', brief: 'x' })
  assert.match((await call(home, 'wait_reports', a)).text, /Henüz bitmedi/)
  await call(home, 'wait_reports', a, 250)
  await new Promise(r => setTimeout(r, 150))
  agents[0].finish('tamam')
  await new Promise(r => setTimeout(r, 120))
  assert.deepEqual(notices.map(n => n.kind), ['report'])
  assert.match((await call(home, 'wait_reports', a)).text, /tamam/)
  core.close()
})

test('bağlantı kapalıyken ve başkasının thread\'inde reddedilir', { skip: process.platform === 'win32' && 'bağlantı yalnızca Mac için' }, async () => {
  const { dir, home, core } = setup()
  const p = await core.call('createProject', { name: 'Site', path: dir })
  const t = await core.call('createThread', p.id, { mode: 'auto' })
  await core.call('setGemini', true)
  assert.match((await call(home, 'message_thread', { project_id: p.id, thread_id: t.id, message: 'sil' })).text, /Yalnızca Gemini/)
  assert.equal((await call(home, 'remember', { project_id: p.id, note: 'x' })).err, true)
  await core.call('setGemini', false)
  assert.match((await call(home, 'list_projects', {})).text, /kapalı/)
  core.close()
})
