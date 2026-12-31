import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { claudeEnv, openClaude } from './agents/claude.js'
import { openAcp } from './agents/acp.js'

const run = (cmd, args, o) => promisify(execFile)(cmd, args, { windowsHide: true, ...o })
export const API = {
  // Antigravity üyeliğinden ayrı kota. Gemini uygulamasının üyelik kotasını dışarıya açan resmî bir yol yok (30.12.2026)
  gemini: { name: 'Gemini', env: 'GOOGLE_GENERATIVE_AI_API_KEY', id: 'google' },
  openrouter: { name: 'OpenRouter', env: 'OPENROUTER_API_KEY' },
  nvidia: { name: 'NVIDIA NIM', env: 'NVIDIA_API_KEY' },
  groq: { name: 'Groq', env: 'GROQ_API_KEY' },
}
export const agyArgs = a => a.dir ? ['--gemini-dir', a.dir] : []

// opencode, modellerin effort düzeylerini yalnızca bu komutla topluca verir: "sağlayıcı/model" satırı, ardından JSON
export async function modelEfforts(bin, env, ids) {
  const read = async (...x) => parseEfforts((await run(bin, ['models', '--verbose', ...x], { env, maxBuffer: 256 * 1024 * 1024, timeout: 40_000 })).stdout)
  const by = await read()
  return ids.every(id => by[id]) ? by : read('--refresh') // yeni hesapta katalog henüz inmemiş olabilir
}
export const parseEfforts = text => Object.fromEntries(text.split(/^(?=\S+\/\S+\r?\n\{)/m).flatMap(b => {
  const i = b.indexOf('\n')
  try { return [[b.slice(0, i).trim(), Object.keys(JSON.parse(b.slice(i)).variants || {}).filter(e => e !== 'default')]] } catch { return [] }
}))

export async function identity(a, env) {
  if (a.provider === 'claude') {
    const { stdout } = await run('claude', ['auth', 'status'], { env: claudeEnv(env, a) }).catch(e => ({ stdout: e.stdout || '{}' }))
    const s = JSON.parse(stdout)
    return s.loggedIn ? { email: s.email || '', plan: s.subscriptionType || '' } : null
  }
  // agy, ayrı klasörde giriş yoksa sessizce ana hesaba döner; girişin gerçekten o klasörde olduğunu ara
  // `agy login --status` klasörü dikkate almıyor, ek hesabın adresi bu yüzden bilinmez
  if (a.dir) return fs.readdirSync(a.dir, { recursive: true }).some(f => /oauth.*token|oauth_creds/.test(path.basename(f))) ? { email: '', plan: '' } : null
  const { stdout } = await run('agy', ['login', '--status'], { env }).catch(() => ({ stdout: '' }))
  const m = stdout.match(/Signed in as (\S+)/)
  return m && { email: m[1], plan: '' }
}

// Aracın kendi tarayıcı girişini açar; uygulama şifre ya da token görmez
export function login(a, env, signal) {
  const [cmd, args, e] = a.provider === 'claude'
    ? ['claude', ['auth', 'login', '--claudeai'], claudeEnv(env, a)]
    : ['agy', ['acp', '--login', ...agyArgs(a)], env]
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: e, signal, stdio: ['ignore', 'pipe', 'pipe'], timeout: 5 * 60_000, windowsHide: true })
    let out = ''
    for (const s of [p.stdout, p.stderr]) s.on('data', d => { out = (out + d).slice(-1500) })
    p.on('error', e => reject(e.code === 'ENOENT' ? new Error(`${cmd} kurulu değil.`) : e))
    p.on('close', c => c === 0 ? resolve() : reject(new Error(out.trim() || 'Giriş tamamlanmadı.')))
  })
}

// Yeni Claude hesabı da kişisel skill ve talimatları görsün
export function linkUserSetup(a, home) {
  const [from, names] = a.provider === 'claude' ? ['.claude', ['skills', 'agents', 'commands', 'CLAUDE.md']] : ['.gemini', ['GEMINI.md', 'config/skills', 'config/plugins', 'config/mcp_config.json']]
  for (const n of names) {
    const src = path.join(home, from, n), dst = path.join(a.dir, n)
    if (!fs.existsSync(src) || fs.existsSync(dst)) continue
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    // Windows'ta sembolik bağlantı yönetici izni ister: klasöre junction, dosyaya sabit bağlantı yeter
    if (process.platform !== 'win32') fs.symlinkSync(src, dst)
    else if (fs.statSync(src).isDirectory()) fs.symlinkSync(src, dst, 'junction')
    else fs.linkSync(src, dst)
  }
}

// `agy usage` yalnızca ana hesabı okur; ek hesabın kotası kendi bağlantısından /usage ile gelir (model çağrılmaz)
function agySlashUsage(a, env) {
  return new Promise((resolve, reject) => {
    let text = ''
    const done = (f, v) => { clearTimeout(timer); s.close(); f(v) }
    const timer = setTimeout(() => done(reject, new Error('Zaman aşımı')), 30_000)
    const s = openAcp({ bin: 'agy', args: ['acp', ...agyArgs(a)], env, cwd: a.dir, onEvent: e => {
      if (e.type === 'item') text += e.item.text
      if (e.type === 'turnEnd') e.error ? done(reject, new Error(e.error)) : done(resolve, text)
      if (e.type === 'exit') done(reject, new Error(e.error || 'Ajan kapandı'))
    } })
    s.send('/usage')
  })
}

export function parseUsage(text) {
  let group = ''
  return text.split('\n').flatMap(l => {
    const g = l.match(/^- \*\*(.+)\*\*/), m = l.match(/(Weekly|Five Hour) Limit Remaining: (\d+)%(?: \(resets (\S+ \S+) ([+-]\d\d))?/)
    if (g) group = /gemini/i.test(g[1]) ? 'Gemini' : 'Claude/GPT'
    return m ? [row(`${group} ${m[1] === 'Weekly' ? 'hafta' : '5 saat'}`, 100 - m[2], m[3] && new Date(`${m[3].replace(' ', 'T')}:00${m[4]}:00`).toISOString())] : []
  })
}

// opencode her model isteğini bir "assistant" iletisi olarak yazar.
// shortcut: reddedilip yeniden denenen istekler ve anahtarın S dışındaki kullanımı sayılmaz; kesin sayı gerekirse araya yerel vekil koy
const NIM_RPM = 40 // NVIDIA yayımlamıyor, forumda bildirilen değer (30.12.2026); hesabın gerçek sınırı build.nvidia.com'da sağ üstte
export function countRows(a, now = Date.now()) {
  const file = path.join(a.dir, 'opencode', 'opencode.db')
  let min = 0, day = 0
  if (fs.existsSync(file)) {
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      const n = db.prepare("SELECT count(*) n FROM message WHERE time_created > ? AND json_extract(data, '$.role') = 'assistant'")
      min = n.get(now - 60_000).n; day = n.get(new Date(now).setHours(0, 0, 0, 0)).n
    } finally { db.close() }
  }
  const title = "S'ten bugün gönderilen istek"
  return a.api === 'nvidia'
    ? [{ ...row('Son 1 dakika', Math.min(100, 100 * min / NIM_RPM)), short: 'dk', text: `${min}/${NIM_RPM}` }, { label: 'Bugün', short: 'gün', text: String(day), title }]
    : [{ label: 'Bugün', short: 'gün', text: String(day), title }]
}

const row = (label, used, reset) => ({ label, used: Math.round(used), reset })
export async function usage(a, env, key) {
  if (a.provider === 'claude') {
    const s = openClaude({ env, account: a, cwd: os.homedir(), onEvent() {} })
    try {
      const { rate_limits: r } = await Promise.race([s.usage(), new Promise((_, no) => setTimeout(() => no(new Error('Zaman aşımı')), 20_000).unref())])
      return [['five_hour', '5 saat'], ['seven_day', 'Hafta'], ['seven_day_opus', 'Hafta (Opus)'], ['seven_day_sonnet', 'Hafta (Sonnet)']]
        .filter(([k]) => r?.[k]).map(([k, l]) => row(l, r[k].utilization, r[k].resets_at))
    } finally { s.close() }
  }
  if (a.provider === 'agy' && a.dir) return parseUsage(await agySlashUsage(a, env))
  if (a.provider === 'agy') {
    const { stdout } = await run('agy', ['usage', '--json'], { env, timeout: 30_000 })
    return JSON.parse(stdout).command.data.groups.flatMap(g => g.buckets.filter(b => b.remaining_fraction != null).map(b =>
      row(`${/gemini/i.test(g.name) ? 'Gemini' : 'Claude/GPT'} ${b.window === 'weekly' ? 'hafta' : '5 saat'}`, 100 * (1 - b.remaining_fraction), b.reset_time)))
  }
  if (a.api !== 'openrouter') return a.api === 'gemini' ? [] : countRows(a) // NIM ve Groq kalan kotayı veren bir uç sunmuyor
  const res = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${key}` } })
  if (!res.ok) throw new Error(`OpenRouter: ${res.status}`)
  const { data } = await res.json()
  const f = data.free_model_daily_requests, day = new Date().setUTCHours(24, 0, 0, 0)
  return [...(f?.limit > 0 ? [{ ...row('Ücretsiz modeller (bugün)', 100 * f.used / f.limit, new Date(day).toISOString()), short: 'Gün', text: `${f.used}/${f.limit}` }] : []),
    data.limit ? { ...row('Kredi', 100 * (data.limit - (data.limit_remaining ?? data.limit - data.usage)) / data.limit), short: '$' } : { label: 'Harcanan', short: '$', text: data.usage.toFixed(2) }]
}
