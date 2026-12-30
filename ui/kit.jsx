// Ortak küçük parçalar: marka işaretleri, açılır menü, araçların insan dilindeki karşılıkları
import { useRef } from 'react'
import { Bot, FilePen, FileText, Globe, ListTree, Terminal, Wrench } from 'lucide-react'

export function Logo({ kind, size = 16 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, className: 'logo' }
  if (kind === 'claude') return <svg {...p} stroke="#d97757" strokeWidth="2.2" strokeLinecap="round">{[2.2, 3.4, 2, 3, 2.4, 3.6, 2, 2.8, 2.2, 3.4, 2.6, 3].map((y, i) => <path key={i} d={`M12 10V${y}`} transform={`rotate(${i * 30 + 8} 12 12)`} />)}</svg>
  if (kind === 'gemini') return <svg {...p}><defs><linearGradient id="gm" x1="0" y1=".2" x2="1" y2=".8"><stop stopColor="#8ab6ff" /><stop offset=".55" stopColor="#3d8afe" /><stop offset="1" stopColor="#2f6fe0" /></linearGradient></defs><path fill="url(#gm)" d="M12 1c.9 6.4 4.6 10.1 11 11-6.4.9-10.1 4.6-11 11-.9-6.4-4.6-10.1-11-11 6.4-.9 10.1-4.6 11-11Z" /></svg>
  if (kind === 'agy') return <svg {...p}><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="24" gradientUnits="userSpaceOnUse"><stop offset=".15" stopColor="#f0a030" /><stop offset=".42" stopColor="#61b881" /><stop offset=".85" stopColor="#3d8afe" /></linearGradient></defs><path fill="none" stroke="url(#ag)" strokeWidth="4.6" strokeLinecap="round" d="M3.4 19.500C8.200 17.500 8 5 12 5s3.800 12.500 8.600 14.500" /></svg>
  return <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></svg>
}

export const brand = a => a?.api === 'gemini' ? 'gemini' : a?.provider

export function Menu({ label, className = '', title, onOpen, children }) {
  const btn = useRef(), pop = useRef()
  const place = e => {
    if (e.newState !== 'open') return
    const r = btn.current.getBoundingClientRect(), s = pop.current.style, up = r.top > innerHeight / 2
    s.top = up ? 'auto' : `${r.bottom + 6}px`; s.bottom = up ? `${innerHeight - r.top + 6}px` : 'auto'
    s.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.current.offsetWidth - 8))}px`
    onOpen?.()
  }
  return <><button type="button" ref={btn} className={'chip ' + className} title={title} aria-haspopup="true" onClick={() => pop.current.togglePopover({ source: btn.current })}>{label}</button>
    <div popover="auto" ref={pop} className="menu" onToggle={place}>{children(() => pop.current.hidePopover())}</div></>
}

const KINDS = {
  read: { icon: FileText, many: n => `${n} dosyaya baktı`, now: 'Dosyalara bakıyor', want: 'bir dosyayı okumak istiyor', re: /^(read|view|list|ls|glob|grep|find|search_(file|dir|code)|notebookread|cat)/i },
  edit: { icon: FilePen, many: n => `${n} dosya düzenledi`, now: 'Dosya düzenliyor', want: 'bir dosyayı değiştirmek istiyor', re: /^(edit|write|multi_?edit|replace|create_file|notebookedit|patch|apply|delete|move)/i },
  run: { icon: Terminal, many: n => `${n} komut çalıştırdı`, now: 'Komut çalıştırıyor', want: 'bir komut çalıştırmak istiyor', re: /^(bash|run_|exec|shell|command|terminal)/i },
  web: { icon: Globe, many: n => `${n} kez internete baktı`, now: 'İnternete bakıyor', want: 'internete bakmak istiyor', re: /^(web|fetch|browser|search_web|read_url|open_url)/i },
  agent: { icon: Bot, many: n => `${n} yardımcı kullandı`, now: 'Yardımcısıyla çalışıyor', want: 'bir yardımcı ajan başlatmak istiyor', re: /^(task|agent|subagent|invoke_sub)/i },
  own: { icon: ListTree, many: n => `${n} proje adımı`, now: 'Projeyi düzenliyor', want: 'projeyi düzenlemek istiyor', re: /^(start_thread|suggest_threads|message_thread|read_thread|stop_thread|remember|list_threads)$/ },
  other: { icon: Wrench, many: n => `${n} araç kullandı`, now: 'Araç kullanıyor', want: 'bir araç kullanmak istiyor' },
}
const OWN = { list_threads: 'Thread\'lere ve hesaplara baktı', start_thread: 'Thread başlattı', suggest_threads: 'Thread önerdi', message_thread: 'Thread\'e yazdı', read_thread: 'Thread\'i okudu', stop_thread: 'Thread\'i durdurdu', remember: 'Hafızaya yazdı' }

const plain = t => (t.name === 'call_mcp_tool' && t.input?.ToolName || t.name || '').replace(/^mcp__s__/, '')
// Koordinatör araçları önce: "list_threads" dosya listelemek sanılmasın
export const kindOf = t => ['own', 'read', 'edit', 'run', 'web', 'agent'].find(k => KINDS[k].re.test(plain(t))) || 'other'
export const kindInfo = t => KINDS[kindOf(t)]
const file = i => i?.file_path || i?.notebook_path || i?.Path || i?.path || i?.filePath || i?.TargetFile || i?.AbsolutePath
export function describe(t) {
  const n = plain(t), f = file(t.input)
  if (OWN[n]) return { text: OWN[n], detail: t.input?.title || t.input?.Arguments?.title || '' }
  if (f) return { text: { read: 'Okudu', edit: 'Düzenledi' }[kindOf(t)] || n, detail: f.split(/[\\/]/).pop(), path: f }
  return { text: { run: 'Çalıştırdı', web: 'Baktı', read: 'Aradı' }[kindOf(t)] || n.replace(/^mcp__/, '').replaceAll('__', ' › '), detail: t.input?.command || t.input?.CommandLine || t.input?.pattern || t.title || '' }
}
export function summarize(tools) {
  const by = new Map()
  for (const t of tools) { const k = kindOf(t); by.set(k, (by.get(k) || new Set()).add(k === 'read' || k === 'edit' ? file(t.input) || t.id : t.id)) }
  return [...by].map(([k, s]) => KINDS[k].many(s.size)).join(', ')
}

export function Detail({ t }) {
  const i = t.input, cmd = i?.command || i?.CommandLine
  const pairs = i?.edits || (i?.new_string != null || i?.newString != null ? [i] : null)
  const body = i?.content ?? i?.Content
  if (pairs) return pairs.map((e, k) => <Diff key={k} a={e.old_string ?? e.oldString} b={e.new_string ?? e.newString} />)
  if (kindOf(t) === 'edit' && typeof body === 'string') return <Diff b={body} />
  if (cmd) return <pre className="cmd">{cmd}</pre>
  return i && Object.keys(i).length ? <pre>{typeof i === 'string' ? i : JSON.stringify(i, null, 2)}</pre> : null
}
function Diff({ a, b }) {
  const rows = [...(a ? a.split('\n').map(l => ['−', l]) : []), ...(b ? b.replace(/\n$/, '').split('\n').map(l => ['+', l]) : [])]
  return <pre className="diff">{rows.slice(0, 300).map(([s, l], i) => <span key={i} className={s === '+' ? 'add' : 'del'}><i>{s}</i>{l || ' '}</span>)}{rows.length > 300 && <span>… {rows.length - 300} satır daha</span>}</pre>
}
