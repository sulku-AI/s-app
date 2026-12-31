import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Marked } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/common'
import { ArrowUp, Check, ChevronDown, ChevronRight, CircleAlert, CornerDownRight, Gauge, Hand, Lightbulb, Play, Square, Zap, ClipboardList, PencilLine, Sparkles, Layers } from 'lucide-react'
import { Detail, Logo, Menu, brand, describe, kindInfo, summarize } from './kit.jsx'

export const MODES = {
  default: ['İzin iste', 'Değişiklik ve komutlardan önce sorar', Hand], acceptEdits: ['Düzenlemeye izin ver', 'Dosyaları sormadan düzenler, komutları sorar', PencilLine],
  auto: ['Otomatik', 'Yalnızca riskli işlerde sorar', Zap], plan: ['Önce planla', 'Değişiklik yapmadan plan çıkarır', ClipboardList],
}
const PAGE = 120, LONG = 6000
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const md = new Marked({ gfm: true, breaks: true, renderer: {
  code({ text, lang }) {
    const l = (lang || '').split(/\s/)[0], known = l && hljs.getLanguage(l)
    return `<div class="code"><div><span>${esc(l || 'metin')}</span><button type="button" data-copy>Kopyala</button></div><pre><code>${known ? hljs.highlight(text, { language: l }).value : esc(text)}</code></pre></div>`
  } } })

const Markdown = memo(({ text }) => {
  const html = useMemo(() => DOMPurify.sanitize(md.parse(text), { FORBID_TAGS: ['style', 'form', 'input'], FORBID_ATTR: ['style'] }), [text])
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} onClick={async e => {
    const a = e.target.closest('a'), c = e.target.closest('[data-copy]')
    if (a) { e.preventDefault(); window.open(a.href) }
    if (c) { await navigator.clipboard.writeText(c.closest('.code').querySelector('code').textContent); c.textContent = 'Kopyalandı'; setTimeout(() => { c.textContent = 'Kopyala' }, 1500) }
  }} />
})

function Clip({ text, render }) {
  const [open, setOpen] = useState(false)
  if (text.length <= LONG || open) return render(text)
  return <>{render(text.slice(0, LONG) + '…')}<button className="link" onClick={() => setOpen(true)}>Tümünü göster ({Math.round(text.length / 1000)} bin karakter)</button></>
}

const Tool = memo(({ t }) => {
  if (t.kind === 'thought') return <details className="step"><summary><Lightbulb size={15} /><span>Düşündü</span></summary><div className="pre dim">{t.text}</div></details>
  const d = describe(t), { icon: Icon } = kindInfo(t)
  return <details className={'step ' + t.status}><summary title={d.path || d.detail}><Icon size={15} /><span>{d.text}</span><em className="cut">{d.detail}</em>{t.status === 'error' && <small className="err">Hata</small>}</summary>
    <Detail t={t} />{t.output && <pre className="out">{t.output}</pre>}</details>
})

// Art arda gelen araç adımları tek satırda özetlenir
const Steps = memo(({ items, busy }) => {
  const tools = items.filter(i => i.kind === 'tool'), run = busy && tools.findLast(t => t.status === 'running'), bad = tools.filter(t => t.status === 'error').length
  if (tools.length === 1 && items.length === 1) return <Tool t={items[0]} />
  return <details className="steps"><summary><ChevronRight size={15} className="chev" /><span className={run ? 'shine' : ''}>{run ? `${kindInfo(run).now}: ${describe(run).detail || ''}`.replace(/: $/, '') : tools.length ? summarize(tools.filter(t => t.status !== 'running')) || 'Onayını bekliyor' : 'Düşündü'}</span>{bad > 0 && <small className="err">{bad} hata</small>}</summary>
    <div>{items.map(t => <Tool key={t.id} t={t} />)}</div></details>
}, (a, b) => a.busy === b.busy && a.items.length === b.items.length && a.items.every((x, i) => x === b.items[i]))

const Item = memo(({ it, app, thread, last }) => {
  if (it.kind === 'user') return it.from
    ? <div className="brief"><small><CornerDownRight size={14} />{it.from === 'gemini' ? 'Gemini\'nin verdiği görev' : 'Koordinatörün verdiği görev'}{it.who && ` · ${it.who}`}</small><Clip text={it.text} render={t => <div className="pre">{t}</div>} /></div>
    : <div className={'user' + (it.who ? ' peer' : '')}>{it.who && <small>{it.who}</small>}<Clip text={it.text} render={t => <div className="pre">{t}</div>} /></div>
  if (it.kind === 'assistant') return <div className="assistant"><Clip text={it.text} render={t => <Markdown text={t} />} /></div>
  if (it.kind === 'report') {
    const [head, ...rest] = it.text.split('\n'), title = head.match(/"(.*)" \(/)?.[1] || 'Thread', ok = / bitti\.$/.test(head)
    return <details className="report"><summary><i className={'badge ' + (ok ? 'ok' : 'bad')}>{ok ? <Check size={13} /> : <CircleAlert size={13} />}</i><span className="grow"><b>{title}</b><small>{ok ? 'Bitti, raporunu gönderdi' : 'Tamamlanamadı'}</small></span>
      <button onClick={e => { e.preventDefault(); app.open(it.threadId) }}>Aç</button></summary><Markdown text={rest.join('\n').trim()} /></details>
  }
  if (it.kind === 'note') {
    const t = it.threadId && app.state.threads.find(t => t.id === it.threadId)
    return it.threadId ? <button className="tcard" onClick={() => app.open(it.threadId)}><Logo kind={brand(app.state.accounts.find(a => a.id === t?.accountId))} size={18} /><span className="grow"><b className="cut">{it.text.replace('Thread başladı: ', '')}</b><small>{STATUS(t)}</small></span><Dot t={t} /><ChevronRight size={16} /></button>
      : <div className="note">{it.text}</div>
  }
  if (it.kind === 'suggest') return <div className="card"><div className="row"><b className="grow">Önerilen thread'ler</b>
    {it.threads.filter(s => !s.started).length > 1 && <button onClick={async () => { for (const [i] of it.threads.entries()) await app.call('startSuggested', thread.id, it.id, i) }}>Hepsini başlat</button>}</div>
    {it.threads.map((s, i) => <div className="row sug" key={i}><span className="grow"><b>{s.title}</b><small className="two">{s.brief}</small></span>
      {s.started ? <small className="ok">Başladı</small> : <button className="tint" aria-label={`${s.title} thread'ini başlat`} onClick={() => app.call('startSuggested', thread.id, it.id, i)}><Play size={13} />Başlat</button>}</div>)}</div>
  if (it.kind === 'error') return <div className="card error"><div className="row top"><CircleAlert size={18} /><div className="grow"><b>{it.limit ? 'Bu hesabın limiti doldu' : 'Bir sorun çıktı'}</b><div className="pre dim">{it.text}</div></div></div>
    {last && <div className="row wrap">{!it.limit && <button className="primary" onClick={() => app.call('send', thread.id, 'Kaldığın yerden devam et.')}>Yeniden dene</button>}
      {app.state.accounts.filter(a => a.id !== thread.accountId).map(a => <button key={a.id} onClick={async () => { if (await app.call('setAgent', thread.id, { accountId: a.id }) !== false) app.call('send', thread.id, 'Kaldığın yerden devam et.') }}><Logo kind={brand(a)} size={14} />{a.name} ile devam et</button>)}</div>}</div>
  return null
}, (a, b) => a.it === b.it && a.last === b.last && a.thread.accountId === b.thread.accountId && (a.it.kind !== 'note' || a.app.state === b.app.state))

const remote = t => { const r = t?.remote?.find(r => r.status !== 'idle'); return r && `${r.who}: ${r.status === 'waiting' ? 'onay bekliyor' : 'çalışıyor'}` }
export const STATUS = t => !t ? 'Arşivde' : { waiting: 'Seni bekliyor', running: 'Çalışıyor', error: 'Hata verdi', stopped: 'Durduruldu' }[t.status] || remote(t) || (t.unread ? 'İncelemeye hazır' : 'Tamam')
export function Dot({ t }) {
  const k = !t ? '' : t.status === 'waiting' ? 'waiting' : t.status === 'running' || t.remote?.some(r => r.status === 'running') ? 'running' : t.status === 'error' ? 'error' : t.unread ? 'unread' : ''
  return k ? <i className={'dot ' + k} title={STATUS(t)} /> : null
}

function Permission({ p, thread, app }) {
  const [ans, setAns] = useState({}), a = app.state.accounts.find(a => a.id === thread.accountId)
  if (p.questions) return <div className="card ask">{p.questions.map(q => <fieldset key={q.question}><legend>{q.question}</legend>
    {q.options.map(o => <label key={o.label} className="opt"><input type={q.multiSelect ? 'checkbox' : 'radio'} name={q.question} onChange={e => setAns(a => ({ ...a, [q.question]: q.multiSelect ? (e.target.checked ? [...(a[q.question] || []), o.label] : a[q.question].filter(x => x !== o.label)) : o.label }))} /><span><b>{o.label}</b><small>{o.description}</small></span></label>)}
    <input className="text" placeholder="Başka bir yanıt yaz" onChange={e => setAns(a => ({ ...a, [q.question]: e.target.value }))} /></fieldset>)}
    <div className="row end"><button onClick={() => app.call('answer', thread.id, p.id, 'deny')}>Geç</button>
      <button className="primary" disabled={p.questions.some(q => !ans[q.question]?.length)} onClick={() => app.call('answer', thread.id, p.id, 'allow', Object.fromEntries(Object.entries(ans).map(([k, v]) => [k, [v].flat().join(', ')])))}>Yanıtla</button></div></div>
  const t = { name: p.tool, input: p.input, title: p.title }, d = describe(t), { icon: Icon, want } = kindInfo(t)
  return <div className="card ask"><div className="row top"><i className="badge"><Icon size={15} /></i><div className="grow"><b>{a?.name || 'Ajan'} {want}</b>{(d.path || (!p.input?.command && !p.input?.CommandLine)) && <div className="dim path">{(d.path || d.detail || p.title || p.tool)?.replace(app.state.home, '~')}</div>}</div></div>
    <Detail t={t} />
    <div className="row end">{[...p.options].reverse().map(o => <button key={o.id} className={o.id === 'allow' || o.kind === 'allow_once' ? 'primary' : ''} onClick={() => app.call('answer', thread.id, p.id, o.id)}>{o.name}</button>)}</div></div>
}

const EFFORTS = { none: 'Kapalı', minimal: 'En az', low: 'Düşük', medium: 'Orta', high: 'Yüksek', xhigh: 'Çok yüksek', max: 'En yüksek' }
const Pick = ({ a, name, effort, note, why }) => <><Logo kind={brand(a)} size={18} /><span className="grow"><b>{name}</b><small>{[a?.name, effort && `${EFFORTS[effort] || effort} effort`, note].filter(Boolean).join(' · ')}</small>{why && <span>{why}</span>}</span></>
const ASK = '@S model seçimi bekleyen işlere bak ve modellerini seç.'
// Gemini iki öneri sundu ya da henüz sorulmadı: bekleyen mesaj seçimle birlikte gider
function Choice({ app, thread }) {
  const [busy, setBusy] = useState(false), { options } = thread.routing
  const go = async i => { setBusy(true); await app.call('chooseRoute', thread.id, i); setBusy(false) }
  if (!options) return <div className="card ask"><div className="row top"><Logo kind="gemini" size={18} /><div className="grow"><b>Modeli Gemini seçecek</b><div className="dim">Gemini uygulaması S'i dinliyorsa soruyu kendisi alır. Dinlemiyorsa mesajı kopyalayıp Gemini'ye yapıştır.</div></div></div>
    <div className="row end"><button disabled={busy} onClick={() => go()}>Beklemeden gönder</button><button className="primary" onClick={async () => { await navigator.clipboard.writeText(ASK); app.toast('Kopyalandı. Gemini\'ye yapıştırıp gönder.'); window.s.gemini() }}>Kopyala ve Gemini'yi aç</button></div></div>
  return <div className="card ask"><b>Bu işi hangisi yapsın?</b><div className="picks">{options.map((o, i) => <button key={i} disabled={busy} onClick={() => go(i)}>
    <Pick a={app.state.accounts.find(a => a.id === o.accountId)} name={o.name} effort={o.effort} note={o.used != null && `limitin %${100 - o.used} kadarı duruyor`} why={o.why} /></button>)}</div></div>
}
function Offer({ app, project }) {
  const o = project.offer, answer = yes => app.call('answerOffer', project.id, yes)
  return <div className="card ask"><div className="row top"><Logo kind={brand(app.state.accounts.find(a => a.id === o.accountId))} size={18} /><div className="grow"><b>{o.work} işlerini {o.to} yapsın mı?</b>
    <div className="dim">{o.from} limitinin %{o.used} kadarı gitti, orada %{o.free} duruyor. {o.why}</div></div></div>
    <div className="row end"><button onClick={() => answer(false)}>Şimdi değil</button><button className="primary" onClick={() => answer(true)}>Bundan sonra böyle yap</button></div></div>
}

const fresh = new Set()
export function AgentPicker({ app, value, onChange }) {
  const { accounts, models, usage } = app.state, list = models[value.accountId], acc = accounts.find(a => a.id === value.accountId)
  const [loading, setLoading] = useState(false), [q, setQ] = useState('')
  // Liste her açılışta bir kez tazelenir: CLI güncellenince yeni modeller görünsün
  const load = async id => { if (fresh.has(id) || loading) return; fresh.add(id); setLoading(true); if (await app.call('loadModels', id) === false) fresh.delete(id); setLoading(false) }
  const left = a => { const m = Math.max(...(usage[a.id]?.rows || []).filter(r => r.used != null && !r.text && !r.label.startsWith('Claude/GPT')).map(r => r.used)); return Number.isFinite(m) ? `%${100 - m} kaldı` : '' }
  const cur = list?.find(m => value.model ? m.id === value.model : m.id === 'default' || m.current)
  // Eski sürümün kaydettiği listede effort bilgisi yok: bir kez tazele
  useEffect(() => { if (list && !list.some(m => m.efforts)) load(value.accountId) }, [value.accountId])
  const name = list?.find(m => m.id === value.model)?.name || value.model || 'Varsayılan', ask = !!value.route
  return <><Menu title="Hesap ve model" onOpen={() => load(value.accountId)} label={<>{ask ? <Sparkles size={15} /> : <Logo kind={brand(acc)} size={15} />}<span className="cut">{ask ? 'Otomatik' : <>{acc?.name || 'Hesap seç'} <span className="dim">{name.replace(/ \(recommended\)/i, '')}</span></>}</span><ChevronDown size={14} /></>}>{close => <>
    {(ask || (app.state.settings.gemini && value.id)) && <button type="button" aria-pressed={ask} onClick={() => { onChange({ route: 'ask' }); close() }}><Sparkles size={16} /><span className="grow wrap">Otomatik<small>Sonraki mesajın modelini ve effort'unu Gemini uygulaması seçer</small></span>{ask && <Check size={15} />}</button>}
    <h5>Hesap</h5>{accounts.map(a => <button type="button" key={a.id} aria-pressed={!ask && a.id === value.accountId} onClick={() => { if (ask || a.id !== value.accountId) { onChange({ accountId: a.id, model: null, effort: null }); load(a.id) } }}><Logo kind={brand(a)} /><span className="grow cut">{a.name}</span><small>{left(a)}</small>{!ask && a.id === value.accountId && <Check size={15} />}</button>)}
    <h5>Model</h5>{list?.length > 14 && <input className="text" type="search" placeholder="Model ara" aria-label="Model ara" value={q} onChange={e => setQ(e.target.value)} />}
    <div className="models">{[{ id: null, name: 'Varsayılan' }, ...(list || [])].filter(m => m.id !== 'default' && (!q || m.name.toLowerCase().includes(q.toLowerCase()))).map(m => <button type="button" key={m.id} aria-pressed={!ask && m.id === (value.model || null)} onClick={() => { onChange({ model: m.id, ...(!m.efforts?.includes(value.effort) && { effort: null }) }); close() }}><span className="grow cut">{m.name}</span>{!ask && m.id === (value.model || null) && <Check size={15} />}</button>)}
      {loading && !list && <p className="dim">Modeller yükleniyor…</p>}</div></>}</Menu>
    {!ask && cur?.efforts?.length > 0 && <Menu className="effort" title="Effort: modelin ne kadar düşüneceği" label={<><Gauge size={15} /><span>{EFFORTS[value.effort] || value.effort || 'Effort'}</span><ChevronDown size={14} /></>}>{close => <><h5>Effort</h5>{[null, ...cur.efforts].map(e => <button type="button" key={e} aria-pressed={e === (value.effort || null)} onClick={() => { onChange({ effort: e }); close() }}><span className="grow">{e ? EFFORTS[e] || e : 'Varsayılan'}{!e && cur.def && <small>{EFFORTS[cur.def] || cur.def}</small>}</span>{e === (value.effort || null) && <Check size={15} />}</button>)}<p className="dim">Yüksek düzey daha çok düşünür, limiti daha hızlı harcar.</p></>}</Menu>}</>
}

const drafts = new Map()
export function Composer({ id, hint, autoFocus = true, busy, onSend, onStop, children }) {
  const [text, setText] = useState(drafts.get(id) || ''), ref = useRef()
  useLayoutEffect(() => { drafts.set(id, text); const e = ref.current; e.style.height = 'auto'; e.style.height = Math.min(e.scrollHeight, 280) + 'px'; e.style.overflowY = e.scrollHeight > 280 ? 'auto' : '' }, [text])
  useEffect(() => { if (autoFocus) ref.current.focus() }, [])
  const send = async () => { const t = text.trim(); if (!t) return; setText(''); if (await onSend(t) === false) setText(t) }
  return <div className="composer" onClick={e => e.target === e.currentTarget && ref.current.focus()}>
    <textarea ref={ref} rows={1} value={text} placeholder={hint} aria-label="Mesaj" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
    <div className="row">{children}
      {busy && <button className="round stop" aria-label="Durdur" title="Durdur" onClick={onStop}><Square size={12} fill="currentColor" /></button>}
      {(!busy || text.trim()) && <button className="round send" aria-label="Gönder" title={busy ? 'Sıraya ekle' : 'Gönder'} disabled={!text.trim()} onClick={send}><ArrowUp size={18} strokeWidth={2.4} /></button>}</div></div>
}

const SOURCES = { 'claude-code': 'claude', 'claude-web': 'claude', antigravity: 'agy', gemini: 'gemini' }
function Speaker({ it, app, thread }) {
  const a = app.state.accounts.find(a => a.name === it.by), model = it.model && app.state.models[a?.id]?.find(m => m.id === it.model)?.name
  const kind = it.brand || brand(a) || SOURCES[thread.source]
  return <div className="speaker"><Logo kind={kind} size={18} /><b>{it.by || { claude: 'Claude', agy: 'Antigravity', gemini: 'Gemini' }[kind] || 'Ajan'}</b>{it.who && <small>{it.who}</small>}{model && <small>{model}</small>}</div>
}

export function Chat({ app, thread, items, live, hint, empty }) {
  const [shown, setShown] = useState(PAGE), [far, setFar] = useState(false)
  const box = useRef(), stick = useRef(true)
  const draft = useDeferredValue(live), pending = app.state.pending[thread.id] || [], busy = thread.status === 'running', others = thread.remote || [], project = app.state.projects.find(p => p.id === thread.projectId)
  const blocks = useMemo(() => {
    const out = []; let agent = false, who
    for (const it of items?.slice(-shown) || []) {
      const step = it.kind === 'tool' || it.kind === 'thought', mine = step || it.kind === 'assistant'
      if (mine && (!agent || who !== it.who)) out.push({ id: it.id + '-by', speaker: it })
      if (mine || ['user', 'report'].includes(it.kind)) { agent = mine; who = it.who }
      if (step && out.at(-1)?.steps) out.at(-1).steps.push(it); else out.push(step ? { id: it.id, steps: [it] } : { id: it.id, it })
    }
    return out
  }, [items, shown])
  const down = () => { box.current.scrollTop = box.current.scrollHeight }
  useLayoutEffect(() => { if (stick.current) down() }, [items, draft, pending.length, thread.queue?.length, others.length, thread.routing, project?.offer])
  const api = app.state.accounts.find(a => a.id === thread.accountId)?.provider === 'api', [mode, , ModeIcon] = MODES[thread.mode] || MODES.default
  const running = blocks.at(-1)?.steps?.some(s => s.status === 'running')
  return <div className="chat">
    <div className="scroll" ref={box} onScroll={e => { const b = e.target, d = b.scrollHeight - b.scrollTop - b.clientHeight; stick.current = d < 80; setFar(d > 500) }}><div className="col">
      {items && !items.length && !busy && <div className="empty">{empty}</div>}
      {items?.length > shown && <button className="link" onClick={() => { stick.current = false; setShown(shown + PAGE * 3) }}>Önceki {items.length - shown} adımı göster</button>}
      {blocks.map((b, i) => b.speaker ? <Speaker key={b.id} it={b.speaker} app={app} thread={thread} /> : b.steps ? <Steps key={b.id} items={b.steps} busy={busy && i === blocks.length - 1} /> : <Item key={b.id} it={b.it} app={app} thread={thread} last={i === blocks.length - 1} />)}
      {draft?.text && (draft.kind === 'assistant' ? <div className="assistant"><Markdown text={draft.text} /></div> : <div className="pre dim thinking">{draft.text.slice(-400)}</div>)}
      {pending.map(p => <Permission key={p.id} p={p} thread={thread} app={app} />)}
      {busy && !running && !draft?.text && <div className="shine">Çalışıyor…</div>}
      {others.filter(r => r.status !== 'idle').map((r, i) => <div className={r.status === 'running' ? 'shine' : 'dim'} key={i}>{r.who} · {r.agent || 'Ajan'} {r.status === 'running' ? 'çalışıyor…' : 'için onay bekleniyor'}</div>)}
      {others.flatMap(r => r.queue.map((q, i) => <div className="user peer queued" key={r.who + i}><small>{r.who} · sırada</small><div className="pre">{q}</div></div>))}
      {thread.queue?.filter(m => m.kind === 'user').map((m, i) => <div className="user queued" key={i}><small>Sırada</small><div className="pre">{m.text.slice(0, 500)}</div></div>)}
      {thread.routing && <Choice app={app} thread={thread} />}
      {project?.offer && <Offer app={app} project={project} />}
    </div></div>
    <div className="col dock">{far && <button className="jump" aria-label="En alta in" onClick={down}><ChevronDown size={18} /></button>}
      <Composer key={thread.id} id={thread.id} hint={hint} busy={busy || thread.status === 'waiting'} onSend={t => { stick.current = true; return app.call('send', thread.id, t) }} onStop={() => app.call('stop', thread.id)}>
        <Menu title="İzin düzeyi" label={<><ModeIcon size={15} /><span>{mode}</span><ChevronDown size={14} /></>}>{close => Object.entries(MODES).filter(([k]) => !api || k === 'default' || k === 'plan').map(([k, [n, d, I]]) => <button type="button" key={k} aria-pressed={k === thread.mode} onClick={() => { app.call('setAgent', thread.id, { mode: k }); close() }}><I size={16} /><span className="grow">{n}<small>{d}</small></span>{k === thread.mode && <Check size={15} />}</button>)}</Menu>
        <button type="button" className={'chip' + (thread.ultra ? ' on' : '')} aria-pressed={!!thread.ultra} title="Ultracode: işi aşamalara böler, paralel yardımcılar kullanır ve sonucu ayrıca doğrulatır. Her modelle çalışır, limiti daha hızlı harcar." onClick={() => app.call('setAgent', thread.id, { ultra: !thread.ultra })}><Layers size={15} /><span>Ultracode</span></button>
        <span className="grow" /><AgentPicker app={app} value={thread} onChange={v => app.call('setAgent', thread.id, v)} />
      </Composer></div>
  </div>
}
