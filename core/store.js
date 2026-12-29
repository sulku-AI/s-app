import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const EMPTY = { projects: [], threads: [], accounts: [], settings: {} }

export function openStore(dataDir) {
  fs.mkdirSync(path.join(dataDir, 'threads'), { recursive: true, mode: 0o700 })
  const file = path.join(dataDir, 'state.json')
  let state = structuredClone(EMPTY)
  if (fs.existsSync(file)) {
    try { state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) } }
    catch { fs.renameSync(file, `${file}.bozuk-${Date.now()}`) } // bozuk dosyayı ezme, kenara al
  }
  const threadFile = id => {
    if (!/^[\w-]+$/.test(id)) throw new Error('Geçersiz thread kimliği')
    return path.join(dataDir, 'threads', `${id}.jsonl`)
  }
  return {
    state,
    save() {
      fs.writeFileSync(file + '.tmp', JSON.stringify(state, null, 1), { mode: 0o600 })
      fs.renameSync(file + '.tmp', file)
    },
    // Aynı id ile yazılan satır öncekinin yerine geçer (araç durumları böyle güncellenir)
    // Satır başı önde: kapanışta yarım kalan satır yenisini yutmasın
    append(threadId, item) {
      const full = { id: randomUUID(), ts: new Date().toISOString(), ...item }
      fs.appendFileSync(threadFile(threadId), '\n' + JSON.stringify(full), { mode: 0o600 })
      return full
    },
    items(threadId) {
      const f = threadFile(threadId)
      if (!fs.existsSync(f)) return []
      const byId = new Map()
      for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
        if (!line) continue
        try { const o = JSON.parse(line); byId.set(o.id, o) } catch { /* yarım satır: atla */ }
      }
      return [...byId.values()]
    },
  }
}
