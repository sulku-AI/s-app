import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { createCore } from '../core/core.js'

const wait = async (f, ms = 4000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('zaman aşımı: ' + f); await new Promise(r => setTimeout(r, 10)) } }

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 's-'))) {
  const home = path.join(dir, 'home'); fs.mkdirSync(home, { recursive: true })
  const agents = []
  const fake = o => {
    const a = { o, sent: [], answers: [], closed: false, emit: o.onEvent }
    Object.assign(a, { send: t => a.sent.push(t), stop: () => a.emit({ type: 'turnEnd' }), answer: (...x) => a.answers.push(x), close: () => { a.closed = true }, setModel: async m => { a.model = m }, setMode: async m => { a.mode = m } })
    a.finish = text => { a.emit({ type: 'item', item: { kind: 'assistant', text } }); a.emit({ type: 'turnEnd' }) }
    agents.push(a); return a
  }
  const core = createCore({ dataDir: path.join(dir, 'data'), home, node: process.execPath, open: { claude: fake, acp: fake }, encrypt: s => Buffer.from(s).toString('base64'), decrypt: s => Buffer.from(s, 'base64').toString() })
  return { dir, home, core, agents, state: () => core.call('state') }
}

// Gerçek MCP köprüsünü çalıştırıp tek araç çağırır
function mcp({ command, args }, name, a) {
  return new Promise((resolve, reject) => {
    const p = spawn(command, args), out = []
    let b = ''
    p.stdout.on('data', d => { b += d; const l = b.split('\n'); b = l.pop(); out.push(...l.map(JSON.parse)); const r = out.find(x => x.id === 2); if (r) { p.kill(); resolve(r.result) } })
    p.on('error', reject)
    for (const m of [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/call', params: { name, arguments: a } }]) p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
  })
}

test('koordinatör thread başlatır, rapor geri gelir, hafıza yeni thread\'e girer', async () => {
  const { dir, core, agents } = setup()
  const p = await core.call('createProject', { name: 'Deneme', path: dir, instructions: 'Türkçe yaz' })
  await core.call('send', p.coordId, 'Siteyi yap')
  const c = agents[0]
  assert.match(c.o.system, /koordinatörüsün/)
  await mcp(c.o.mcp, 'remember', { note: 'Tab kullanma' })
  const r = await mcp(c.o.mcp, 'start_thread', { title: 'Ana sayfa', brief: 'index.html yaz' })
  assert.equal(r.isError, false)
  const w = agents[1]
  assert.equal(w.sent[0], 'index.html yaz')
  assert.match(w.o.system, /Tab kullanma/); assert.match(w.o.system, /Türkçe yaz/)
  // Koordinatör hâlâ çalışırken biten thread'in raporu sıraya girer, kaybolmaz
  w.finish('Sayfa hazır')
  assert.equal(c.sent.length, 1)
  c.finish('Başlattım')
  await wait(() => c.sent.length === 2)
  assert.match(c.sent[1], /\[Thread raporu\] "Ana sayfa".*bitti[\s\S]*Sayfa hazır/)
  core.close()
})

test('thread koordinatör araçlarını kullanamaz, başka projeye erişilemez', async () => {
  const { dir, core, agents } = setup()
  const p = await core.call('createProject', { name: 'A', path: dir }), q = await core.call('createProject', { name: 'B', path: dir })
  const t = await core.call('createThread', p.id), u = await core.call('createThread', q.id)
  await core.call('send', t.id, 'x'); await core.call('send', p.coordId, 'x')
  assert.equal((await mcp(agents[0].o.mcp, 'start_thread', { title: 'a', brief: 'b' })).isError, true)
  assert.equal((await mcp(agents[1].o.mcp, 'read_thread', { thread_id: u.id })).isError, true)
  core.close()
})

test('hesap değişince geçmiş yeni ajana bir kez aktarılır', async () => {
  const { dir, core, agents } = setup()
  const p = await core.call('createProject', { name: 'A', path: dir })
  await core.call('send', p.coordId, 'Rengi mavi yap')
  await assert.rejects(core.call('setAgent', p.coordId, { accountId: 'agy' }), /durdur/)
  agents[0].emit({ type: 'session', sessionId: 'S1' })
  agents[0].finish('Mavi yaptım')
  await core.call('setAgent', p.coordId, { accountId: 'agy' })
  assert.equal(agents[0].closed, true)
  await core.call('send', p.coordId, 'Devam')
  assert.match(agents[1].sent[0], /onceki_konusma[\s\S]*Rengi mavi yap[\s\S]*Mavi yaptım[\s\S]*Devam$/)
  agents[1].finish('Tamam')
  await core.call('send', p.coordId, 'Bir daha')
  assert.equal(agents[1].sent[1], 'Bir daha')
  // Geri dönünce kendi oturumu sürer, yalnızca kaçırdıkları gelir
  agents[1].finish('Oldu')
  await core.call('setAgent', p.coordId, { accountId: 'claude' }); await core.call('send', p.coordId, 'Döndüm')
  assert.equal(agents[2].o.sessionId, 'S1')
  assert.match(agents[2].sent[0], /Devam[\s\S]*Oldu/); assert.doesNotMatch(agents[2].sent[0], /Rengi mavi/)
  core.close()
})

test('izin beklenir ve yanıtlanır; ajan ölürse thread kilitlenmez', async () => {
  const { dir, core, agents, state } = setup()
  const p = await core.call('createProject', { name: 'A', path: dir })
  const t = async () => (await state()).threads[0]
  await core.call('send', p.coordId, 'x')
  agents[0].emit({ type: 'permission', id: 'r1', tool: 'Bash', options: [{ id: 'allow' }] })
  assert.equal((await t()).status, 'waiting')
  await core.call('answer', p.coordId, 'r1', 'allow')
  assert.equal(agents[0].answers[0][0], 'r1'); assert.equal((await t()).status, 'running')
  agents[0].emit({ type: 'exit', error: 'çöktü' })
  assert.equal((await t()).status, 'error')
  await core.call('send', p.coordId, 'y')
  assert.equal(agents.length, 2); assert.equal((await t()).status, 'running')
  core.close()
})

test('tur sürerken kapanan uygulama açılışta kilitli kalmaz; yarım satır atlanır', async () => {
  const a = setup()
  const p = await a.core.call('createProject', { name: 'A', path: a.dir })
  await a.core.call('send', p.coordId, 'merhaba')
  a.core.close()
  fs.appendFileSync(path.join(a.dir, 'data', 'threads', p.coordId + '.jsonl'), '\n{"id":"yar')
  const b = setup(a.dir)
  assert.equal((await b.state()).threads[0].status, 'stopped')
  await b.core.call('send', p.coordId, 'devam')
  assert.deepEqual((await b.core.call('items', p.coordId)).filter(i => i.kind === 'user').map(i => i.text), ['merhaba', 'devam'])
  b.core.close()
})

test('API anahtarı düz yazılmaz ve arayüze gitmez', async () => {
  const { dir, core, state } = setup()
  await core.call('addAccount', { provider: 'api', api: 'groq', key: 'gsk_cokgizli' })
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'data', 'secrets.json'), 'utf8'), /cokgizli/)
  assert.doesNotMatch(JSON.stringify(await state()), /cokgizli|Z3NrX/)
  core.close()
})

test('seçilen Claude sohbeti eksiksiz taşınır ve özgün oturumdan çatallanır', async () => {
  const { dir, home, core, agents } = setup()
  const f = path.join(home, '.claude/projects/x/11111111-1111-1111-1111-111111111111.jsonl')
  fs.mkdirSync(path.dirname(f), { recursive: true })
  const long = 'u'.repeat(15000)
  fs.writeFileSync(f, [{ type: 'user', cwd: dir, timestamp: '2026-01-01T00:00:00Z', uuid: 'a', message: { role: 'user', content: long } }, { type: 'assistant', cwd: dir, timestamp: '2026-01-01T00:01:00Z', uuid: 'b', message: { role: 'assistant', content: [{ type: 'text', text: 'yanıt' }] } }].map(x => JSON.stringify(x)).join('\n'))
  const before = fs.readFileSync(f, 'utf8')
  const p = await core.call('createProject', { name: 'A', path: dir })
  const [c] = await core.call('importList')
  assert.equal(await core.call('importTake', [c.id], p.id), 1); assert.equal(await core.call('importTake', [c.id], p.id), 0)
  const t = (await core.call('state')).threads.find(x => x.imported)
  assert.equal((await core.call('items', t.id))[0].text, long)
  await core.call('send', t.id, 'devam')
  assert.deepEqual([agents[0].o.sessionId, agents[0].o.fork, agents[0].sent[0]], ['11111111-1111-1111-1111-111111111111', true, 'devam'])
  assert.equal(fs.readFileSync(f, 'utf8'), before)
  core.close()
})

test('önerilen thread kullanıcı başlatınca ve yalnızca bir kez başlar', async () => {
  const { dir, core, agents } = setup()
  const p = await core.call('createProject', { name: 'A', path: dir })
  await core.call('send', p.coordId, 'x')
  await mcp(agents[0].o.mcp, 'suggest_threads', { threads: [{ title: 'Test yaz', brief: 'testleri yaz' }] })
  assert.equal(agents.length, 1)
  const it = (await core.call('items', p.coordId)).find(i => i.kind === 'suggest')
  await core.call('startSuggested', p.coordId, it.id, 0); await core.call('startSuggested', p.coordId, it.id, 0)
  assert.equal(agents.length, 2); assert.equal(agents[1].sent[0], 'testleri yaz')
  core.close()
})

test('proje klasöründe başka uygulamada yazılanlar kendiliğinden gelir', async () => {
  const { dir, home, core, agents, state } = setup()
  const work = path.join(dir, 'is'), sub = path.join(work, 'alt'); fs.mkdirSync(sub, { recursive: true })
  let clock = Date.now() - 60_000
  const put = (f, rows) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, rows.map(r => JSON.stringify(r)).join('\n') + '\n'); clock += 5000; fs.utimesSync(f, clock / 1000, clock / 1000) }
  const claude = (id, cwd, ...m) => put(path.join(home, '.claude/projects/x', `${id}.jsonl`), m.map((t, i) => ({ type: i % 2 ? 'assistant' : 'user', message: { content: t }, cwd, timestamp: new Date(clock + i).toISOString() })))
  const agy = (id, ...m) => put(path.join(home, '.gemini/antigravity/brain', id, '.system_generated/logs/transcript_full.jsonl'), m.map((t, i) => i % 2 ? { source: 'MODEL', type: 'PLANNER_RESPONSE', content: t } : { type: 'USER_INPUT', content: `<USER_REQUEST>${t}</USER_REQUEST>` }))
  claude('eski', work, 'projeden önce', 'tamam')
  const p = await core.call('createProject', { name: 'P', path: work })
  p.createdAt = new Date(clock + 1000).toISOString()
  claude('c1', sub, 'dışarıdan')
  claude('baska', path.join(dir, 'is2'), 'ilgisiz')
  agy('a1', 'selam', 'merhaba')
  const db = new DatabaseSync(path.join(home, '.gemini/antigravity/conversation_summaries.db'))
  db.exec('create table conversation_summaries(conversation_id,title,workspace_uris,parent_conversation_id)')
  db.prepare('insert into conversation_summaries values(?,?,?,?)').run('a1', 'Agy işi', JSON.stringify([pathToFileURL(work).href]), ''); db.close()

  await core.sync(); await core.sync()
  const got = () => state().then(s => s.threads.filter(t => t.imported))
  assert.deepEqual((await got()).map(t => t.imported).sort(), ['antigravity:a1', 'claude-code:c1'])
  const a = (await got()).find(t => t.source === 'antigravity'), c = (await got()).find(t => t.source === 'claude-code')
  assert.equal(a.title, 'Agy işi'); assert.equal(a.unread, true)

  // Yeni mesaj aynı thread'e eklenir, eskiler ikilenmez
  agy('a1', 'selam', 'merhaba', 'devam et', 'bitti')
  await core.sync()
  assert.deepEqual((await core.call('items', a.id)).map(i => i.text), ['selam', 'merhaba', 'devam et', 'bitti'])

  // S'te sürdürülmüş sohbete dışarıdan gelen mesaj, ajana geçmiş olarak aktarılır; tur sürerken beklenir
  await core.call('send', a.id, 'S\'ten soru')
  agy('a1', 'selam', 'merhaba', 'devam et', 'bitti', 'dışarıda yeni')
  await core.sync()
  assert.equal((await core.call('items', a.id)).length, 5)
  agents[0].finish('S yanıtı'); await core.sync()
  await core.call('send', a.id, 'gördün mü')
  assert.match(agents[0].sent[1], /dışarıda yeni/); assert.doesNotMatch(agents[0].sent[1], /merhaba/)

  // S'in kendi Claude oturumu dışarıdan gelmiş sayılmaz, arşivlenen geri gelmez
  const own = await core.call('createThread', p.id, { accountId: 'claude' })
  await core.call('send', own.id, 'x')
  claude('kendi', work, 'x', 'y'); await core.sync()
  agents.at(-1).emit({ type: 'session', sessionId: 'kendi' }); await core.sync()
  await core.call('updateThread', c.id, { archived: true })
  claude('c1', sub, 'dışarıdan', 'yanıt'); await core.sync()
  assert.equal((await got()).length, 2)
  assert.equal((await core.call('items', c.id)).length, 1)
  core.close()
})

test('effort yalnızca destekleyen modelde geçer, değişince oturum aynı kimlikle yeni düzeyde sürer', async () => {
  const { dir, core, agents, state } = setup()
  const p = await core.call('createProject', { name: 'A', path: dir }), id = p.coordId, th = async () => (await state()).threads.find(t => t.id === id)
  await core.call('send', id, 'bir')
  agents[0].emit({ type: 'models', models: [{ id: 'default', name: 'V', efforts: ['low', 'high'] }, { id: 'opus', name: 'O', efforts: ['low', 'high', 'max'] }, { id: 'eski', name: 'E', efforts: [] }] })
  agents[0].emit({ type: 'session', sessionId: 'S1' })
  await core.call('setAgent', id, { effort: 'low' }) // tur sürerken: kesmez
  assert.equal(agents[0].closed, false)
  agents[0].finish('ok'); await core.call('send', id, 'iki')
  assert.equal(agents[0].closed, true); assert.equal(agents[1].o.effort, 'low'); assert.equal(agents[1].o.sessionId, 'S1'); assert.equal(agents[1].sent[0], 'iki')
  agents[1].finish('ok'); await core.call('send', id, 'üç'); assert.equal(agents.length, 2)
  agents[1].finish('ok'); await core.call('setAgent', id, { effort: 'max' }); assert.equal((await th()).effort, null)
  await core.call('setAgent', id, { model: 'opus' }); await core.call('setAgent', id, { effort: 'max' }); assert.equal((await th()).effort, 'max')
  assert.equal((await core.call('createThread', p.id)).effort, 'max') // koordinatörden geçer
  assert.equal((await core.call('createThread', p.id, { model: 'eski' })).effort, null)
  await core.call('setAgent', id, { model: 'eski' }); assert.equal((await th()).effort, null)
  core.close()
})
