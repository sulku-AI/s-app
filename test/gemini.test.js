import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createCore } from '../core/core.js'

const soon = new Date(Date.now() + 3_600_000).toISOString(), E = ['low', 'medium', 'high']
const MODELS = { claude: ['default', 'opus', 'sonnet'], agy: ['gemini-4-carbon', 'gemini-4-neon'] }
function setup(o, used = { claude: 20, agy: 20 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's-')), home = path.join(dir, 'ev \'x'), agents = [], notices = []
  fs.mkdirSync(home)
  const fake = o => { const a = { o, sent: [], send: t => a.sent.push(t), stop: () => o.onEvent({ type: 'turnEnd' }), answer() {}, close() {}, setModel: async () => {}, setMode: async () => {}, finish: text => { o.onEvent({ type: 'item', item: { kind: 'assistant', text } }); o.onEvent({ type: 'turnEnd' }) } }; if (o.mcp) agents.push(a); else setTimeout(() => o.onEvent({ type: 'models', models: MODELS[o.bin === 'agy' ? 'agy' : 'claude'].map(id => ({ id, name: id, efforts: E })) })); return a }
  const readUsage = async a => [{ label: a.provider === 'agy' ? 'Gemini hafta' : 'Hafta', used: used[a.id], reset: soon }]
  const core = createCore({ dataDir: path.join(dir, 'data'), home, open: { claude: fake, acp: fake }, readUsage, waitMs: 400, noticeMs: 50, ...o })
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
  await call(home, 'start_thread', { ...a, title: 'Sayfa', brief: 'index yaz', account: 'claude', model: 'sonnet', effort: 'low' })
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
  await call(home, 'start_thread', { ...a, title: 'Uzun', brief: 'x', account: 'claude', model: 'opus' })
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

const mac = { skip: process.platform === 'win32' && 'bağlantı yalnızca Mac için' }
const get = async (core, id) => (await core.call('state')).threads.find(t => t.id === id)

test('modeli Gemini seçer: seçenekler ve limitler gösterilir, geçersiz model reddedilir', mac, async () => {
  const { dir, home, core, agents } = setup()
  const p = await core.call('createProject', { name: 'Site', path: dir }), a = { project_id: p.id }
  await core.call('setGemini', true)
  const l = (await call(home, 'list_threads', a)).text
  assert.match(l, /account=claude \| model=opus .*%80 kadarı/); assert.match(l, /account=agy \| model=gemini-4-neon/)
  const bad = await call(home, 'start_thread', { ...a, title: 'x', brief: 'y' })
  assert.equal(bad.err, true); assert.match(bad.text, /model=sonnet/); assert.equal(agents.length, 0)
  await call(home, 'start_thread', { ...a, title: 'x', brief: 'y', account: 'agy', model: 'gemini-4-neon', effort: 'high', why: 'Zor' })
  assert.equal(agents[0].o.model, 'gemini-4-neon'); assert.equal(agents[0].o.effort, 'high')
  assert.deepEqual(agents[0].sent, ['y']) // seçim notu ajana gitmez
  core.close()
})

test('Gemini kararsızsa iki kart çıkar, seçilince iş o modelle başlar', mac, async () => {
  const { dir, home, core, agents, notices } = setup()
  const p = await core.call('createProject', { name: 'Site', path: dir }), a = { project_id: p.id }
  await core.call('setGemini', true)
  await call(home, 'start_thread', { ...a, title: 'x', brief: 'y', account: 'claude', model: 'opus', effort: 'high', alternative: { account: 'agy', model: 'gemini-4-carbon', effort: 'medium', why: 'Limiti boş' } })
  const t = (await core.call('state')).threads.find(t => t.gemini)
  assert.equal(t.status, 'waiting'); assert.equal(t.routing.options.length, 2); assert.equal(agents.length, 0); assert.equal(notices.length, 1)
  await core.call('chooseRoute', t.id, 1)
  assert.equal(agents[0].o.model, 'gemini-4-carbon'); assert.equal(agents[0].o.effort, 'medium'); assert.deepEqual(agents[0].sent, ['y'])
  core.close()
})

test('S\'te yazılan mesaj Gemini\'nin seçimini bekler; istenirse beklemeden gider; durdurunca kaybolmaz', mac, async () => {
  const { dir, home, core, agents } = setup()
  const p = await core.call('createProject', { name: 'Site', path: dir }), a = { project_id: p.id }
  await core.call('setGemini', true)
  const t = await core.call('createThread', p.id), u = await core.call('createThread', p.id)
  for (const x of [t, u]) await core.call('setAgent', x.id, { route: 'ask' })
  await core.call('send', t.id, 'Raporu incele'); await core.call('send', u.id, 'Birinci')
  assert.equal(agents.length, 0)
  assert.match((await call(home, 'list_projects', {})).text, /"waiting_for_model":2/)
  assert.match((await call(home, 'wait_reports', a)).text, /Raporu incele[\s\S]*model=sonnet/)
  await call(home, 'choose_model', { ...a, thread_id: t.id, account: 'claude', model: 'sonnet', effort: 'low', why: 'Basit' })
  assert.equal(agents[0].o.model, 'sonnet'); assert.deepEqual(agents[0].sent, ['Raporu incele'])
  assert.equal((await get(core, t.id)).route, undefined)
  await core.call('stop', u.id)
  assert.equal((await get(core, u.id)).status, 'stopped')
  await core.call('send', u.id, 'İkinci')
  assert.equal((await get(core, u.id)).status, 'waiting')
  await core.call('chooseRoute', u.id)
  assert.match(agents[1].sent[0], /Birinci[\s\S]*İkinci$/)
  assert.equal((await call(home, 'choose_model', { ...a, thread_id: u.id, account: 'claude', model: 'opus' })).err, true)
  core.close()
})

test('limit azalınca Gemini\'ye bir kez hatırlatılır; kabul edilen öneri kural olur', mac, async () => {
  const { dir, home, core, agents } = setup({ waitMs: 3000 }, { claude: 70, agy: 20 })
  const p = await core.call('createProject', { name: 'Site', path: dir }), a = { project_id: p.id }
  await core.call('setGemini', true)
  const round = async () => { await call(home, 'start_thread', { ...a, title: 'Tablo', brief: 'y', account: 'claude', model: 'sonnet' }); agents.at(-1).finish('ok'); return (await call(home, 'wait_reports', a)).text }
  assert.match(await round(), /Claude limitinin %70[\s\S]*offer_split[\s\S]*Claude · sonnet: 1 adım; işler: Tablo/)
  assert.doesNotMatch(await round(), /offer_split/)
  const offer = { ...a, work: 'Veri analizi', from_account: 'claude', why: 'Boş' }
  assert.equal((await call(home, 'offer_split', { ...offer, account: 'claude', model: 'opus' })).err, true) // aynı havuz
  assert.equal((await call(home, 'offer_split', { ...offer, account: 'agy', model: 'gemini-4-carbon', effort: 'medium' })).err, false)
  await core.call('answerOffer', p.id, true)
  assert.match((await call(home, 'list_threads', a)).text, /iş paylaşımı:\s+- Veri analizi → Antigravity · gemini-4-carbon/)
  core.close()
})

test('ultracode: açıkken her modele yönerge gider, sohbete yazılmaz; Gemini araçla alır', mac, async () => {
  const { dir, home, core, agents } = setup()
  const p = await core.call('createProject', { name: 'Site', path: dir })
  await core.call('setGemini', true)
  await core.call('setAgent', p.coordId, { ultra: true }); await core.call('setAgent', p.coordId, { accountId: 'agy', model: 'gemini-4-neon' })
  await core.call('send', p.coordId, 'Depoyu denetle')
  assert.match(agents[0].sent[0], /^<calisma_bicimi>\nUltracode açık[\s\S]*Çürüt[\s\S]*Depoyu denetle$/)
  assert.equal((await core.call('items', p.coordId)).at(-1).text, 'Depoyu denetle')
  agents[0].finish('ok')
  await core.call('setAgent', p.coordId, { ultra: false })
  await core.call('send', p.coordId, 'Kısa soru')
  assert.equal(agents[0].sent[1], 'Kısa soru')
  assert.match((await call(home, 'ultracode', {})).text, /^Ultracode açık/)
  core.close()
})
