// Ortak küçük parçalar: marka işaretleri, açılır menü, araçların insan dilindeki karşılıkları
import { useRef } from 'react'
import { Bot, FilePen, FileText, Globe, ListTree, Terminal, Wrench } from 'lucide-react'

const MARKS = { // simple-icons (CC0), lobe-icons (MIT)
  nvidia: ['#76b900', 'M8.948 8.798v-1.43a6.7 6.7 0 0 1 .424-.018c3.922-.124 6.493 3.374 6.493 3.374s-2.774 3.851-5.75 3.851c-.398 0-.787-.062-1.158-.185v-4.346c1.528.185 1.837.857 2.747 2.385l2.04-1.714s-1.492-1.952-4-1.952a6.016 6.016 0 0 0-.796.035m0-4.735v2.138l.424-.027c5.45-.185 9.01 4.47 9.01 4.47s-4.08 4.964-8.33 4.964c-.37 0-.733-.035-1.095-.097v1.325c.3.035.61.062.91.062 3.957 0 6.82-2.023 9.593-4.408.459.371 2.34 1.263 2.73 1.652-2.633 2.208-8.772 3.984-12.253 3.984-.335 0-.653-.018-.971-.053v1.864H24V4.063zm0 10.326v1.131c-3.657-.654-4.673-4.46-4.673-4.46s1.758-1.944 4.673-2.262v1.237H8.94c-1.528-.186-2.73 1.245-2.73 1.245s.68 2.412 2.739 3.11M2.456 10.9s2.164-3.197 6.5-3.533V6.201C4.153 6.59 0 10.653 0 10.653s2.35 6.802 8.948 7.42v-1.237c-4.84-.6-6.492-5.936-6.492-5.936z'],
  openrouter: ['#6467f2', 'M16.778 1.844v1.919q-.569-.026-1.138-.032-.708-.008-1.415.037c-1.93.126-4.023.728-6.149 2.237-2.911 2.066-2.731 1.95-4.14 2.75-.396.223-1.342.574-2.185.798-.841.225-1.753.333-1.751.333v4.229s.768.108 1.61.333c.842.224 1.789.575 2.185.799 1.41.798 1.228.683 4.14 2.75 2.126 1.509 4.22 2.11 6.148 2.236.88.058 1.716.041 2.555.005v1.918l7.222-4.168-7.222-4.17v2.176c-.86.038-1.611.065-2.278.021-1.364-.09-2.417-.357-3.979-1.465-2.244-1.593-2.866-2.027-3.68-2.508.889-.518 1.449-.906 3.822-2.59 1.56-1.109 2.614-1.377 3.978-1.466.667-.044 1.418-.017 2.278.02v2.176L24 6.014Z'],
  groq: ['#f55036', 'M12.036 2c-3.853-.035-7 3-7.036 6.781-.035 3.782 3.055 6.872 6.908 6.907h2.42v-2.566h-2.292c-2.407.028-4.38-1.866-4.408-4.23-.029-2.362 1.901-4.298 4.308-4.326h.1c2.407 0 4.358 1.915 4.365 4.278v6.305c0 2.342-1.944 4.25-4.323 4.279a4.375 4.375 0 01-3.033-1.252l-1.851 1.818A7 7 0 0012.029 22h.092c3.803-.056 6.858-3.083 6.879-6.816v-6.5C18.907 4.963 15.817 2 12.036 2z'],
}

export function Logo({ kind, size = 16 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, className: 'logo' }
  if (kind === 'claude') return <svg {...p} stroke="#d97757" strokeWidth="2.2" strokeLinecap="round">{[2.2, 3.4, 2, 3, 2.4, 3.6, 2, 2.8, 2.2, 3.4, 2.6, 3].map((y, i) => <path key={i} d={`M12 10V${y}`} transform={`rotate(${i * 30 + 8} 12 12)`} />)}</svg>
  if (kind === 'gemini') return <svg {...p}><defs><linearGradient id="gm" x1="0" y1=".2" x2="1" y2=".8"><stop stopColor="#8ab6ff" /><stop offset=".55" stopColor="#3d8afe" /><stop offset="1" stopColor="#2f6fe0" /></linearGradient></defs><path fill="url(#gm)" d="M12 1c.9 6.4 4.6 10.1 11 11-6.4.9-10.1 4.6-11 11-.9-6.4-4.6-10.1-11-11 6.4-.9 10.1-4.6 11-11Z" /></svg>
  if (kind === 'agy') return <svg {...p}><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="24" gradientUnits="userSpaceOnUse"><stop offset=".15" stopColor="#f0a030" /><stop offset=".42" stopColor="#61b881" /><stop offset=".85" stopColor="#3d8afe" /></linearGradient></defs><path fill="none" stroke="url(#ag)" strokeWidth="4.6" strokeLinecap="round" d="M3.4 19.500C8.200 17.500 8 5 12 5s3.800 12.500 8.600 14.500" /></svg>
  if (MARKS[kind]) return <svg {...p} fill={MARKS[kind][0]}><path fillRule="evenodd" d={MARKS[kind][1]} /></svg>
  return <svg {...p} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></svg>
}

export const brand = a => a?.api || a?.provider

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
