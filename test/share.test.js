import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Hyperswarm from 'hyperswarm'
import createTestnet from 'hyperdht/testnet.js'
import { createCore } from '../core/core.js'
import { decodeInvite, encodeInvite } from '../core/share.js'

const net = await createTestnet(3) // gerçek bağlantı katmanı, yalnızca bu bilgisayarda
test.after(() => net.destroy())
const wait = async (f, ms = 8000) => { const t = Date.now(); while (!await f()) { if (Date.now() - t > ms) throw new Error('zaman aşımı: ' + f); await new Promise(r => setTimeout(r, 15)) } }

function person(name, dir = fs.mkdtempSync(path.join(os.tmpdir(), 's-ortak-'))) {
  const home = path.join(dir, 'home'), agents = []; fs.mkdirSync(home, { recursive: true })
  const fake = o => {
    const a = { o, sent: [], emit: o.onEvent, send: t => a.sent.push(t), stop: () => a.emit({ type: 'turnEnd' }), answer() {}, close() {}, setModel: async () => {}, setMode: async () => {} }
    a.finish = text => { a.emit({ type: 'item', item: { kind: 'assistant', text } }); a.emit({ type: 'turnEnd' }) }
    agents.push(a); return a
  }
  const core = createCore({ dataDir: path.join(dir, 'data'), home, open: { claude: fake, acp: fake }, openSwarm: async () => new Hyperswarm({ bootstrap: net.bootstrap }) })
  const events = []; core.on(e => events.push(e))
  const s = { dir, core, agents, events, call: core.call, state: () => core.call('state'), items: id => core.call('items', id),
    thread: async id => (await core.call('state')).threads.find(t => t.id === id), texts: async id => (await core.call('items', id)).map(i => `${i.who || 'ben'}: ${i.text}`) }
  return core.call('setMyName', name).then(() => s)
}
async function pair() {
  const a = await person('Ayşe'), b = await person('Can')
  const p = await a.call('createProject', { name: 'Oyun', path: a.dir, instructions: 'Türkçe yaz' })
  await a.call('send', p.coordId, 'Merhaba'); a.agents[0].finish('Selam')
  const code = await a.call('shareProject', p.id), q = await b.call('joinProject', { code, path: b.dir })
  await wait(async () => (await b.texts(p.coordId)).length === 2)
  return { a, b, p, q, code }
}
const done = (...l) => l.forEach(x => x.core.close())

test('katılan geçmişi ve ayarları alır, mesajlar iki yönde canlı gider, herkes kendi ajanını çalıştırır', async () => {
  const { a, b, p, q } = await pair(), id = p.coordId
  assert.deepEqual(await b.texts(id), ['Ayşe: Merhaba', 'Ayşe: Selam'])
  const s = await b.state(); assert.equal(s.projects[0].name, 'Oyun'); assert.equal(s.projects[0].instructions, 'Türkçe yaz'); assert.equal(s.projects[0].path, b.dir)
  assert.deepEqual([s.people[q.id], (await a.state()).people[p.id]], [['Ayşe'], ['Can']])
  await b.call('send', id, 'Ben de geldim')
  await wait(async () => (await a.thread(id)).remote?.[0].status === 'running')
  assert.equal(a.agents.length, 1); assert.equal(a.agents[0].sent.length, 1) // Ayşe'nin ajanı çalışmadı
  assert.match(b.agents[0].sent[0], /Kullanıcı, Ayşe\] Merhaba[\s\S]*Ajan, Ayşe\] Selam[\s\S]*Ben de geldim/)
  b.agents[0].emit({ type: 'delta', kind: 'assistant', text: 'Yazı' })
  await wait(() => a.events.some(e => e.type === 'delta' && e.text === 'Yazı' && e.threadId === id))
  // Can'ın ajanı çalışırken Ayşe'nin mesajı sırada bekler ve Can'da görünür
  await a.call('send', id, 'Sıra bende')
  await wait(async () => (await b.thread(id)).remote?.[0].queue[0] === 'Sıra bende')
  assert.equal(a.agents[0].sent.length, 1)
  b.agents[0].finish('Yazıyorum')
  await wait(() => a.agents[0].sent.length === 2)
  assert.match(a.agents[0].sent[1], /Can\] Ben de geldim[\s\S]*Can\] Yazıyorum[\s\S]*Sıra bende/)
  assert.doesNotMatch(a.agents[0].sent[1], /Merhaba/)
  a.agents[0].finish('Tamam')
  await wait(async () => (await b.texts(id)).at(-1) === 'Ayşe: Tamam')
  // Thread, başlık, hafıza ve araç durumu da eşitlenir
  const t = await b.call('createThread', q.id, { title: 'Ses' })
  await b.call('updateThread', t.id, { title: 'Müzik' }); await b.call('updateProject', q.id, { memory: ['Piksel sanat'] })
  await wait(async () => (await a.thread(t.id))?.title === 'Müzik' && (await a.state()).projects[0].memory[0] === 'Piksel sanat')
  await b.call('send', t.id, 'yap')
  const w = b.agents.at(-1), tool = { id: 'toolu_1', kind: 'tool', name: 'Bash', title: 'ls', input: { command: 'ls' }, text: '' }
  w.emit({ type: 'item', item: { ...tool, status: 'running' } }); w.emit({ type: 'item', item: { ...tool, status: 'done', output: 'x' } })
  await wait(async () => (await a.items(t.id)).find(i => i.id === 'toolu_1')?.status === 'done')
  done(a, b)
})

test('çevrimdışıyken yazılanlar yeniden bağlanınca bir kez gelir; yarım kalan tur kilitlemez', async () => {
  const { a, b, p } = await pair(), id = p.coordId
  await b.call('send', id, 'yarım'); await wait(async () => (await a.thread(id)).remote)
  await a.call('send', id, 'bekleyen')
  b.core.close()
  await wait(() => a.agents[0].sent.length === 2) // Can gidince sıra açılır
  a.agents[0].finish('devam')
  const b2 = await person('Can', b.dir); b2.core.resume()
  await wait(async () => (await b2.texts(id)).includes('Ayşe: devam'))
  const l = await b2.texts(id); assert.equal(new Set(l).size, l.length)
  assert.equal((await b2.thread(id)).status, 'stopped')
  const n = fs.readFileSync(path.join(a.dir, 'data/threads', id + '.jsonl'), 'utf8').length
  await new Promise(r => setTimeout(r, 300))
  assert.equal(fs.readFileSync(path.join(a.dir, 'data/threads', id + '.jsonl'), 'utf8').length, n) // yankı yok
  done(a, b2)
})

test('ajan çalışırken gelen ortak mesajı sonraki turda aktarılır', async () => {
  const { a, b, p } = await pair(), id = p.coordId
  await a.call('send', id, 'uzun iş'); await b.call('send', id, 'araya giren') // ikisi aynı anda
  await wait(async () => (await a.texts(id)).includes('Can: araya giren') || (await b.thread(id)).queue?.length)
  a.agents[0].finish('bitti'); await wait(() => b.agents[0]?.sent.length === 1); b.agents[0].finish('ben de')
  await wait(async () => (await a.texts(id)).includes('Can: ben de'))
  await a.call('send', id, 'son')
  assert.match(a.agents[0].sent.at(-1), /araya giren[\s\S]*ben de[\s\S]*son/)
  done(a, b)
})

test('paylaşılmayan proje sızmaz, durdurunca akış kesilir, yanlış kod reddedilir', async () => {
  const { a, b, p, q, code } = await pair()
  const gizli = await a.call('createProject', { name: 'Gizli', path: a.dir }); await a.call('send', gizli.coordId, 'sır')
  await a.call('send', p.coordId, 'açık'); await wait(async () => (await b.texts(p.coordId)).includes('Ayşe: açık'))
  assert.equal((await b.state()).projects.length, 1); assert.equal(JSON.stringify(b.events).includes('sır"'), false)
  assert.equal(JSON.stringify(await a.state()).includes(decodeInvite(code).key), false) // anahtar yedeğe giren kayda yazılmaz
  await a.call('unshareProject', p.id)
  await wait(async () => (await b.state()).people[q.id].length === 0)
  a.agents[0].finish('artık görünmez'); await new Promise(r => setTimeout(r, 300))
  assert.equal((await b.texts(p.coordId)).some(x => x.includes('görünmez')), false)
  await assert.rejects(b.call('joinProject', { code, path: b.dir }), /zaten burada/)
  await assert.rejects(b.call('joinProject', { code: 'S-abc', path: b.dir }), /geçersiz/)
  const d = decodeInvite(code); assert.equal(encodeInvite(d.key, d.coordId), code); assert.equal(d.coordId, p.coordId)
  done(a, b)
})

test('konuyu bilen ama anahtarı bilmeyen hiçbir şey alamaz; bozuk kayıt ve yabancı thread işlenmez', async () => {
  const { createHmac } = await import('node:crypto')
  const { a, b, p, code } = await pair(), key = decodeInvite(code).key
  const other = await b.call('createProject', { name: 'Özel', path: b.dir })
  const topic = createHmac('sha256', key).update('s-konu').digest(), ref = createHmac('sha256', key).update('s-proje').digest('hex').slice(0, 16)
  const spy = new Hyperswarm({ bootstrap: net.bootstrap }), got = []
  let conns = 0
  spy.on('connection', c => { conns++; c.on('error', () => {}); c.on('data', d => got.push(String(d))); c.write(JSON.stringify({ t: 'hi', macs: ['0'.repeat(64)] }) + '\n' + JSON.stringify({ p: ref, t: 'items', id: p.coordId, items: [{ id: 'x', kind: 'user', text: 'sahte' }] }) + '\n') })
  spy.join(topic); await wait(() => conns >= 1); await new Promise(r => setTimeout(r, 400))
  assert.ok(got.every(g => g.split('\n').filter(Boolean).every(l => JSON.parse(l).t === 'hi')))
  assert.equal((await a.texts(p.coordId)).length, 2)
  // Anahtarı bilen ama bozuk veri yollayan ortak
  const bad = new Hyperswarm({ bootstrap: net.bootstrap })
  bad.on('connection', c => { c.on('error', () => {}); const h = i => createHmac('sha256', key).update(`${c.handshakeHash.toString('hex')}:${i ? 1 : 0}`).digest('hex')
    for (const m of [{ t: 'hi', macs: [h(c.isInitiator)] }, 'çöp', { p: ref, t: 'project', threads: [null, { id: '../../x', role: 'thread' }, { id: 'yeni', role: 'coord' }] },
      { p: ref, t: 'items', id: other.coordId, items: [{ id: 'y', kind: 'user', text: 'sızdı' }] },
      { p: ref, t: 'items', id: p.coordId, items: [null, { id: 'k', kind: 'script' }, { id: 'n', kind: 'assistant', text: { a: 1 } }, { id: 'ok1', kind: 'user', text: 'geçerli', who: 'Kötü' }] }]) c.write(JSON.stringify(m) + '\n') })
  bad.join(topic); await wait(async () => (await b.texts(p.coordId)).includes('Kötü: geçerli'))
  const s = await b.state(); assert.deepEqual(s.threads.map(t => t.role), ['coord', 'coord']); assert.equal((await b.items(other.coordId)).length, 0)
  assert.equal((await b.items(p.coordId)).find(i => i.id === 'n').text, '')
  await spy.destroy(); await bad.destroy(); done(a, b)
})
