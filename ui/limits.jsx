// Üst çubuktaki limit hapları: üyeliklerde 5 saatlik ve haftalık kullanım, API anahtarlarında istek sayısı
import { Logo, brand } from './kit.jsx'
const when = r => r?.reset ? `, yenilenme ${new Date(r.reset).toLocaleString('tr-TR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''

const Meter = ({ label, long, r }) => <span className="meter" title={r && `${long}: ${r.text || `%${r.used}`} kullanıldı${when(r)}`}>
  <span aria-hidden="true">{label}</span><i aria-hidden="true"><b className={r?.used >= 85 ? 'hot' : ''} style={{ width: `${r?.used ?? 0}%` }} /></i>
  <em aria-label={`${long} kullanım`}>{r ? r.text || `%${r.used}` : '–'}</em></span>

const Pair = ({ rows, group = '' }) => <><Meter label="5s" long="5 saatlik" r={rows?.find(r => r.label === `${group}5 saat`)} /><Meter label="7g" long="Haftalık" r={rows?.find(r => r.label === (group ? `${group}hafta` : 'Hafta'))} /></>

// API anahtarları: sağlayıcının bildirdiği ya da S'in saydığı satırlar
const Api = ({ rows }) => rows?.length ? rows.map(r => r.used == null ? <span className="meter" key={r.label} title={r.title}><span>{r.short || r.label}</span>{r.text && <em>{r.text}</em>}</span>
  : <Meter key={r.label} label={r.short || r.label} long={r.label} r={r} />) : <span className="meter" title="Kalan limit bilinmiyor">API</span>

export function Limits({ app }) {
  const list = app.state.accounts
  return <div className={'limits' + (list.filter(a => a.api !== 'gemini').length > 2 ? ' many' : '')}>{list.map(a => {
    const rows = app.state.usage[a.id]?.rows, agy = a.provider === 'agy'
    return <div className="slot" key={a.id}><div className={'island ' + brand(a)} role="group" aria-label={`${a.name} limitleri`} tabIndex={agy ? 0 : undefined}>
      <div className="line"><Logo kind={brand(a)} size={15} />{list.filter(x => brand(x) === brand(a)).length > 1 && <span className="who cut">{a.name}</span>}{a.api ? <Api rows={rows} /> : <Pair rows={rows} group={agy ? 'Gemini ' : ''} />}</div>
      {agy && <div className="more"><div><div className="tag">Claude ve GPT</div><div className="line"><Pair rows={rows} group="Claude/GPT " /></div></div></div>}
    </div></div>
  })}</div>
}
