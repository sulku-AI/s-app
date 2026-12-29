import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Chat, Dot } from './chat.jsx'
import { Limits } from './limits.jsx'
import { Import, NewProject, Settings, UsageRows } from './dialogs.jsx'

function App() {
  const [state, setState] = useState(null), [items, setItems] = useState({}), [live, setLive] = useState({})
  const [cur, setCur] = useState(localStorage.cur || null), [dialog, setDialog] = useState(null), [msg, setMsg] = useState(null), [pane, setPane] = useState(true)
  const curRef = useRef(cur); curRef.current = cur
  const toast = useCallback((text, error) => setMsg({ text, error }), [])
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), msg.error ? 9000 : 3500); return () => clearTimeout(t) } }, [msg])
  // Hata olursa false döner; arayüz mesajı gösterir
  const call = useCallback(async (...a) => { try { return await window.s.call(...a) ?? null } catch (e) { toast(e.message.replace(/^Error: /, ''), true); return false } }, [])

  useEffect(() => {
    call('state').then(setState)
    return window.s.on(e => {
      if (e.type === 'state') return setState(e.state)
      if (e.type === 'delta') return setLive(l => { const o = l[e.threadId]; return { ...l, [e.threadId]: { kind: e.kind, text: (o?.kind === e.kind ? o.text : '') + e.text } } })
      if (e.type === 'item') {
        setLive(l => l[e.threadId] ? { ...l, [e.threadId]: null } : l)
        setItems(m => { const a = m[e.threadId]; if (!a) return m; const i = a.findIndex(x => x.id === e.item.id); return { ...m, [e.threadId]: i < 0 ? [...a, e.item] : a.with(i, e.item) } })
      }
    })
  }, [])
  const thread = state?.threads.find(t => t.id === cur && !t.archived)
  useEffect(() => { if (cur) { localStorage.cur = cur; if (thread) call('items', cur).then(l => l && setItems(m => ({ ...m, [cur]: l }))) } }, [cur, !!thread])
  // Uygulamaya dönünce 5 dakikadan eski limitleri tazele
  const usage = useRef(); usage.current = state?.usage
  useEffect(() => {
    let last = Date.now()
    const f = () => { if (Date.now() - Math.max(last, ...Object.values(usage.current || {}).map(u => u.at || 0)) > 300_000) { last = Date.now(); call('refreshUsage') } }
    addEventListener('focus', f); return () => removeEventListener('focus', f)
  }, [])
  // Açık olan thread okunmuş sayılır
  useEffect(() => { if (thread?.unread && document.hasFocus()) call('items', cur) }, [thread?.unread])

  const projects = useMemo(() => state?.projects.filter(p => !p.archived) || [], [state])
  if (!state) return null
  const app = { state, projects, call, toast, open: setCur }
  const project = projects.find(p => p.id === thread?.projectId), coord = thread?.role === 'coord'
  const kids = p => state.threads.filter(t => t.projectId === p.id && t.role === 'thread' && !t.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return <div className="app">
    <nav><div className="drag" /><div className="navs">
      <button onClick={() => setDialog('new')}><span className="plus">+</span>Yeni proje</button>
      <button onClick={() => setDialog('import')}><span>⇥</span>Sohbet taşı</button>
      <button onClick={() => setDialog('settings')}><span>⚙</span>Ayarlar</button></div>
      <h4>Projeler</h4>
      <div className="tree">{projects.map(p => { const c = state.threads.find(t => t.id === p.coordId); return <div key={p.id}>
        <button className={'proj' + (cur === p.coordId ? ' on' : '')} onClick={() => setCur(p.coordId)}><span className="cut grow">{p.name}</span><Dot t={c} /></button>
        {(project?.id === p.id ? kids(p) : kids(p).filter(t => t.status === 'waiting' || t.status === 'running' || t.unread)).slice(0, 40).map(t => <button key={t.id} className={'thr' + (cur === t.id ? ' on' : '')} onClick={() => setCur(t.id)}><span className="cut grow">{t.title}</span><Dot t={t} /></button>)}</div> })}</div>
      <details className="foot" open><summary>Kullanım</summary>{state.accounts.map(a => <div key={a.id}><b>{a.name}</b><UsageRows u={state.usage[a.id]} /></div>)}</details></nav>
    <main>{!project ? <><div className="drag" /><div className="empty big"><img src="../assets/icon.svg" alt="" width="84" /><h1>{projects.length ? 'Bir proje seç' : 'İlk projeni oluştur'}</h1>
      <p>Koordinatörle konuş, işi thread'ler yapsın.</p><div className="row"><button className="primary" onClick={() => setDialog('new')}>Yeni proje</button><button onClick={() => setDialog('import')}>Sohbet taşı</button></div></div></> : <>
      <header className="drag"><div className="grow cut title">{coord ? <b>{project.name}</b> : <><button className="link" onClick={() => setCur(project.coordId)}>{project.name}</button> / <b>{thread.title}</b></>}</div>
        <Limits app={app} />
        {!coord && <button onClick={() => { call('updateThread', thread.id, { archived: true }); setCur(project.coordId) }}>Arşivle</button>}
        <button aria-pressed={pane} onClick={() => setPane(!pane)}>Genel bakış</button></header>
      <div className="body"><Chat key={thread.id} app={app} thread={thread} items={items[cur]} live={live[cur]} hint={coord ? 'Koordinatöre yaz' : 'Bu thread\'e yaz'} empty={coord ? <><h1>{project.name}</h1><p>Ne yapmak istediğini yaz. Koordinatör işi thread'lere böler ve sonuçları sana getirir.</p></> : 'Bu thread boş. İlk mesajını yaz.'} />
        {pane && <Overview key={project.id} app={app} project={project} threads={kids(project)} />}</div></>}</main>
    {dialog === 'new' && <NewProject app={app} onClose={() => setDialog(null)} />}
    {dialog === 'import' && <Import app={app} projectId={project?.id} onClose={() => setDialog(null)} />}
    {dialog === 'settings' && <Settings app={app} onClose={() => setDialog(null)} />}
    {msg && <div popover="manual" ref={e => e?.showPopover()} key={msg.text} className={'toast' + (msg.error ? ' error' : '')} role="status">{msg.text}</div>}
  </div>
}

function Overview({ app, project, threads }) {
  const [tab, setTab] = useState('o'), [arch, setArch] = useState(false)
  const groups = [['Seni bekliyor', t => t.status === 'waiting' || t.status === 'error'], ['Çalışıyor', t => t.status === 'running'], ['İncelemeye hazır', t => t.unread], ['Diğer', () => true]]
  const left = new Set(threads), save = v => app.call('updateProject', project.id, v)
  return <aside><div className="tabs" role="tablist"><button role="tab" aria-selected={tab === 'o'} onClick={() => setTab('o')}>Genel bakış</button><button role="tab" aria-selected={tab === 'c'} onClick={() => setTab('c')}>Bağlam</button></div>
    {tab === 'o' ? <>
      {groups.map(([n, f]) => { const l = [...left].filter(f); l.forEach(t => left.delete(t)); return !!l.length && <section key={n}><h4>{n} <small>{l.length}</small></h4>{l.map(t => <button key={t.id} className="thr" onClick={() => app.open(t.id)}><Dot t={t} /><span className="grow cut">{t.title}</span><small>{app.state.accounts.find(a => a.id === t.accountId)?.name || 'Kaldırılmış'}</small></button>)}</section> })}
      {!threads.length && <p className="dim">Henüz thread yok.</p>}
      <button onClick={async () => { const t = await app.call('createThread', project.id); if (t) app.open(t.id) }}>+ Yeni thread</button>
    </> : <>
      <h4>Klasör</h4><button className="link path" onClick={() => window.s.reveal(project.path)}>{project.path.replace(app.state.home, '~')}</button>
      <h4>Talimat</h4><textarea rows={5} aria-label="Talimat" defaultValue={project.instructions} placeholder="Her thread bunu görür" onBlur={e => e.target.value !== project.instructions && save({ instructions: e.target.value })} />
      <h4>Hafıza</h4>{project.memory.map((m, i) => <div className="row mem" key={m + i}><span className="grow">{m}</span><button className="icon" aria-label="Hafızadan sil" onClick={() => save({ memory: project.memory.filter((_, j) => j !== i) })}>✕</button></div>)}
      {!project.memory.length && <p className="dim">Koordinatör kalıcı kararları buraya yazar.</p>}
      <h4>Proje</h4>{arch ? <div className="card"><p>Proje listeden kalkar. Dosyaların ve konuşma kayıtların silinmez.</p><div className="row"><button onClick={() => setArch(false)}>Vazgeç</button><button onClick={() => app.call('archiveProject', project.id)}>Listeden kaldır</button></div></div> : <button onClick={() => setArch(true)}>Projeyi arşivle</button>}
    </>}</aside>
}

createRoot(document.getElementById('root')).render(<App />)
