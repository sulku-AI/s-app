// Ajanların başlattığı küçük MCP sunucusu: araç çağrılarını yerel soketten uygulamaya iletir.
// Kullanım: node mcp-bridge.js <soket> <threadId> <coord|thread>
import net from 'node:net'
import { createInterface } from 'node:readline'

const [, , sock, threadId, role] = process.argv
const str = description => ({ type: 'string', description })
const tool = (name, description, properties = {}, required = []) => ({ name, description, inputSchema: { type: 'object', properties, required } })

const remember = tool('remember', 'Projenin kalıcı hafızasına kısa bir kural ya da karar ekler. Her yeni thread bunu görür.', { note: str('Tek cümlelik not') }, ['note'])
const TOOLS = role !== 'coord' ? [remember] : [
  tool('list_threads', 'Projedeki thread\'leri, durumlarını, hesaplarını ve kullanılabilir hesap/modelleri listeler.'),
  tool('start_thread', 'Yeni bir thread başlatır ve görevi verir. Hemen döner; thread bitince raporu sana mesaj olarak gelir.', {
    title: str('60 karakterden kısa başlık'), brief: str('Kendi başına yeterli görev tanımı: ne yapılacak, hangi dosyalar, bitmiş hali nasıl görünür'),
    account: str('İsteğe bağlı hesap kimliği (list_threads verir)'), model: str('İsteğe bağlı model kimliği') }, ['title', 'brief']),
  tool('suggest_threads', 'Kullanıcı onaylamadan başlatılmaması gereken işleri öneri olarak gösterir. Kullanıcı istediğini tek tıkla başlatır.', {
    threads: { type: 'array', items: { type: 'object', properties: { title: str('Kısa başlık'), brief: str('Kendi başına yeterli görev tanımı') }, required: ['title', 'brief'] } } }, ['threads']),
  tool('message_thread', 'Var olan bir thread\'e mesaj gönderir. Çalışıyorsa sıraya girer.', { thread_id: str('Thread kimliği'), message: str('Mesaj') }, ['thread_id', 'message']),
  tool('read_thread', 'Bir thread\'in son mesajlarını okur.', { thread_id: str('Thread kimliği') }, ['thread_id']),
  tool('stop_thread', 'Çalışan bir thread\'i durdurur.', { thread_id: str('Thread kimliği') }, ['thread_id']),
  remember,
]

const ask = (name, args) => new Promise((resolve, reject) => {
  const c = net.connect(sock, () => c.write(JSON.stringify({ threadId, tool: name, args }) + '\n'))
  let b = ''
  c.on('data', d => { b += d })
  c.on('end', () => { try { resolve(JSON.parse(b)) } catch (e) { reject(e) } })
  c.on('error', reject)
})
const send = o => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')

createInterface({ input: process.stdin }).on('line', async line => {
  let m; try { m = JSON.parse(line) } catch { return }
  if (m.id == null) return
  if (m.method === 'initialize') return send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 's', version: '0.1.0' } } })
  if (m.method === 'tools/list') return send({ id: m.id, result: { tools: TOOLS } })
  if (m.method === 'ping') return send({ id: m.id, result: {} })
  if (m.method !== 'tools/call') return send({ id: m.id, error: { code: -32601, message: 'Bilinmeyen yöntem' } })
  let r
  try { r = await ask(m.params.name, m.params.arguments || {}) } catch (e) { r = { ok: false, text: `S uygulamasına ulaşılamadı: ${e.message}` } }
  send({ id: m.id, result: { content: [{ type: 'text', text: r.text }], isError: !r.ok } })
})
