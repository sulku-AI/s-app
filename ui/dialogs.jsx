import { useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { AgentPicker } from './chat.jsx'
import { Logo, brand } from './kit.jsx'

export function Dialog({ title, onClose, wide, children }) {
  const ref = useRef()
  useEffect(() => { ref.current.showModal(); (ref.current.querySelector('.field input') || ref.current).focus() }, [])
  return <dialog ref={ref} tabIndex={-1} className={wide ? 'wide' : ''} onClose={onClose} aria-label={title}><div className="row"><h2 className="grow">{title}</h2><button className="icon" aria-label="Kapat" onClick={onClose}><X size={18} /></button></div>{children}</dialog>
}
const Field = ({ label, children }) => <label className="field"><span>{label}</span>{children}</label>
const short = (p, home) => p?.replace(home, '~')
const day = s => s ? new Date(s).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

function ProjectFields({ app, v, set }) {
  return <>
    <Field label="Ad"><input className="text" autoFocus value={v.name} onChange={e => set({ ...v, name: e.target.value })} /></Field>
    <Field label="Klasör"><div className="row"><span className="grow path">{v.path ? short(v.path, app.state.home) : 'Seçilmedi'}</span><button type="button" onClick={async () => { const p = await window.s.pick('folder'); if (p) set({ ...v, path: p, name: v.name || p.split(/[\\/]/).pop() }) }}>Klasör seç</button></div></Field></>
}
const blank = app => ({ name: '', path: '', instructions: '', accountId: app.state.accounts[0].id, model: null })

export function NewProject({ app, onClose }) {
  const [v, set] = useState(() => blank(app)), [goal, setGoal] = useState('')
  return <Dialog title="Yeni proje" onClose={onClose}><form onSubmit={async e => {
    e.preventDefault()
    const p = await app.call('createProject', v)
    if (!p) return
    if (goal.trim()) app.call('send', p.coordId, goal)
    app.open(p.coordId); onClose()
  }}>
    <ProjectFields app={app} v={v} set={set} />
    <Field label="Ne üzerinde çalışmak istiyorsun?"><textarea rows={3} value={goal} placeholder="Koordinatör bununla başlar" onChange={e => setGoal(e.target.value)} /></Field>
    <Field label="Proje talimatı (her thread görür)"><textarea rows={2} value={v.instructions} onChange={e => set({ ...v, instructions: e.target.value })} /></Field>
    <Field label="Koordinatör"><div className="row"><AgentPicker app={app} value={v} onChange={x => set({ ...v, ...x })} /></div></Field>
    <div className="row end"><button type="button" onClick={onClose}>Vazgeç</button><button className="primary" disabled={!v.name.trim() || !v.path}>Oluştur</button></div></form></Dialog>
}

const MyName = ({ app }) => <Field label="Adın (ortağın bunu görür)"><input className="text" defaultValue={app.state.settings.myName} onBlur={e => e.target.value.trim() && e.target.value !== app.state.settings.myName && app.call('setMyName', e.target.value)} /></Field>

export function Share({ app, project, onClose }) {
  const [code, setCode] = useState(null), on = app.state.people[project.id], n = app.kids(project).length
  const open = () => app.call('shareProject', project.id).then(c => c && setCode(c))
  useEffect(() => { if (on) open() }, [])
  return <Dialog title="Birlikte çalış" onClose={onClose}><MyName app={app} />
    {!code ? <><p>Katılan kişi bu projenin talimatını, hafızasını ve tüm sohbetlerini görür (koordinatör ve {n} thread). Herkes kendi bilgisayarında, kendi hesabıyla çalışır.</p>
      <p className="dim">Dosyalar paylaşılmaz. Aynı kod üzerinde çalışacaksanız klasör ikinizde de aynı git deposu olsun.</p>
      <div className="row end"><button onClick={onClose}>Vazgeç</button><button className="primary" onClick={open}>Davet kodu oluştur</button></div></>
      : <><Field label="Davet kodu"><code className="path">{code}</code></Field>
        <p className="dim">Kodu bilen herkes projeyi görebilir; yalnızca güvendiğin kişiye gönder. Karşı taraf S'te “Davetle katıl” der. Eşitleme ikinizin de S'i açıkken olur.</p>
        <div className="row end"><button onClick={async () => { await app.call('unshareProject', project.id); app.toast('Paylaşım bu bilgisayarda durdu.'); onClose() }}>Paylaşımı durdur</button>
          <button className="primary" onClick={async () => { await navigator.clipboard.writeText(code); app.toast('Davet kodu kopyalandı.') }}>Kodu kopyala</button></div></>}</Dialog>
}

export function Join({ app, onClose }) {
  const [code, setCode] = useState(''), [dir, setDir] = useState('')
  return <Dialog title="Davetle katıl" onClose={onClose}><form onSubmit={async e => {
    e.preventDefault()
    const p = await app.call('joinProject', { code, path: dir })
    if (p) { app.open(p.coordId); app.toast('Katıldın. Ortağın çevrimiçiyse sohbetler birazdan gelir.'); onClose() }
  }}><Field label="Davet kodu"><input className="text" autoComplete="off" spellCheck={false} value={code} placeholder="S-…" onChange={e => setCode(e.target.value)} /></Field>
    <Field label="Projenin bu bilgisayardaki klasörü"><div className="row"><span className="grow path">{dir ? short(dir, app.state.home) : 'Seçilmedi'}</span><button type="button" onClick={async () => { const p = await window.s.pick('folder'); if (p) setDir(p) }}>Klasör seç</button></div></Field>
    <MyName app={app} />
    <div className="row end"><button type="button" onClick={onClose}>Vazgeç</button><button className="primary" disabled={!code.trim() || !dir}>Katıl</button></div></form></Dialog>
}

const SRC = { 'claude-code': 'Claude Code', 'claude-web': 'Claude', antigravity: 'Antigravity', gemini: 'Gemini' }
export function Import({ app, onClose, projectId }) {
  const [list, setList] = useState(null), [sel, setSel] = useState(new Set()), [q, setQ] = useState(''), [src, setSrc] = useState(''), [busy, setBusy] = useState(false)
  const [target, setTarget] = useState(projectId || app.projects[0]?.id || 'new'), [v, set] = useState(() => blank(app))
  const load = () => app.call('importList').then(l => setList(l || []))
  useEffect(() => { load() }, [])
  const groups = useMemo(() => {
    const f = q.toLocaleLowerCase('tr'), m = new Map()
    for (const c of list || []) if ((!src || c.source === src) && (!f || `${c.title} ${c.project}`.toLocaleLowerCase('tr').includes(f))) m.set(c.project, [...(m.get(c.project) || []), c])
    return [...m].sort((a, b) => (a[0] === 'genel') - (b[0] === 'genel') || a[0].localeCompare(b[0], 'tr'))
  }, [list, q, src])
  const toggle = (ids, on) => setSel(s => { const n = new Set(s); for (const i of ids) on ? n.add(i) : n.delete(i); return n })
  const go = async () => {
    setBusy(true)
    const p = target === 'new' ? await app.call('createProject', v) : { id: target, coordId: app.projects.find(p => p.id === target).coordId }
    const n = p && await app.call('importTake', [...sel], p.id)
    setBusy(false)
    if (typeof n === 'number') { app.toast(`${n} sohbet taşındı.`); app.open(p.coordId); onClose() }
  }
  return <Dialog title="Sohbet taşı" wide onClose={onClose}>
    <p className="dim">Seçtiklerin projeye thread olarak kopyalanır. Asılları yerinde kalır. Proje klasöründe Antigravity ya da Claude Code ile bundan sonra yazdıkların kendiliğinden gelir.</p>
    <div className="row"><input className="text grow" type="search" placeholder="Ara" aria-label="Ara" value={q} onChange={e => setQ(e.target.value)} />
      <select aria-label="Kaynak" value={src} onChange={e => setSrc(e.target.value)}><option value="">Tüm kaynaklar</option>{Object.entries(SRC).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      <button onClick={async () => { const f = await window.s.pick('archive'); if (f) { setList(null); await app.call('addArchive', f); load() } }}>Dışa aktarma ekle</button></div>
    <div className="list">{!list ? <p className="dim">Sohbetler okunuyor…</p> : !groups.length ? <p className="dim">Sohbet bulunamadı.</p> : groups.map(([g, cs]) => <section key={g}>
      <label className="row head"><input type="checkbox" checked={cs.every(c => sel.has(c.id))} onChange={e => toggle(cs.map(c => c.id), e.target.checked)} /><b className="grow">{g}</b><small>{cs.length}</small></label>
      {cs.map(c => <label className="row" key={c.id}><input type="checkbox" checked={sel.has(c.id)} onChange={e => toggle([c.id], e.target.checked)} /><span className="grow cut">{c.title}</span><small>{SRC[c.source]} · {c.count} mesaj · {day(c.end)}</small></label>)}</section>)}</div>
    <Field label="Hedef proje"><select value={target} onChange={e => setTarget(e.target.value)}>{app.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="new">Yeni proje…</option></select></Field>
    {target === 'new' && <ProjectFields app={app} v={v} set={set} />}
    <div className="row end"><button onClick={onClose}>Vazgeç</button><button className="primary" disabled={busy || !sel.size || (target === 'new' && (!v.name.trim() || !v.path))} onClick={go}>{busy ? 'Taşınıyor…' : `${sel.size} sohbeti taşı`}</button></div></Dialog>
}

export function UsageRows({ u }) {
  if (!u) return <small className="dim">Okunuyor…</small>
  return <>{u.error && <small className="err">Okunamadı: {u.error}</small>}{u.rows?.length === 0 && <small className="dim">Bu sağlayıcı kalan limiti bildirmiyor.</small>}
    {u.rows?.map(r => <div className="usage" key={r.label}><span title={r.title}>{r.label}{r.used == null && r.text && `: ${r.text}`}</span>{r.used != null && <><progress max={100} value={r.used} aria-label={r.label} className={r.used >= 90 ? 'hot' : ''} /><small title={r.reset && `Yenilenme: ${new Date(r.reset).toLocaleString('tr-TR')}`}>{r.text || `%${r.used}`}</small></>}</div>)}</>
}

export function Settings({ app, onClose }) {
  const { accounts, settings, usage, apis, autoFolder, home } = app.state
  const [kind, setKind] = useState(''), [name, setName] = useState(''), [key, setKey] = useState(''), [busy, setBusy] = useState(false), [skills, setSkills] = useState([])
  const loadSkills = () => app.call('skills').then(s => setSkills(s || []))
  useEffect(() => { app.call('refreshUsage'); loadSkills() }, [])
  const api = apis[kind]
  const add = async e => {
    e.preventDefault(); setBusy(true)
    const a = await app.call('addAccount', api ? { provider: 'api', api: kind, name, key } : { provider: kind, name })
    setBusy(false)
    if (a) { setKind(''); setName(''); setKey(''); app.toast(`${a.name} eklendi.`) }
  }
  return <Dialog title="Ayarlar" wide onClose={onClose}>
    <h3>Hesaplar ve kullanım</h3>
    {accounts.map(a => <div className={'card ' + brand(a)} key={a.id}><div className="row"><Logo kind={brand(a)} size={20} /><input className="text grow plain" aria-label="Hesap adı" defaultValue={a.name} onBlur={e => e.target.value.trim() && e.target.value !== a.name && app.call('renameAccount', a.id, e.target.value.trim())} />
      <small>{a.email || { claude: 'Bu bilgisayardaki Claude girişi', agy: 'Bu bilgisayardaki Antigravity girişi', api: 'API anahtarı' }[a.provider]}</small>{a.dir && <button onClick={() => app.call('removeAccount', a.id)}>Kaldır</button>}</div><UsageRows u={usage[a.id]} /></div>)}
    <form className="card" onSubmit={add}><div className="row wrap"><select aria-label="Hesap türü" value={kind} onChange={e => setKind(e.target.value)}><option value="">Hesap ekle…</option><option value="claude">Claude üyeliği</option><option value="agy">Antigravity üyeliği (Google AI)</option>{Object.entries(apis).map(([k, x]) => <option key={k} value={k}>{x.name} (API anahtarı)</option>)}</select>
      {kind && <input className="text grow" placeholder="Görünen ad (ör. Antigravity 2)" aria-label="Görünen ad" value={name} onChange={e => setName(e.target.value)} />}
      {api && <input className="text grow" type="password" autoComplete="off" placeholder="API anahtarı" aria-label="API anahtarı" value={key} onChange={e => setKey(e.target.value)} />}
      {kind && <button className="primary" disabled={busy || (api && !key.trim())}>{busy ? (api ? 'Ekleniyor…' : 'Tarayıcıda giriş bekleniyor…') : api ? 'Ekle' : 'Giriş yap'}</button>}</div>
      {kind === 'gemini' && <p className="dim">Google AI Studio anahtarı kullanır ve Antigravity limitinden ayrıdır. Gemini uygulamasındaki üyelik limiti dışarıya açık olmadığı için burada kullanılamaz; anahtar ücretli olabilir.</p>}
      {kind && !api && <p className="dim">Tarayıcıda resmî giriş sayfası açılır. Ekleyeceğin hesabı orada seç.</p>}</form>
    {app.state.geminiCommand && <><h3>Gemini'yi koordinatör yap</h3>
    <div className="card gemini"><div className="row"><Logo kind="gemini" size={20} /><span className="grow">{settings.gemini ? 'Bağlantı açık. Gemini projelerini görebilir ve thread başlatabilir.' : 'Gemini uygulamasında konuşursun, işi S\'teki thread\'ler yapar, rapor aynı sohbete gelir.'}</span>
      <button className={settings.gemini ? '' : 'primary'} onClick={() => app.call('setGemini', !settings.gemini)}>{settings.gemini ? 'Kapat' : 'Bağlantıyı aç'}</button></div>
      {settings.gemini && <><ol className="how"><li>Gemini uygulamasında Local MCP ekleme ekranını aç.</li><li>Ad olarak <b>S</b> yaz, Komut alanına aşağıdakini yapıştır, diğer alanları boş bırak.</li><li>Yeni bir sohbette <b>@S</b> ile başla ya da Task modunu kullan.</li></ol>
        <div className="row"><code className="path grow">{app.state.geminiCommand}</code><button onClick={async () => { await navigator.clipboard.writeText(app.state.geminiCommand); app.toast('Komut kopyalandı.') }}>Kopyala</button></div>
        <p className="dim">Gemini'nin başlattığı işler değişiklikten önce S'te senden izin ister. Gemini'nin okuduğu proje adları, talimatlar, hafıza ve raporlar Google'a gider.</p></>}</div></>}
    <h3>Yedekleme</h3>
    <div className="card"><div className="row"><span className="grow">{settings.backupDir ? <>Her gün: <span className="path">{settings.backupDir.replace(home, '~')}</span>{settings.lastBackup && <small> · Son yedek {new Date(settings.lastBackup).toLocaleString('tr-TR')}</small>}</> : 'Kapalı. Yedekte projeler ve konuşmalar olur; girişler ve anahtarlar olmaz.'}</span>
      {settings.backupDir ? <><button onClick={async () => await app.call('backupNow') && app.toast('Yedek alındı.')}>Şimdi yedekle</button><button onClick={() => app.call('setBackup', null)}>Kapat</button></>
        : <>{autoFolder && <button className="primary" onClick={() => app.call('setBackup', autoFolder)}>Google Drive'a yedekle</button>}<button onClick={async () => { const f = await window.s.pick('folder'); if (f) app.call('setBackup', f) }}>Klasör seç</button></>}</div></div>
    <h3>Skill'ler</h3>
    <div className="card"><div className="row"><span className="grow">{skills.length} skill. Eklentilerin ve MCP sunucuların kendi ayarlarından aynen çalışır.</span><button onClick={async () => { const f = await window.s.pick('folder'); if (f && await app.call('addSkill', f) !== false) { loadSkills(); app.toast('Skill eklendi.') } }}>Skill klasörü ekle</button></div>
      <details><summary>Listele</summary>{skills.map(s => <div className="row" key={s.name} title={s.description}><span className="grow cut">{s.name}</span><small>{s.agents.map(x => x === 'agy' ? 'Antigravity' : 'Claude').join(', ')}</small></div>)}</details></div>
  </Dialog>
}
