import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { identity, parseUsage } from '../core/accounts.js'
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
