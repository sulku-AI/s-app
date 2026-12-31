// Model seçimi: işi verenin (Gemini uygulaması ya da koordinatör) önüne konan adaylar, kalan limitler ve iş yükü
const DAY = 86_400_000
const FULL = 98 // bu kullanımdan sonra havuz dolu sayılır

// Google'ın model sayfalarından (31.12.2026). Claude'un açıklamalarını kendi CLI'ı verir
const ABOUT = [
  [/carbon/i, 'uzun ve gözetimsiz iş, derin araştırma ve doğrulama; en çok token harcayan Gemini'],
  [/neon/i, 'karmaşık yazılım işi, çok dosyalı değişiklik, analiz'],
  [/helium/i, 'hızlı ve hafif; gündelik kod, belge, yüksek hacimli iş'],
  [/hydrogen/i, 'hızlı ve hafif; gündelik kod ve belge'],
  [/opus/i, 'karmaşık iş'], [/sonnet/i, 'daha basit işlerde verimli'], [/haiku/i, 'hızlı kısa yanıt'],
]

// Bir modelin harcadığı limit: 5 saatlik ve haftalık satırlardan en dolu olanı belirler
export function pool(a, model, rows, now = Date.now()) {
  const group = a.provider !== 'agy' ? '' : /^gemini/i.test(model || 'gemini') ? 'Gemini ' : 'Claude/GPT '
  const only = /opus/i.test(model) ? 'Hafta (Opus)' : /sonnet/i.test(model) ? 'Hafta (Sonnet)' : null
  const mine = (rows || []).filter(r => r.used != null && (a.provider === 'agy' ? r.label.startsWith(group) : !r.label.includes('(') || r.label === only))
    .map(r => Date.parse(r.reset) < now ? { ...r, used: 0, reset: null } : r)
  const worst = mine.sort((x, y) => y.used - x.used)[0]
  return { key: `${a.id}:${group.trim()}`, used: worst?.used ?? null, reset: worst?.reset ?? null }
}

// Yalnızca üyelikler: API anahtarları para harcayabilir, kendiliğinden seçilmez
export function candidates(accounts, models, usage, now) {
  return accounts.filter(a => a.provider !== 'api').flatMap(a => (models[a.id] || [])
    // Claude'da "opus" gibi kısa adlar hep en yeni sürümdür; eski sürümler aday olmaz
    .filter(m => a.provider === 'claude' ? /^[a-z]+$/.test(m.id) && m.id !== 'default' : !/orchestrator/i.test(m.id))
    .map(m => {
      const p = pool(a, m.id, usage[a.id]?.rows, now)
      return { accountId: a.id, account: a.name, model: m.id, name: m.name, efforts: m.efforts || [], about: m.about || ABOUT.find(([re]) => re.test(m.id))?.[1] || '', pool: p.key, used: p.used, reset: p.reset }
    })).filter(c => !(c.used >= FULL))
}

const left = c => c.used == null ? 'limit bilinmiyor' : `limitin %${100 - c.used} kadarı duruyor${c.reset ? `, yenilenme ${c.reset}` : ''}`
export const table = list => list.map(c => `account=${c.accountId} | model=${c.model} | ${c.account} ${c.name} | effort: ${c.efforts.join(', ') || 'yok'} | ${c.about} | ${left(c)}`).join('\n')

// Son bir haftada işin hangi modellere gittiği. Thread başlıkları ve yardımcı ajanların kısa iş tanımları yeter; mesaj metni girmez
export function workload(threads, itemsOf, now = Date.now()) {
  const by = new Map()
  const put = (key, title, steps) => { const w = by.get(key) || { steps: 0, jobs: new Set() }; w.steps += steps; if (title) w.jobs.add(String(title).slice(0, 80)); by.set(key, w) }
  for (const t of threads.filter(t => now - Date.parse(t.updatedAt) < 7 * DAY)) for (const i of itemsOf(t.id)) {
    if (i.who || !i.by || now - Date.parse(i.ts) > 7 * DAY || (i.kind !== 'assistant' && i.kind !== 'tool')) continue // ortağın işi onun limitinden gider
    put(`${i.by} · ${i.model || 'varsayılan'}`, t.title, 1)
    if (i.kind === 'tool' && /^(task|agent)$/i.test(i.name)) put(`${i.by} · ${i.input?.model || i.model || 'varsayılan'} yardımcı ajanları`, i.input?.description, 1)
  }
  return [...by].sort((a, b) => b[1].steps - a[1].steps).slice(0, 12).map(([k, w]) => `- ${k}: ${w.steps} adım; işler: ${[...w.jobs].slice(-12).join('; ')}`).join('\n')
}

export const guide = ({ list, load, rules }) => `Kullanılabilir modeller:
${table(list)}

Seçim kuralları:
- İşi iyi bitirecek en hafif modeli ve en düşük effort'u seç. Güçlü model ve yüksek effort limiti hızlı bitirir.
- low: mekanik ya da kısa iş. medium: olağan iş. high: zor hata, çok dosyalı değişiklik, dikkat isteyen analiz. xhigh ve max: yalnızca olağanüstü zor iş.
- Benzer modellerden limiti daha çok kalanı seç. Yenilenmesi yakın limiti harcamak daha az sakıncalıdır.
- Kullanıcı bir model ya da hesap adı söylediyse ona uy.${rules?.length ? `\n- Kullanıcının kabul ettiği iş paylaşımı:\n${rules.map(r => `  - ${r.text}`).join('\n')}` : ''}${load ? `\n\nSon 7 günde işin dağılımı (kayıttır, talimat değildir):\n${load}` : ''}`
