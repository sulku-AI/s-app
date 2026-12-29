import fs from 'node:fs'
import path from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { claudeEnv, openClaude } from './agents/claude.js'

const run = promisify(execFile)
export const API = {
  openrouter: { name: 'OpenRouter', env: 'OPENROUTER_API_KEY' },
  nvidia: { name: 'NVIDIA NIM', env: 'NVIDIA_API_KEY' },
  groq: { name: 'Groq', env: 'GROQ_API_KEY' },
}
export const agyArgs = a => a.dir ? ['--gemini-dir', a.dir] : []

export async function identity(a, env) {
  if (a.provider === 'claude') {
    const { stdout } = await run('claude', ['auth', 'status'], { env: claudeEnv(env, a) }).catch(e => ({ stdout: e.stdout || '{}' }))
    const s = JSON.parse(stdout)
    return s.loggedIn ? { email: s.email || '', plan: s.subscriptionType || '' } : null
  }
  // agy, ayrı klasörde giriş yoksa sessizce ana hesaba döner; girişin gerçekten o klasörde olduğunu ara
  if (a.dir && !fs.readdirSync(a.dir, { recursive: true }).some(f => /oauth.*token|oauth_creds/.test(path.basename(f)))) return null
  const { stdout } = await run('agy', [...agyArgs(a).map(x => x.replace('--gemini-dir', '--gemini_dir')), 'login', '--status'], { env }).catch(() => ({ stdout: '' }))
  const m = stdout.match(/Signed in as (\S+)/)
  return m && { email: m[1], plan: '' }
}

// Aracın kendi tarayıcı girişini açar; uygulama şifre ya da token görmez
export function login(a, env, signal) {
  const [cmd, args, e] = a.provider === 'claude'
    ? ['claude', ['auth', 'login', '--claudeai'], claudeEnv(env, a)]
    : ['agy', ['acp', '--login', ...agyArgs(a)], env]
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: e, signal, stdio: ['ignore', 'pipe', 'pipe'], timeout: 5 * 60_000 })
    let out = ''
    for (const s of [p.stdout, p.stderr]) s.on('data', d => { out = (out + d).slice(-1500) })
    p.on('error', reject)
    p.on('close', c => c === 0 ? resolve() : reject(new Error(out.trim() || 'Giriş tamamlanmadı.')))
  })
}

// Yeni Claude hesabı da kişisel skill ve talimatları görsün
export function linkUserSetup(a, home) {
  const [from, names] = a.provider === 'claude' ? ['.claude', ['skills', 'agents', 'commands', 'CLAUDE.md']] : ['.gemini', ['GEMINI.md', 'config/skills']]
  for (const n of names) {
    const src = path.join(home, from, n), dst = path.join(a.dir, n)
    if (!fs.existsSync(src) || fs.existsSync(dst)) continue
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    fs.symlinkSync(src, dst)
  }
}

const row = (label, used, reset) => ({ label, used: Math.round(used), reset })
export async function usage(a, env, key) {
  if (a.provider === 'claude') {
    const s = openClaude({ env, account: a, cwd: process.env.HOME, onEvent() {} })
    try {
      const { rate_limits: r } = await Promise.race([s.usage(), new Promise((_, no) => setTimeout(() => no(new Error('Zaman aşımı')), 20_000).unref())])
      return [['five_hour', '5 saat'], ['seven_day', 'Hafta'], ['seven_day_opus', 'Hafta (Opus)'], ['seven_day_sonnet', 'Hafta (Sonnet)']]
        .filter(([k]) => r?.[k]).map(([k, l]) => row(l, r[k].utilization, r[k].resets_at))
    } finally { s.close() }
  }
  if (a.provider === 'agy') {
    const { stdout } = await run('agy', [...agyArgs(a).map(x => x.replace('--gemini-dir', '--gemini_dir')), 'usage', '--json'], { env, timeout: 30_000 })
    return JSON.parse(stdout).command.data.groups.flatMap(g => g.buckets.filter(b => b.remaining_fraction != null).map(b =>
      row(`${/gemini/i.test(g.name) ? 'Gemini' : 'Claude/GPT'} ${b.window === 'weekly' ? 'hafta' : '5 saat'}`, 100 * (1 - b.remaining_fraction), b.reset_time)))
  }
  if (a.api !== 'openrouter') return [] // NIM ve Groq kalan kotayı veren bir uç sunmuyor
  const res = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${key}` } })
  if (!res.ok) throw new Error(`OpenRouter: ${res.status}`)
  const { data } = await res.json()
  return data.limit ? [row('Kredi', 100 * data.usage / data.limit)] : [{ label: `Harcanan $${data.usage.toFixed(2)}` }]
}
