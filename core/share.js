// Ortak projeler: S'ler birbirine doğrudan ve şifreli bağlanır, sohbet kayıtlarını eşitler.
// Ajanı hep mesajı yazan kişinin bilgisayarı çalıştırır; karşı taraftan gelen hiçbir şey burada iş başlatmaz.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const MAX = 64 * 1024 * 1024 // tek mesaj
const KINDS = new Set(['user', 'assistant', 'thought', 'tool', 'report', 'note', 'suggest', 'error'])
const LIVE = new Set(['running', 'waiting'])
const ID = /^[\w-]{1,128}$/
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const str = (x, n = 200) => typeof x === 'string' ? x.slice(0, n) : ''
const sha = s => createHash('sha256').update(s).digest('hex')
const mac = (key, s) => createHmac('sha256', key).update(s).digest('hex')
const same = (a, b) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const sig = ({ who, ...item }) => sha(JSON.stringify(item)).slice(0, 16)

export const encodeInvite = (key, coordId) => 'S-' + Buffer.concat([Buffer.from(key, 'hex'), Buffer.from(coordId.replaceAll('-', ''), 'hex')]).toString('base64url')
export function decodeInvite(code) {
  const b = /^S-[\w-]{64}$/.test(code?.trim() || '') && Buffer.from(code.trim().slice(2), 'base64url')
  if (!b || b.length !== 48) throw new Error('Davet kodu geçersiz. Kodun tamamını kopyaladığından emin ol.')
  return { key: b.subarray(0, 32).toString('hex'), coordId: b.subarray(32).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') }
}

// Karşıdan gelen kayıt arayüzü bozamasın: bilinen türler, beklenen alan tipleri
function clean(i) {
  if (!isObj(i) || !ID.test(i.id) || !KINDS.has(i.kind)) return null
  const { fwd, ...o } = i
  for (const k of ['text', 'ts', 'who', 'name', 'title', 'by', 'brand', 'model', 'status', 'output', 'threadId', 'from']) if (k in o && typeof o[k] !== 'string') delete o[k]
  if (o.kind !== 'tool') o.text ??= ''
  if (o.kind === 'suggest') o.threads = (Array.isArray(o.threads) ? o.threads : []).filter(isObj).map(t => ({ ...t, title: str(t.title), brief: str(t.brief, 1e5) }))
  o.who = str(o.who, 60) || 'Ortak'
  return o
}

export function openShares({ store, dataDir, emit, changed, pump, newThread, openSwarm }) {
  const { state } = store, file = path.join(dataDir, 'shares.json') // anahtarlar yedeğe girmesin diye ayrı dosyada
  const keys = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const conns = new Set(), joined = new Map(), indexes = new Map(), sent = new Map()
  let swarm, closed = false

  const active = () => state.projects.filter(p => keys[p.id] && !p.archived)
  const ref = p => mac(keys[p.id], 's-proje').slice(0, 16)
  const topic = p => createHmac('sha256', keys[p.id]).update('s-konu').digest()
  const myName = () => state.settings.myName || 'Ortak'
  const threads = p => state.threads.filter(t => t.projectId === p.id && !t.archived)
  const linked = p => [...conns].filter(c => c.links.has(p.id))
  function write(c, m) { // şifreli akış tek parçada en çok 16 MB taşır
    const b = Buffer.from(JSON.stringify(m) + '\n')
    for (let i = 0; i < b.length && !c.conn.destroyed; i += 1 << 20) c.conn.write(b.subarray(i, i + (1 << 20)))
  }
  const cast = (p, m) => { for (const c of linked(p)) write(c, { p: ref(p), ...m }) }
  const saveKeys = () => fs.writeFileSync(file, JSON.stringify(keys), { mode: 0o600 })

  // threadId -> Map(kayıt -> { s: özet, who })
  function index(id) {
    if (!indexes.has(id)) indexes.set(id, new Map(store.items(id).map(i => [i.id, { s: sig(i), who: i.who }])))
    return indexes.get(id)
  }
  const digest = id => sha([...index(id)].map(([k, v]) => k + v.s).sort().join())
  const wire = i => i.who ? { ...i, fwd: true } : { ...i, who: myName() }

  // Ad, talimat, hafıza ve başlıkta son değişiklik geçerlidir
  // shortcut: iki kişi hafızayı aynı anda değiştirirse sonraki kalır; sorun olursa madde madde birleştir
  const projectValue = p => ({ name: p.name, instructions: p.instructions || '', memory: p.memory || [] })
  function stamp(o, value, first) {
    const v = JSON.stringify(value)
    if (o.shared?.v !== v) o.shared = { v, at: o.shared ? Math.max(Date.now(), o.shared.at + 1) : first }
    return o.shared.at
  }
  const projectMsg = p => ({ t: 'project', at: stamp(p, projectValue(p), 1), who: myName(), ...projectValue(p) })
  const threadMsg = t => ({ id: t.id, at: stamp(t, t.title, 1), title: t.title, role: t.role, createdAt: t.createdAt, updatedAt: t.updatedAt, source: t.source, provider: state.accounts.find(a => a.id === t.accountId)?.provider })
  function liveMsg(t) {
    const a = state.accounts.find(a => a.id === t.accountId), queue = (t.queue || []).filter(m => m.kind === 'user').map(m => m.text.slice(0, 500))
    return LIVE.has(t.status) || queue.length ? { status: t.status, queue, agent: a?.name, brand: a?.api || a?.provider } : null
  }

  // ---- giden ----
  // Her durum değişikliğinde çağrılır; yalnızca farkı yollar
  function tick() {
    if (closed) return
    rejoin()
    for (const p of active()) {
      const once = (k, m) => { const v = JSON.stringify(m); if (sent.get(k) === v) return false; const first = !sent.has(k); sent.set(k, v); return first ? 'first' : 'changed' }
      const pm = projectMsg(p)
      if (once(p.id, pm)) cast(p, pm)
      for (const t of threads(p)) {
        const { updatedAt, ...m } = threadMsg(t), is = once(t.id, m)
        if (is && linked(p).length) cast(p, { t: 'thread', thread: { ...m, updatedAt, digest: digest(t.id) } })
        const l = liveMsg(t)
        if (once(t.id + ':canlı', l)) cast(p, { t: 'live', id: t.id, live: l })
      }
    }
  }
  function items(p, id, list) { for (let i = 0; i < list.length; i += 100) cast(p, { t: 'items', id, items: list.slice(i, i + 100).map(wire) }) }
  const shared = id => { const t = state.threads.find(t => t.id === id), p = t && !t.archived && state.projects.find(p => p.id === t.projectId); return p && keys[p.id] && !p.archived ? p : null }
  function onItem(id, item) {
    indexes.get(id)?.set(item.id, { s: sig(item), who: item.who })
    const p = shared(id)
    if (p) items(p, id, [item])
  }
  function onDelta(id, e) { const p = shared(id); if (p) cast(p, { t: 'delta', id, kind: e.kind, text: e.text }) }

  // ---- gelen ----
  function receive(c, p, m) {
    if (!Number.isFinite(m.at)) m.at = 0
    if (m.t === 'bye') { const x = proof(c, p, !c.conn.isInitiator); c.macs = c.macs.filter(v => !same(v, x)); return unlink(c, p.id) }
    if (m.t === 'project') {
      c.links.get(p.id).who = str(m.who, 60) || 'Ortak'
      if (m.at > stamp(p, projectValue(p), 1) && str(m.name).trim()) {
        Object.assign(p, { name: str(m.name, 120), instructions: str(m.instructions, 1e5), memory: (Array.isArray(m.memory) ? m.memory : []).filter(x => typeof x === 'string') })
        p.shared = { v: JSON.stringify(projectValue(p)), at: m.at }
      }
      for (const t of Array.isArray(m.threads) ? m.threads : []) thread(c, p, t)
      return changed()
    }
    if (m.t === 'thread') { thread(c, p, m.thread); return changed() }
    const t = state.threads.find(t => t.id === m.id && t.projectId === p.id)
    if (!t) return
    if (m.t === 'have' && isObj(m.ids) && !t.archived) {
      const list = store.items(t.id).filter(i => m.ids[i.id] !== sig(i))
      for (let i = 0; i < list.length; i += 100) write(c, { p: ref(p), t: 'items', id: t.id, items: list.slice(i, i + 100).map(wire) })
    }
    if (m.t === 'items' && Array.isArray(m.items)) take(t, m.items)
    if (m.t === 'delta' && (m.kind === 'assistant' || m.kind === 'thought')) emit({ type: 'delta', threadId: t.id, kind: m.kind, text: str(m.text, 1e5) })
    if (m.t === 'live') {
      const l = c.links.get(p.id).live, x = m.live, was = l.get(t.id)
      if (isObj(x)) l.set(t.id, { status: LIVE.has(x.status) ? x.status : 'idle', queue: (Array.isArray(x.queue) ? x.queue : []).map(q => str(q, 500)), agent: str(x.agent), brand: str(x.brand) })
      else l.delete(t.id)
      if (LIVE.has(was?.status) && !LIVE.has(l.get(t.id)?.status)) emit({ type: 'clear', threadId: t.id })
      changed(); pump(t)
    }
  }

  function thread(c, p, m) {
    if (!isObj(m) || !ID.test(m.id)) return
    if (!Number.isFinite(m.at)) m.at = 0
    let t = state.threads.find(t => t.id === m.id)
    if (t ? t.projectId !== p.id : m.role !== 'thread') return // başka projenin thread'ine dokunamaz, ikinci koordinatör açamaz
    const date = s => Number.isNaN(Date.parse(s)) ? new Date().toISOString() : s
    if (!t) t = newThread(p.id, { title: str(m.title, 80), accountId: state.accounts.find(a => a.provider === m.provider)?.id, id: m.id, createdAt: date(m.createdAt), updatedAt: date(m.updatedAt),
      ...(m.source && { source: str(m.source, 40) }), shared: { v: JSON.stringify(str(m.title, 80)), at: m.at } })
    else if (m.at > stamp(t, t.title, 1) && str(m.title).trim()) { t.title = str(m.title, 80); t.shared = { v: JSON.stringify(t.title), at: m.at } }
    if (!t.archived && m.digest !== digest(t.id)) write(c, { p: ref(p), t: 'have', id: t.id, ids: Object.fromEntries([...index(t.id)].map(([k, v]) => [k, v.s])) })
  }

  function take(t, list) {
    const idx = index(t.id), fresh = []
    for (const raw of list) {
      let i = clean(raw)
      if (!i) continue
      const old = idx.get(i.id)
      if (old?.s === sig(i)) continue
      if (old && i.kind === 'suggest') { // başlatılmış öneri iki tarafta da başlatılmış sayılır
        const mine = store.items(t.id).find(x => x.id === i.id)
        if (mine?.kind !== 'suggest' || !mine.threads.some((s, k) => !s.started && i.threads[k]?.started)) continue
        i = { ...mine, threads: mine.threads.map((s, k) => i.threads[k]?.started ? { ...s, started: true } : s) }
      } else if (old && (!old.who || raw.fwd)) continue // kaydı yalnızca sahibi değiştirebilir
      i = store.append(t.id, i)
      idx.set(i.id, { s: sig(i), who: i.who })
      fresh.push(i)
      if (!old) {
        if (LIVE.has(t.status)) t.late = [...(t.late || []), i.id] // çalışan ajan bunu görmedi; sonraki mesajla aktarılır
        if (i.kind !== 'tool' && i.kind !== 'thought') t.unread = true
        if (i.ts > t.updatedAt) t.updatedAt = i.ts
      }
    }
    if (fresh.length) { emit({ type: 'items', threadId: t.id, items: fresh }); changed() }
  }

  // ---- bağlantı ----
  // Kimlik: iki taraf da anahtarı bildiğini bu bağlantıya özgü bir özetle kanıtlar; kanıtlamayana hiçbir şey gitmez
  const proof = (c, p, initiator) => mac(keys[p.id], `${c.conn.handshakeHash.toString('hex')}:${initiator ? 1 : 0}`)
  function greet(c) { write(c, { t: 'hi', macs: active().map(p => proof(c, p, c.conn.isInitiator)) }); link(c) }
  function link(c) {
    for (const p of active()) {
      if (c.links.has(p.id) || !c.macs.some(m => same(m, proof(c, p, !c.conn.isInitiator)))) continue
      c.links.set(p.id, { who: 'Ortak', live: new Map() })
      write(c, { p: ref(p), ...projectMsg(p), threads: threads(p).map(t => ({ ...threadMsg(t), digest: digest(t.id) })) })
      for (const t of threads(p)) { const l = liveMsg(t); if (l) write(c, { p: ref(p), t: 'live', id: t.id, live: l }) }
      changed()
    }
  }
  function unlink(c, projectId) {
    const l = c.links.get(projectId)
    if (!l) return
    c.links.delete(projectId)
    changed()
    for (const id of l.live.keys()) { emit({ type: 'clear', threadId: id }); const t = state.threads.find(t => t.id === id); if (t) pump(t) }
  }
  function connect(conn) {
    if (closed) return conn.destroy()
    const c = { conn, links: new Map(), macs: [] }
    let parts = [], size = 0
    conns.add(c)
    conn.on('error', () => {})
    conn.on('close', () => { conns.delete(c); if (!closed) for (const id of [...c.links.keys()]) unlink(c, id) })
    conn.on('data', d => {
      size += d.length
      if (size > (c.links.size ? MAX : 65536)) return conn.destroy()
      parts.push(d)
      if (!d.includes(10)) return
      const lines = Buffer.concat(parts).toString('utf8').split('\n'), rest = lines.pop()
      parts = rest ? [Buffer.from(rest)] : []; size = parts[0]?.length || 0
      for (const l of lines) {
        try {
          const m = JSON.parse(l)
          if (m.t === 'hi') { c.macs = (Array.isArray(m.macs) ? m.macs : []).slice(0, 1000); link(c); continue }
          const p = active().find(p => c.links.has(p.id) && ref(p) === m.p)
          if (p) receive(c, p, m)
        } catch (e) { console.error('Ortak proje:', e.message) }
      }
    })
    greet(c)
  }

  let opening
  function rejoin() {
    const want = active()
    if (!want.length && !joined.size) return
    if (!swarm) { opening ??= openSwarm().then(s => { if (closed) return s.destroy(); swarm = s; s.on('connection', connect); rejoin() }).catch(e => { opening = null; console.error('Ortak proje bağlantısı:', e.message) }); return }
    let news = false
    for (const p of want) if (!joined.has(p.id)) { const k = topic(p); joined.set(p.id, k); swarm.join(k); news = true }
    for (const [id, k] of joined) if (!want.some(p => p.id === id)) {
      joined.delete(id); swarm.leave(k)
      for (const c of conns) if (c.links.has(id)) { if (keys[id]) write(c, { p: mac(keys[id], 's-proje').slice(0, 16), t: 'bye' }); unlink(c, id) }
    }
    if (news) for (const c of conns) greet(c)
  }

  const lives = id => [...conns].flatMap(c => [...c.links.values()].filter(l => l.live.has(id)).map(l => ({ who: l.who, ...l.live.get(id) })))
  return {
    tick, onItem, onDelta, lives,
    busy: id => lives(id).some(l => l.status === 'running'),
    people: () => Object.fromEntries(active().map(p => [p.id, linked(p).map(c => c.links.get(p.id).who)])),
    code: p => keys[p.id] ? encodeInvite(keys[p.id], p.coordId) : null,
    start(p, key) { // davetle katılan karşıdaki adı ve ayarları alır
      if (keys[p.id]) return
      if (!key) p.shared = { v: JSON.stringify(projectValue(p)), at: Date.now() }
      else p.shared ??= { v: JSON.stringify(projectValue(p)), at: 0 }
      keys[p.id] = key || randomBytes(32).toString('hex'); saveKeys(); changed()
    },
    // Yeni davet kodu gerekir; kopyalar iki tarafta da kalır
    stop(p) {
      if (!keys[p.id]) return
      const k = joined.get(p.id)
      if (k) { joined.delete(p.id); swarm.leave(k) }
      const id = ref(p), cs = linked(p)
      delete keys[p.id]; saveKeys() // önce anahtar: yoksa ayrılırken yeniden bağlanır
      for (const c of cs) { write(c, { p: id, t: 'bye' }); unlink(c, p.id) }
      changed()
    },
    has: key => Object.values(keys).includes(key),
    close() { closed = true; return swarm?.destroy() },
  }
}
