import test from 'node:test'
import assert from 'node:assert/strict'
import { candidates, pool, workload } from '../core/route.js'

const E = ['low', 'medium', 'high']
const MODELS = { claude: ['default', 'opus', 'sonnet', 'claude-opus-4-8'], agy: ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-pro-orchestrator', 'claude-opus-5-5'] }

test('havuz: en dolu satır geçerlidir, yenilenmiş satır boş sayılır, Claude ve Gemini ayrı', () => {
  const agy = { id: 'x', provider: 'agy' }, now = Date.now()
  const rows = [{ label: 'Gemini 5 saat', used: 90, reset: new Date(now - 1000).toISOString() }, { label: 'Gemini hafta', used: 40 }, { label: 'Claude/GPT hafta', used: 100 }]
  assert.equal(pool(agy, 'gemini-4-neon', rows, now).used, 40)
  assert.equal(pool(agy, 'claude-opus-5-5', rows, now).used, 100)
  const c = [{ label: '5 saat', used: 10 }, { label: 'Hafta (Opus)', used: 70 }]
  assert.equal(pool({ id: 'c', provider: 'claude' }, 'opus', c).used, 70)
  assert.equal(pool({ id: 'c', provider: 'claude' }, 'sonnet', c).used, 10)
})

test('adaylar: API anahtarı, eski sürüm, orkestratör ve dolu havuz girmez', () => {
  const m = Object.fromEntries(Object.entries({ ...MODELS, n: ['nvidia/x'] }).map(([k, v]) => [k, v.map(id => ({ id, name: id, efforts: E }))]))
  const list = candidates([{ id: 'claude', provider: 'claude' }, { id: 'agy', provider: 'agy' }, { id: 'n', provider: 'api', api: 'nvidia' }], m, { agy: { rows: [{ label: 'Claude/GPT hafta', used: 100 }] } })
  assert.deepEqual(list.map(c => c.model), ['opus', 'sonnet', 'gemini-4-carbon', 'gemini-4-hydrogen'])
})

test('iş yükü: yardımcı ajanlar ayrı sayılır, ortağın işi ve eski iş sayılmaz', () => {
  const ts = new Date().toISOString(), base = { by: 'Claude', model: 'opus', ts }
  const text = workload([{ id: 't', title: 'Rapor', updatedAt: ts }], () => [{ ...base, kind: 'assistant' }, { ...base, kind: 'tool', name: 'Task', input: { model: 'sonnet', description: 'Veri analizi' } },
    { ...base, kind: 'assistant', who: 'Ortak' }, { ...base, kind: 'assistant', ts: '2020-01-01T00:00:00Z' }])
  assert.match(text, /Claude · opus: 2 adım; işler: Rapor/)
  assert.match(text, /sonnet yardımcı ajanları: 1 adım; işler: Veri analizi/)
})
