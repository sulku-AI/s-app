import test from 'node:test'
import assert from 'node:assert/strict'
import { describe, kindOf, summarize } from '../ui/kit.jsx'
test('araçlar insan diline çevrilir', () => {
  const t = (name, input = {}, id = Math.random()) => ({ id, name, input })
  assert.equal(kindOf(t('mcp__s__list_threads')), 'own'); assert.equal(kindOf(t('list_dir')), 'read'); assert.equal(kindOf(t('run_command')), 'run')
  assert.equal(kindOf(t('call_mcp_tool', { ToolName: 'start_thread' })), 'own'); assert.equal(kindOf(t('mcp__figma__x')), 'other')
  assert.equal(summarize([t('Read', { file_path: '/a' }), t('Read', { file_path: '/a' }), t('Read', { file_path: '/b' }), t('Bash', { command: 'ls' })]), '2 dosyaya baktı, 1 komut çalıştırdı')
  assert.deepEqual(describe(t('write_file', { Path: '/x/y.txt' })), { text: 'Düzenledi', detail: 'y.txt', path: '/x/y.txt' })
})
