import { jsonProcess } from './proc.js'
import { LIMIT } from './claude.js'

const LEVELS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

// Agent Client Protocol: `agy acp` ve `opencode acp` aynı dili konuşur
export function openAcp({ bin, args, env, cwd, model, effort, mode, sessionId, system, mcp, modes, onEvent }) {
  const calls = new Map(), pending = new Map(), tools = new Map()
  let n = 0, sid = sessionId, buf = null, first = !sessionId, muted = true, config
  const option = category => config?.find(c => c.category === category)

  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = ++n
    calls.set(id, { resolve, reject })
    proc.write({ jsonrpc: '2.0', id, method, params })
  })
  const flush = () => { if (buf?.text.trim()) onEvent({ type: 'item', item: { kind: buf.kind, text: buf.text } }); buf = null }

  const proc = jsonProcess(bin, args, {
    cwd, env, onMessage,
    onExit: error => { flush(); for (const c of calls.values()) c.reject(new Error(error || 'Ajan kapandı')); calls.clear(); onEvent({ type: 'exit', error }) },
  })

  function onMessage(o) {
    if (o.method === 'session/update') return muted || update(o.params.update)
    if (o.method === 'session/request_permission') {
      const { toolCall: t, options } = o.params
      pending.set(String(o.id), o.id)
      return onEvent({ type: 'permission', id: String(o.id), tool: t.name || t.kind || '', title: t.title || t.name, input: t.rawInput,
        options: options.map(x => ({ id: x.optionId, name: { allow_once: 'İzin ver', allow_always: 'Hep izin ver', reject_once: 'Reddet', reject_always: 'Hep reddet' }[x.kind] || x.name, kind: x.kind })) })
    }
    if (o.method) return o.id != null && proc.write({ jsonrpc: '2.0', id: o.id, error: { code: -32601, message: 'Desteklenmiyor' } })
    const c = calls.get(o.id)
    calls.delete(o.id)
    if (c) o.error ? c.reject(new Error([o.error.message, typeof o.error.data === 'string' ? o.error.data : o.error.data && JSON.stringify(o.error.data)].filter(Boolean).join(': '))) : c.resolve(o.result)
  }

  function update(u) {
    const kind = { agent_message_chunk: 'assistant', agent_thought_chunk: 'thought' }[u.sessionUpdate]
    if (kind) {
      if (buf?.kind !== kind) flush()
      buf ??= { kind, text: '' }
      const t = u.content?.text || ''
      buf.text += t
      return onEvent({ type: 'delta', kind, text: t })
    }
    if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
      flush()
      const old = tools.get(u.toolCallId)
      const out = (u.content || []).map(c => c.content?.text ?? (c.type === 'diff' ? `${c.path}\n${c.newText}` : '')).join('\n') || (typeof u.rawOutput === 'string' ? u.rawOutput : u.rawOutput ? JSON.stringify(u.rawOutput) : '')
      const item = { id: `${sid}-${u.toolCallId}`, kind: 'tool', toolId: u.toolCallId, text: '',
        name: u.name || old?.name || u.kind || 'araç', title: u.title || old?.title || '', input: u.rawInput || old?.input,
        output: out.slice(0, 8000) || old?.output, status: { completed: 'done', failed: 'error' }[u.status] || 'running' }
      const same = old && old.status === item.status && old.output === item.output && old.title === item.title
      tools.set(u.toolCallId, item)
      if (!same) onEvent({ type: 'item', item })
    }
  }

  const ready = (async () => {
    const init = await rpc('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } }, clientInfo: { name: 'S', version: '0.1.0' } })
    const base = { cwd, mcpServers: mcp ? [{ name: 's', command: mcp.command, args: mcp.args, env: Object.entries(mcp.env || {}).map(([name, value]) => ({ name, value })) }] : [] }
    const cap = init.agentCapabilities || {}
    let r
    if (sid) r = await rpc(cap.sessionCapabilities?.resume ? 'session/resume' : 'session/load', { sessionId: sid, ...base })
    else { r = await rpc('session/new', base); sid = r.sessionId }
    onEvent({ type: 'session', sessionId: sid })
    const list = r?.models?.availableModels
    config = r?.configOptions
    const opt = option('model'), level = option('thought_level')
    // agy her düzeyi ayrı model olarak da sayar (gemini-4-neon-low): düzeyleri oradan öğren, listede modeli bir kez göster
    const efforts = v => list && level ? { efforts: LEVELS.filter(e => list.some(m => m.modelId === `${v}-${e}`)), ...(!sessionId && { def: level.currentValue }) } : {}
    onEvent({ type: 'models', models: list && !level ? list.map(m => ({ id: m.modelId, name: m.name })) : (opt?.options || []).flatMap(x => x.options || [x]).map(x => ({ id: x.value, name: x.name, ...efforts(x.value), ...(!sessionId && x.value === opt.currentValue && { current: true }) })) })
    if (model) await setModel(model)
    if (effort) await setEffort(effort)
    if (mode && mode !== 'default') await setMode(mode).catch(() => {})
    muted = false
  })()
  ready.catch(() => {})

  // Eski/yeni ACP sürümleri farklı ad kullanıyor
  async function setModel(modelId) {
    const opt = option('model')
    if (opt) config = (await rpc('session/set_config_option', { sessionId: sid, configId: opt.id, value: modelId }))?.configOptions || config
    else await rpc('session/set_model', { sessionId: sid, modelId })
  }
  // Düzey listesi modele göre değişir; modelin sunmadığı düzey istenmez
  async function setEffort(value) {
    const opt = option('thought_level')
    if (opt?.options.some(o => o.value === value)) await rpc('session/set_config_option', { sessionId: sid, configId: opt.id, value })
  }
  const setMode = m => rpc('session/set_mode', { sessionId: sid, modeId: modes[m] || modes.default })

  return {
    async send(t) {
      try {
        await ready
        const body = first && system ? `<baglam>\n${system}\n</baglam>\n\n${t}` : t
        first = false
        const r = await rpc('session/prompt', { sessionId: sid, prompt: [{ type: 'text', text: body }] })
        flush()
        onEvent({ type: 'turnEnd', error: r.stopReason === 'refusal' ? 'Model yanıtlamayı reddetti.' : null, limit: false })
      } catch (e) { flush(); onEvent({ type: 'turnEnd', error: e.message, limit: LIMIT.test(e.message) }) }
    },
    stop: async () => proc.write({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: sid } }),
    setModel: m => ready.then(() => setModel(m)),
    setMode: m => ready.then(() => setMode(m)),
    answer(id, optionId) {
      if (!pending.has(id)) return
      proc.write({ jsonrpc: '2.0', id: pending.get(id), result: { outcome: { outcome: 'selected', optionId } } })
      pending.delete(id)
    },
    close: () => proc.kill(),
  }
}
