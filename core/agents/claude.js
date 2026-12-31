import { jsonProcess } from './proc.js'

export const LIMIT = /usage limit|limit reached|hit your .*limit|rate.?limit|quota|RESOURCE_EXHAUSTED|\b429\b/i

const text = c => typeof c === 'string' ? c : (c || []).map(b => b.text ?? (b.type === 'image' ? '[görsel]' : '')).join('\n')

export function claudeEnv(env, account) {
  const e = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/.test(k)))
  if (account.dir) e.CLAUDE_CONFIG_DIR = account.dir
  return e
}

export function openClaude({ bin = 'claude', env, account, cwd, model, effort, mode, sessionId, fork, system, mcp, onEvent }) {
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--include-partial-messages', '--permission-prompt-tool', 'stdio', '--permission-mode', !mode || mode === 'default' ? 'manual' : mode]
  if (model) args.push('--model', model)
  if (effort) args.push('--effort', effort)
  if (sessionId) args.push('--resume', sessionId)
  if (fork) args.push('--fork-session')
  if (system) args.push('--append-system-prompt', system)
  if (mcp) args.push('--mcp-config', JSON.stringify({ mcpServers: { s: { type: 'stdio', ...mcp } } }), '--allowedTools', 'mcp__s')
  const pending = new Map(), calls = new Map(), tools = new Map()
  let n = 0

  const control = request => new Promise((resolve, reject) => {
    const request_id = `s${++n}`
    calls.set(request_id, { resolve, reject })
    proc.write({ type: 'control_request', request_id, request })
  })
  const reply = (request_id, response) => proc.write({ type: 'control_response', response: { subtype: 'success', request_id, response } })

  const proc = jsonProcess(bin, args, {
    cwd, env: claudeEnv(env, account), onMessage,
    onExit: error => { for (const c of calls.values()) c.reject(new Error(error || 'Ajan kapandı')); onEvent({ type: 'exit', error }) },
  })

  function onMessage(o) {
    if (o.type === 'control_response') {
      const r = o.response, c = calls.get(r.request_id)
      calls.delete(r.request_id)
      if (c) r.subtype === 'success' ? c.resolve(r.response) : c.reject(new Error(r.error))
    } else if (o.type === 'control_request' && o.request.subtype === 'can_use_tool') {
      pending.set(o.request_id, o.request)
      const { tool_name, input, description, permission_suggestions: s } = o.request
      const options = [{ id: 'allow', name: 'İzin ver' }]
      if (s?.some(x => x.type === 'addRules')) options.push({ id: 'always', name: 'Hep izin ver' })
      options.push({ id: 'deny', name: 'Reddet' })
      onEvent({ type: 'permission', id: o.request_id, tool: tool_name, title: description || tool_name, input, options,
        questions: tool_name === 'AskUserQuestion' ? input.questions : undefined })
    } else if (o.type === 'control_request') {
      proc.write({ type: 'control_response', response: { subtype: 'error', request_id: o.request_id, error: 'Desteklenmiyor' } })
    } else if (o.type === 'control_cancel_request') {
      pending.delete(o.request_id); onEvent({ type: 'permissionGone', id: o.request_id })
    } else if (o.type === 'system' && o.subtype === 'init') {
      onEvent({ type: 'session', sessionId: o.session_id, model: o.model })
    } else if (o.parent_tool_use_id) {
      return // alt ajan ayrıntısı: üst araç kartı yeter
    } else if (o.type === 'stream_event' && o.event.type === 'content_block_delta') {
      const d = o.event.delta
      if (d.type === 'text_delta') onEvent({ type: 'delta', kind: 'assistant', text: d.text })
      if (d.type === 'thinking_delta') onEvent({ type: 'delta', kind: 'thought', text: d.thinking })
    } else if (o.type === 'assistant') {
      for (const b of o.message.content) {
        if (b.type === 'text' && b.text.trim()) onEvent({ type: 'item', item: { kind: 'assistant', text: b.text } })
        if (b.type === 'thinking' && b.thinking) onEvent({ type: 'item', item: { kind: 'thought', text: b.thinking } })
        if (b.type === 'tool_use') {
          const item = { id: b.id, kind: 'tool', toolId: b.id, name: b.name, title: b.input.description || b.input.file_path || b.input.command || b.input.pattern || '', input: b.input, status: 'running', text: '' }
          tools.set(b.id, item); onEvent({ type: 'item', item })
        }
      }
    } else if (o.type === 'user' && Array.isArray(o.message.content)) {
      for (const b of o.message.content) {
        const item = b.type === 'tool_result' && tools.get(b.tool_use_id)
        if (!item) continue
        tools.delete(b.tool_use_id)
        onEvent({ type: 'item', item: { ...item, status: b.is_error ? 'error' : 'done', output: text(b.content).slice(0, 8000) } })
      }
    } else if (o.type === 'result') {
      const error = o.is_error ? o.result || o.errors?.join('\n') || o.subtype : null
      onEvent({ type: 'turnEnd', error, limit: !!error && LIMIT.test(error) })
    }
  }

  const ready = control({ subtype: 'initialize' }).then(r =>
    onEvent({ type: 'models', models: (r.models || []).map(m => ({ id: m.value, name: m.displayName || m.value, about: m.description, efforts: m.supportedEffortLevels || [] })) }))
  ready.catch(() => {})

  return {
    send: t => proc.write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: t }] } }),
    stop: () => control({ subtype: 'interrupt' }).catch(() => {}),
    setModel: m => control({ subtype: 'set_model', model: m }),
    setMode: m => control({ subtype: 'set_permission_mode', mode: m }),
    usage: () => control({ subtype: 'get_usage' }),
    answer(id, optionId, answers) {
      const r = pending.get(id)
      if (!r) return
      pending.delete(id)
      if (optionId === 'deny') return reply(id, { behavior: 'deny', message: 'Kullanıcı reddetti.' })
      reply(id, { behavior: 'allow', updatedInput: answers ? { ...r.input, answers } : r.input,
        ...(optionId === 'always' && { updatedPermissions: r.permission_suggestions.filter(x => x.type === 'addRules') }) })
    },
    close: () => proc.kill(),
  }
}
