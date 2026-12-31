import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { countRows, identity, parseUsage, usage } from '../core/accounts.js'
import { claudeEnv } from '../core/agents/claude.js'

test('ek Google hesabı, kendi klasöründe giriş yoksa girişsiz sayılır', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's-')), a = { provider: 'agy', dir }
  assert.equal(await identity(a, process.env), null)
  fs.mkdirSync(path.join(dir, 'antigravity-cli')); fs.writeFileSync(path.join(dir, 'antigravity-cli/antigravity-oauth-token'), '')
  assert.ok(await identity(a, process.env))
})
test('/usage metni okunur', () => {
  assert.deepEqual(parseUsage('### Quota\n- **Gemini Models**\n  - Weekly Limit Remaining: 49% (resets 2027-01-04 14:20 +03)\n- **Claude and GPT models**\n  - Five Hour Limit Remaining: disabled'),
    [{ label: 'Gemini hafta', used: 51, reset: '2027-01-04T11:20:00.000Z' }])
})
test('Claude hesapları ayrı ayar klasörü kullanır, dıştaki oturum ve anahtar sızmaz', () => {
  assert.deepEqual(claudeEnv({ PATH: 'x', ANTHROPIC_API_KEY: 'k', CLAUDE_CONFIG_DIR: 'eski', CLAUDECODE: '1' }, { dir: '/d' }), { PATH: 'x', CLAUDE_CONFIG_DIR: '/d' })
})
test('NVIDIA istekleri opencode kaydından sayılır', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's-')), now = new Date(2026, 0, 5, 12).getTime(), a = { api: 'nvidia', dir }
  assert.equal(countRows(a, now)[0].text, '0/40')
  fs.mkdirSync(path.join(dir, 'opencode'))
  const db = new DatabaseSync(path.join(dir, 'opencode/opencode.db')); db.exec('create table message(time_created, data)')
  for (const [ago, role] of [[5e3, 'assistant'], [30e3, 'assistant'], [30e3, 'user'], [90e3, 'assistant'], [13 * 36e5, 'assistant']]) db.prepare('insert into message values(?,?)').run(now - ago, JSON.stringify({ role }))
  db.close()
  assert.deepEqual(countRows(a, now).map(r => [r.label, r.used, r.text]), [['Son 1 dakika', 5, '2/40'], ['Bugün', undefined, '3']])
  assert.deepEqual(countRows({ api: 'groq', dir }, now).map(r => r.text), ['3'])
})
test('OpenRouter ücretsiz günlük hakkı ve harcamayı gösterir', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { usage: 0.5, limit: null, free_model_daily_requests: { used: 5, limit: 50 } } }))
  assert.deepEqual((await usage({ provider: 'api', api: 'openrouter' }, {}, 'k')).map(r => [r.short, r.used, r.text]), [['Gün', 10, '5/50'], ['$', undefined, '0.50']])
})

test('opencode model dökümünden effort düzeyleri okunur', async () => {
  const { parseEfforts } = await import('../core/accounts.js')
  const m = (id, v) => `x/${id}\n${JSON.stringify({ id, url: 'http://a/b', variants: v }, null, 2)}\n`
  assert.deepEqual(parseEfforts('uyarı satırı\n' + m('a/b', { default: {}, low: {}, high: {} }) + m('c', {})), { 'x/a/b': ['low', 'high'], 'x/c': [] })
})
