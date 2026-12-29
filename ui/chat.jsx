import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

export const MODES = { default: 'İzin iste', acceptEdits: 'Düzenlemeleri kabul et', auto: 'Otomatik', plan: 'Plan' }
const PAGE = 120, LONG = 6000

const Markdown = memo(({ text }) => {
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: true }), { FORBID_TAGS: ['style', 'form', 'input'], FORBID_ATTR: ['style'] }), [text])
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} onClick={e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); window.open(a.href) } }} />
})

function Clip({ text, render }) {
  const [open, setOpen] = useState(false)
  if (text.length <= LONG || open) return render(text)
  return <>{render(text.slice(0, LONG) + '…')}<button className="link" onClick={() => setOpen(true)}>Tümünü göster ({Math.round(text.length / 1000)} bin karakter)</button></>
}

const Item = memo(({ it, app, thread, last }) => {
  if (it.kind === 'user') return <div className={'user' + (it.from ? ' from' : '')}>{it.from && <small>Koordinatörün görevi</small>}<Clip text={it.text} render={t => <div className="pre">{t}</div>} /></div>
  if (it.kind === 'assistant') return <div className="assistant"><Clip text={it.text} render={t => <Markdown text={t} />} /></div>
  if (it.kind === 'thought') return <details className="tool"><summary>Düşünme</summary><div className="pre dim">{it.text}</div></details>
  if (it.kind === 'tool') return <details className={'tool ' + it.status}>
    <summary><i className={'dot ' + (it.status === 'running' ? 'running' : it.status === 'error' ? 'error' : '')} /><b>{it.name.replace(/^mcp__s__/, '')}</b> <span>{it.title}</span></summary>
    {it.input && <pre>{typeof it.input === 'string' ? it.input : JSON.stringify(it.input, null, 2)}</pre>}{it.output && <pre>{it.output}</pre>}</details>
  if (it.kind === 'report') {
    const [head, ...rest] = it.text.split('\n')
    return <div className="card"><div className="row"><i className="dot unread" /><span className="grow">{head.replace(/^\[Thread raporu\] /, '').replace(/ \([\w-]{36}\)/, '')}</span><button onClick={() => app.open(it.threadId)}>Thread'i aç</button></div>
      <details><summary>Rapor</summary><Markdown text={rest.join('\n').trim()} /></details></div>
  }
  if (it.kind === 'note') return it.threadId
    ? <button className="card row click" onClick={() => app.open(it.threadId)}><Dot t={app.state.threads.find(t => t.id === it.threadId)} /><span className="grow">{it.text.replace('Thread başladı: ', '')}</span><small>Thread ›</small></button>
    : <div className="note">{it.text}</div>
  if (it.kind === 'suggest') return <div className="card"><div className="row"><b className="grow">Önerilen thread'ler</b>
    {it.threads.some(s => !s.started) && <button onClick={async () => { for (const [i] of it.threads.entries()) await app.call('startSuggested', thread.id, it.id, i) }}>Hepsini başlat</button>}</div>
    {it.threads.map((s, i) => <div className="row" key={i} title={s.brief}><span className="grow">{s.title}</span><button disabled={s.started} aria-label={`${s.title} thread'ini başlat`} onClick={() => app.call('startSuggested', thread.id, it.id, i)}>{s.started ? 'Başladı' : '→'}</button></div>)}</div>
  if (it.kind === 'error') return <div className="card error"><div className="pre">{it.limit ? 'Bu hesabın limiti doldu. ' : ''}{it.text}</div>
    {last && <div className="row wrap">{!it.limit && <button onClick={() => app.call('send', thread.id, 'Kaldığın yerden devam et.')}>Yeniden dene</button>}
      {app.state.accounts.filter(a => a.id !== thread.accountId).map(a => <button key={a.id} onClick={async () => { if (await app.call('setAgent', thread.id, { accountId: a.id }) !== false) app.call('send', thread.id, 'Kaldığın yerden devam et.') }}>{a.name} ile devam et <Left u={app.state.usage[a.id]} /></button>)}</div>}</div>
  return null
}, (a, b) => a.it === b.it && a.last === b.last && a.thread.accountId === b.thread.accountId && (a.it.kind !== 'note' || a.app.state === b.app.state))

const Left = ({ u }) => { const m = Math.max(...(u?.rows || []).filter(r => !r.label.startsWith('Claude/GPT')).map(r => r.used ?? 0)); return m > 0 ? <small>%{100 - m} kaldı</small> : null }

export function Dot({ t }) {
  const k = !t ? '' : t.status === 'waiting' ? 'waiting' : t.status === 'running' ? 'running' : t.status === 'error' ? 'error' : t.unread ? 'unread' : ''
  return <i className={'dot ' + k} title={{ waiting: 'Seni bekliyor', running: 'Çalışıyor', error: 'Hata', unread: 'Yeni' }[k] || ''} />
}

function Permission({ p, thread, app }) {
  const [ans, setAns] = useState({})
  if (p.questions) return <div className="card ask">{p.questions.map(q => <fieldset key={q.question}><legend>{q.question}</legend>
    {q.options.map(o => <label key={o.label} className="row"><input type={q.multiSelect ? 'checkbox' : 'radio'} name={q.question} onChange={e => setAns(a => ({ ...a, [q.question]: q.multiSelect ? (e.target.checked ? [...(a[q.question] || []), o.label] : a[q.question].filter(x => x !== o.label)) : o.label }))} /><span><b>{o.label}</b> <small>{o.description}</small></span></label>)}
    <input className="text" placeholder="Başka bir yanıt" onChange={e => setAns(a => ({ ...a, [q.question]: e.target.value }))} /></fieldset>)}
    <div className="row end"><button onClick={() => app.call('answer', thread.id, p.id, 'deny')}>Geç</button>
      <button className="primary" disabled={p.questions.some(q => !ans[q.question]?.length)} onClick={() => app.call('answer', thread.id, p.id, 'allow', Object.fromEntries(Object.entries(ans).map(([k, v]) => [k, [v].flat().join(', ')])))}>Yanıtla</button></div></div>
  const detail = p.input?.command || p.input?.CommandLine || (p.input && JSON.stringify(p.input, null, 2))
  return <div className="card ask"><div><b>{p.tool}</b> için izin istiyor{p.title && p.title !== p.tool ? `: ${p.title}` : ''}</div>{detail && <pre>{detail}</pre>}
    <div className="row end">{[...p.options].reverse().map(o => <button key={o.id} className={o.id === 'allow' || o.kind === 'allow_once' ? 'primary' : ''} onClick={() => app.call('answer', thread.id, p.id, o.id)}>{o.name}</button>)}</div></div>
}

export function AgentPicker({ app, value, onChange }) {
  const { accounts, models } = app.state, list = models[value.accountId]
  const [loading, setLoading] = useState(false)
  const load = async () => { if (list || loading) return; setLoading(true); await app.call('loadModels', value.accountId); setLoading(false) }
  return <>
    <select aria-label="Hesap" value={value.accountId} onChange={e => onChange({ accountId: e.target.value, model: null })}>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
    <select aria-label="Model" value={value.model || ''} onPointerDown={load} onFocus={load} onChange={e => onChange({ model: e.target.value || null })}>
      <option value="">{loading ? 'Yükleniyor…' : 'Varsayılan model'}</option>
      {value.model && !list?.some(m => m.id === value.model) && <option value={value.model}>{value.model}</option>}
      {list?.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></>
}

const drafts = new Map()
function Composer({ app, thread, hint }) {
  const [text, setText] = useState(drafts.get(thread.id) || '')
  const ref = useRef(), busy = thread.status === 'running' || thread.status === 'waiting'
  const api = app.state.accounts.find(a => a.id === thread.accountId)?.provider === 'api'
  useLayoutEffect(() => { drafts.set(thread.id, text); const e = ref.current; e.style.height = 'auto'; e.style.height = Math.min(e.scrollHeight, 260) + 'px' }, [text])
  useEffect(() => ref.current.focus(), [])
  const send = async () => { const t = text.trim(); if (!t) return; setText(''); if (await app.call('send', thread.id, t) === false) setText(t) }
  return <div className="composer">
    <textarea ref={ref} rows={1} value={text} placeholder={hint} aria-label="Mesaj" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
    <div className="row">
      <select aria-label="İzin düzeyi" value={thread.mode} onChange={e => app.call('setAgent', thread.id, { mode: e.target.value })}>{Object.entries(MODES).filter(([k]) => !api || k === 'default' || k === 'plan').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <span className="grow" />
      <AgentPicker app={app} value={thread} onChange={v => app.call('setAgent', thread.id, v)} />
      {busy && <button className="round stop" aria-label="Durdur" title="Durdur" onClick={() => app.call('stop', thread.id)}>■</button>}
      {(!busy || text.trim()) && <button className="round send" aria-label="Gönder" title={busy ? 'Sıraya ekle' : 'Gönder'} disabled={!text.trim()} onClick={send}>↑</button>}
    </div></div>
}

export function Chat({ app, thread, items, live, hint, empty }) {
  const [shown, setShown] = useState(PAGE)
  const box = useRef(), stick = useRef(true)
  const draft = useDeferredValue(live)
  const pending = app.state.pending[thread.id] || []
  useLayoutEffect(() => { if (stick.current) box.current.scrollTop = box.current.scrollHeight }, [items, draft, pending.length, thread.queue?.length])
  const busy = thread.status === 'running'
  return <div className="chat">
    <div className="scroll" ref={box} onScroll={e => { const b = e.target; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80 }}><div className="col">
      {items && !items.length && !busy && <div className="empty">{empty}</div>}
      {items?.length > shown && <button className="link" onClick={() => { stick.current = false; setShown(shown + PAGE * 3) }}>Önceki {items.length - shown} öğeyi göster</button>}
      {items?.slice(-shown).map((it, i, a) => <Item key={it.id} it={it} app={app} thread={thread} last={i === a.length - 1} />)}
      {draft?.text && (draft.kind === 'assistant' ? <div className="assistant"><Markdown text={draft.text} /></div> : <div className="pre dim">{draft.text.slice(-600)}</div>)}
      {pending.map(p => <Permission key={p.id} p={p} thread={thread} app={app} />)}
      {busy && <div className="working"><i className="dot running" />Çalışıyor…</div>}
      {thread.queue?.filter(m => m.kind === 'user').map((m, i) => <div className="user queued" key={i}><small>Sırada</small><div className="pre">{m.text.slice(0, 500)}</div></div>)}
    </div></div>
    <div className="col"><Composer key={thread.id} app={app} thread={thread} hint={hint} /></div>
  </div>
}
