import './style.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Archive, ArrowDownToLine, ChevronDown, Folder, FolderPlus, House, PanelRight, Plus, Settings as Gear, UserPlus, Users, X } from 'lucide-react'
import { Chat, Composer, Dot, STATUS } from './chat.jsx'
import { Import, Join, NewProject, Settings, Share } from './dialogs.jsx'
import { Logo, Menu, brand } from './kit.jsx'
import { Limits } from './limits.jsx'

function App() {
  const [state, setState] = useState(null), [items, setItems] = useState({}), [live, setLive] = useState({})
  const [cur, setCur] = useState(localStorage.cur || null), [dialog, setDialog] = useState(null), [msg, setMsg] = useState(null), [pane, setPane] = useState(localStorage.pane !== '0')
  const toast = useCallback((text, error) => setMsg({ text, error }), [])
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), msg.error ? 9000 : 3500); return () => clearTimeout(t) } }, [msg])
  // Hata olursa false döner; arayüz mesajı gösterir
  const call = useCallback(async (...a) => { try { return await window.s.call(...a) ?? null } catch (e) { toast(e.message.replace(/^Error: /, ''), true); return false } }, [])

  useEffect(() => {
    call('state').then(setState)
    return window.s.on(e => {
      if (e.type === 'state') return setState(e.state)
      if (e.type === 'delta') return setLive(l => { const o = l[e.threadId]; return { ...l, [e.threadId]: { kind: e.kind, text: (o?.kind === e.kind ? o.text : '') + e.text } } })
      if (e.type === 'clear') return setLive(l => ({ ...l, [e.threadId]: null }))
      if (e.type === 'item' || e.type === 'items') {
        setLive(l => l[e.threadId] ? { ...l, [e.threadId]: null } : l)
        setItems(m => { const a = m[e.threadId]; if (!a) return m; const by = new Map(a.map(x => [x.id, x])); for (const x of e.items || [e.item]) by.set(x.id, x); return { ...m, [e.threadId]: [...by.values()] } })
      }
    })
  }, [])
  const thread = state?.threads.find(t => t.id === cur && !t.archived)
  useEffect(() => { localStorage.cur = cur || ''; if (thread) call('items', cur).then(l => l && setItems(m => ({ ...m, [cur]: l }))) }, [cur, !!thread])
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
  const app = { state, projects, call, toast, open: setCur, dialog: setDialog }
  const project = projects.find(p => p.id === thread?.projectId), coord = thread?.role === 'coord'
  const kids = p => state.threads.filter(t => t.projectId === p.id && t.role === 'thread' && !t.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  app.kids = kids

  return <div className="app">
    <nav><div className="drag" /><div className="navs">
      <button className={project ? '' : 'on'} onClick={() => setCur(null)}><House size={17} />Ana sayfa</button>
      <button onClick={() => setDialog('new')}><FolderPlus size={17} />Yeni proje</button>
      <button onClick={() => setDialog('import')}><ArrowDownToLine size={17} />Sohbet taşı</button>
      <button onClick={() => setDialog('join')}><Users size={17} />Davetle katıl</button></div>
      <h4>Projeler</h4>
      <div className="tree">{projects.map(p => { const c = state.threads.find(t => t.id === p.coordId); return <div key={p.id} className={project?.id === p.id ? 'open' : ''}>
        <button className={'proj' + (cur === p.coordId ? ' on' : '')} onClick={() => setCur(p.coordId)}><Folder size={17} /><span className="cut grow">{p.name}</span><Dot t={c} /></button>
        <div className="kids">{(project?.id === p.id ? kids(p) : kids(p).filter(t => t.status === 'waiting' || t.remote || t.status === 'running' || t.unread)).slice(0, 40).map(t => <button key={t.id} className={'thr' + (cur === t.id ? ' on' : '')} onClick={() => setCur(t.id)}><span className="cut grow">{t.title}</span><Dot t={t} /></button>)}</div></div> })}
        {!projects.length && <p className="dim">Projelerin burada durur.</p>}</div>
      <div className="navs"><button onClick={() => setDialog('settings')}><Gear size={17} />Ayarlar</button></div></nav>
    <main>
      <header className="drag"><div className="grow cut title">{project && (coord ? <b>{project.name}</b> : <><button className="link" onClick={() => setCur(project.coordId)}>{project.name}</button><span className="dim"> / </span><b>{thread.title}</b></>)}</div>
        <Limits app={app} />
        {project && <div className="acts">{!coord && <button className="icon" aria-label="Thread'i arşivle" title="Thread'i arşivle" onClick={() => { call('updateThread', thread.id, { archived: true }); setCur(project.coordId) }}><Archive size={17} /></button>}
          <button className="icon" aria-label="Genel bakış" title="Genel bakış" aria-pressed={pane} onClick={() => { localStorage.pane = pane ? '0' : '1'; setPane(!pane) }}><PanelRight size={17} /></button></div>}</header>
      <div className="body">{!project ? <Home app={app} /> : <>
        <Chat key={thread.id} app={app} thread={thread} items={items[cur]} live={live[cur]} hint={coord ? 'Koordinatöre ne yapmak istediğini yaz' : 'Bu thread\'e yaz'} empty={coord ? <><h1>{project.name}</h1><p>Ne yapmak istediğini yaz. Koordinatör işi thread'lere böler ve sonuçları sana getirir.</p></> : <p>Bu thread boş. İlk mesajını yaz.</p>} />
        {pane && <Overview key={project.id} app={app} project={project} threads={kids(project)} cur={cur} />}</>}</div></main>
    {dialog === 'new' && <NewProject app={app} onClose={() => setDialog(null)} />}
    {dialog === 'import' && <Import app={app} projectId={project?.id} onClose={() => setDialog(null)} />}
    {dialog === 'join' && <Join app={app} onClose={() => setDialog(null)} />}
    {dialog === 'share' && project && <Share app={app} project={project} onClose={() => setDialog(null)} />}
    {dialog === 'settings' && <Settings app={app} onClose={() => setDialog(null)} />}
    {msg && <div popover="manual" ref={e => e?.showPopover()} key={msg.text} className={'toast' + (msg.error ? ' error' : '')} role="status">{msg.text}</div>}
  </div>
}

function Home({ app }) {
  const { projects, state } = app, h = new Date().getHours()
  const time = p => [p.createdAt, ...state.threads.filter(t => t.projectId === p.id).map(t => t.updatedAt)].sort().at(-1)
  const sorted = [...projects].sort((a, b) => time(b).localeCompare(time(a)))
  const [pid, setPid] = useState(null), p = projects.find(x => x.id === pid) || sorted[0]
  return <div className="home"><div className="glow" aria-hidden="true" /><div className="inner">
    <h1>{h < 5 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar'}</h1>
    {p ? <><p className="lead">Bugün ne üzerinde çalışıyoruz?</p>
      <Composer id="home" hint="Yapmak istediğini yaz, koordinatör işe başlasın" onSend={async t => { const r = await app.call('send', p.coordId, t); if (r !== false) app.open(p.coordId); return r }}>
        <Menu title="Proje" label={<><Folder size={15} /><span className="cut">{p.name}</span><ChevronDown size={14} /></>}>{close => sorted.map(x => <button key={x.id} aria-pressed={x.id === p.id} onClick={() => { setPid(x.id); close() }}><Folder size={16} /><span className="grow cut">{x.name}</span></button>)}</Menu><span className="grow" />
      </Composer>
      <div className="projects">{sorted.map(x => { const k = app.kids(x), n = f => k.filter(f).length, wait = n(t => t.status === 'waiting'), run = n(t => t.status === 'running'), fresh = n(t => t.unread)
        return <button key={x.id} onClick={() => app.open(x.coordId)}><b className="cut">{x.name}</b><small className="cut">{x.path.replace(state.home, '~')}</small>
          <span className="stat">{wait > 0 && <span><i className="dot waiting" />{wait} seni bekliyor</span>}{run > 0 && <span><i className="dot running" />{run} çalışıyor</span>}{fresh > 0 && <span><i className="dot unread" />{fresh} hazır</span>}{!wait && !run && !fresh && <span>{k.length ? `${k.length} thread` : 'Henüz thread yok'}</span>}</span></button> })}
        <button className="new" onClick={() => app.dialog('new')}><Plus size={18} />Yeni proje</button></div></>
      : <><p className="lead">Bir klasör seç, ne istediğini yaz. Koordinatör işi böler, thread'ler yapar.</p><div className="row"><button className="primary big" onClick={() => app.dialog('new')}>İlk projeni oluştur</button><button className="big" onClick={() => app.dialog('import')}>Eski sohbetlerini taşı</button></div></>}
  </div></div>
}

function Overview({ app, project, threads, cur }) {
  const [tab, setTab] = useState('o'), [arch, setArch] = useState(false)
  const groups = [['Seni bekliyor', t => t.status === 'waiting' || t.status === 'error'], ['Çalışıyor', t => t.status === 'running' || t.remote?.some(r => r.status === 'running')], ['İncelemeye hazır', t => t.unread], ['Tamamlananlar', () => true]]
  const people = app.state.people[project.id]
  const left = new Set(threads), save = v => app.call('updateProject', project.id, v)
  return <aside><div className="tabs" role="tablist"><button role="tab" aria-selected={tab === 'o'} onClick={() => setTab('o')}>Genel bakış</button><button role="tab" aria-selected={tab === 'c'} onClick={() => setTab('c')}>Bağlam</button></div>
    {tab === 'o' ? <>
      {groups.map(([n, f]) => { const l = [...left].filter(f); l.forEach(t => left.delete(t)); return !!l.length && <section key={n}><h4>{n}<small>{l.length}</small></h4>{l.map(t => { const a = app.state.accounts.find(a => a.id === t.accountId); return <button key={t.id} className={'item' + (t.id === cur ? ' on' : '')} onClick={() => app.open(t.id)}><Logo kind={brand(a)} size={17} /><span className="grow"><b className="cut">{t.title}</b><small>{STATUS(t)}</small></span><Dot t={t} /></button> })}</section> })}
      {people && <section><h4>Birlikte çalışanlar</h4>{people.map((n, i) => <div className="person" key={i}><i className="dot on" /><span className="cut">{n}</span><small>çevrimiçi</small></div>)}{!people.length && <p className="dim">Şu an başka kimse bağlı değil. Yazdıkların bağlanınca gider.</p>}</section>}
      <button className="add" onClick={() => app.dialog('share')}><UserPlus size={16} />{people ? 'Davet ve paylaşım' : 'Birlikte çalış'}</button>
      {!threads.length && <p className="dim">Koordinatör iş başlattıkça thread'ler burada görünür.</p>}
      <button className="add" onClick={async () => { const t = await app.call('createThread', project.id); if (t) app.open(t.id) }}><Plus size={16} />Yeni thread</button>
    </> : <>
      <h4>Klasör</h4><button className="link path" title="Klasörü göster" onClick={() => window.s.reveal(project.path)}>{project.path.replace(app.state.home, '~')}</button>
      <h4>Talimat</h4><textarea rows={5} aria-label="Talimat" defaultValue={project.instructions} placeholder="Her thread bunu görür" onBlur={e => e.target.value !== project.instructions && save({ instructions: e.target.value })} />
      <h4>Hafıza</h4>{project.memory.map((m, i) => <div className="row mem" key={m + i}><span className="grow">{m}</span><button className="icon" aria-label="Hafızadan sil" onClick={() => save({ memory: project.memory.filter((_, j) => j !== i) })}><X size={14} /></button></div>)}
      {!project.memory.length && <p className="dim">Koordinatör kalıcı kararları buraya yazar.</p>}
      {project.rules?.length > 0 && <><h4>İş paylaşımı</h4>{project.rules.map((r, i) => <div className="row mem" key={r.text + i}><span className="grow">{r.text}</span><button className="icon" aria-label="İş paylaşımından sil" onClick={() => save({ rules: project.rules.filter((_, j) => j !== i) })}><X size={14} /></button></div>)}</>}
      <h4>Proje</h4>{arch ? <div className="card"><p>Proje listeden kalkar. Dosyaların ve konuşma kayıtların silinmez.</p><div className="row"><button onClick={() => setArch(false)}>Vazgeç</button><button onClick={() => app.call('archiveProject', project.id)}>Listeden kaldır</button></div></div> : <button onClick={() => setArch(true)}>Projeyi arşivle</button>}
    </>}</aside>
}

createRoot(document.getElementById('root')).render(<App />)
