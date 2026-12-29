// Üst çubuktaki limit hapları: her Claude/Gemini hesabı için 5 saatlik ve haftalık kullanım
const LOGO = {
  claude: <svg viewBox="0 0 24 24" aria-hidden="true" stroke="#d97757" strokeWidth="2.3" strokeLinecap="round">{[...Array(12)].map((_, i) => <path key={i} d="M12 9V2.4" transform={`rotate(${i * 30} 12 12)`} />)}</svg>,
  agy: <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4b86f0" d="M12 1c.9 6.4 4.6 10.1 11 11-6.4.9-10.1 4.6-11 11-.9-6.4-4.6-10.1-11-11 6.4-.9 10.1-4.6 11-11Z" /></svg>,
}
const when = r => r?.reset ? `, yenilenme ${new Date(r.reset).toLocaleString('tr-TR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''

const Meter = ({ label, long, r }) => <span className="meter" title={r && `${long}: %${r.used} kullanıldı${when(r)}`}>
  <span aria-hidden="true">{label}</span><i aria-hidden="true"><b className={r?.used >= 90 ? 'hot' : r?.used >= 70 ? 'warm' : ''} style={{ width: `${r?.used ?? 0}%` }} /></i>
  <em aria-label={`${long} kullanım`}>{r ? `%${r.used}` : '–'}</em></span>

const Pair = ({ rows, group = '' }) => <><Meter label="5s" long="5 saatlik" r={rows?.find(r => r.label === `${group}5 saat`)} /><Meter label="7g" long="Haftalık" r={rows?.find(r => r.label === (group ? `${group}hafta` : 'Hafta'))} /></>

export function Limits({ app }) {
  const list = app.state.accounts.filter(a => LOGO[a.provider])
  return <div className={'limits' + (list.length > 2 ? ' many' : '')}>{list.map(a => {
    const rows = app.state.usage[a.id]?.rows, agy = a.provider === 'agy'
    return <div className="slot" key={a.id}><div className="island" role="group" aria-label={`${a.name} limitleri`} tabIndex={agy ? 0 : undefined}>
      <div className="line">{LOGO[a.provider]}{list.filter(x => x.provider === a.provider).length > 1 && <span className="who cut">{a.name}</span>}<Pair rows={rows} group={agy ? 'Gemini ' : ''} /></div>
      {agy && <div className="more"><div><div className="tag">Claude ve GPT</div><div className="line"><Pair rows={rows} group="Claude/GPT " /></div></div></div>}
    </div></div>
  })}</div>
}
