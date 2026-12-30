import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

// Satır satır JSON konuşan alt süreç. onExit tam bir kez çağrılır.
export function jsonProcess(cmd, args, { cwd, env, onMessage, onExit }) {
  const p = spawn(cmd, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  let err = '', done = false
  const finish = msg => { if (!done) { done = true; onExit(msg) } }
  p.stderr.on('data', d => { err = (err + d).slice(-2000) })
  p.stdin.on('error', () => {})
  createInterface({ input: p.stdout }).on('line', l => {
    let o; try { o = JSON.parse(l) } catch { return }
    onMessage(o)
  })
  p.on('error', e => finish(e.code === 'ENOENT' ? `${cmd} açılamadı: program kurulu değil ya da proje klasörü bulunamadı.` : e.message))
  p.on('close', code => finish(code ? err.trim() || `Ajan kapandı (kod ${code})` : null))
  return {
    write: o => p.stdin.write(JSON.stringify(o) + '\n'),
    kill: () => p.kill(),
  }
}
