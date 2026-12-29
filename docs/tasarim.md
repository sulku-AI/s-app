# S: tasarım

**Amaç:** Claude, Gemini/Antigravity üyeliklerini ve API anahtarlarını tek, yerel, girişsiz bir Mac uygulamasında; Claude Projects'in koordinatör + thread düzeniyle kullanmak.

**Kapsam dışı (v1):** kod editörü, telefon erişimi, bulut thread'leri, kotası bitince sormadan hesap değiştirme.

## Yaklaşımlar
1. AionUi çatallamak: çok hazır özellik, 5,6 MB arayüz kodu, zorunlu giriş ve başka düzen. Elendi.
2. **Sıfırdan ince uygulama (seçildi):** resmî `claude` ve `agy` araçlarını değiştirmeden çalıştırır.

## Kurallar
- Giriş bilgisi okunmaz, kopyalanmaz. Her aracın kendi girişi kullanılır. Ek Claude hesabı = ayrı `CLAUDE_CONFIG_DIR`, ek Google hesabı = ayrı `--gemini-dir`.
- Kaynak sohbetler yalnızca okunur, asla değiştirilmez.
- API anahtarları işletim sistemi anahtar zinciriyle şifrelenir, yedeğe girmez.

## Parçalar
- `core/` Electron'dan bağımsız Node ESM. `main/` Electron kabuğu. `ui/` React (esbuild).
- `core/store.js` veri: `<dataDir>/state.json` + `<dataDir>/threads/<id>.jsonl`
- `core/agents/claude.js` (stream-json), `core/agents/acp.js` (`agy acp`, `opencode acp`)
- `core/core.js` turlar, izinler, aktarım, koordinatör. `core/mcp-bridge.js` koordinatör araçları.
- `core/import.js` sohbet kaynakları. `core/skills.js`, `core/backup.js`.

## Ortak öğe biçimi (jsonl satırı)
`{id, ts, kind, text, ...}`; kind: `user | assistant | thought | tool | note | report | error`
tool: `{toolId, name, title, input, output, status: running|done|error}`

## Koordinatör
Her projede kalıcı bir koordinatör konuşması var. Küçük soruyu kendi yanıtlar, işi thread'lere böler. Araçları: `list_threads, start_thread, message_thread, read_thread, stop_thread, remember`. Thread bitince raporu koordinatöre düşer. Genel bakış: "Seni bekliyor", "Çalışıyor", "Bitti".
Proje talimatı ve hafızası her yeni thread'e girer.

## Görünüm (30 Aralık 2026)
**İlke:** Aynı proje üzerinde saatlerce çalışılan, okuması rahat, ferah bir masaüstü ekranı. Terminal çağrışımı yok.
- **Renk:** logodan gelir. Mürekkep lacivert `#1a2138`, eylem turuncu `#bf5430`, kabuk `#e8ecf5` / `#181b24`, sohbet `#fefdfb` / `#232733`.
- **Hesap renkleri:** Claude `#d97757`, Gemini `#3d8afe`, Antigravity `#61b881` (uygulama simgelerinden), zeminde %16-20 karışım.
- **Yazı:** arayüz Google Sans Flex, yanıtlar Source Serif 4, kod Google Sans Code. Sayılar hizalı.
- **Düzen:** kabuk üstünde yüzen iki panel (konuşma, genel bakış). Üst çubuk kabukta durur.
- **Dil:** araç adları yerine ne yapıldığı yazılır; ayrıntı tek tıkla açılır.
- Tek süs: ana sayfadaki üç renkli ışık.

## Gemini uygulaması koordinatör (30 Aralık 2026)
Gemini uygulaması S'i yerel MCP sunucusu olarak kullanır (`~/.s/gemini-mcp`, `mcp-bridge.js` gemini rolü). Kullanıcı Gemini'de yazar; S, Gemini'ye asla kendisi mesaj göndermez.
Rapor `wait_reports` uzun beklemesiyle aynı sohbete gelir (20 sn, art arda en fazla 30). Alınmayan rapor bildirim olur. Varsayılan kapalı; işler her zaman "İzin iste" ile başlar; Gemini yalnızca kendi thread'lerine yazar.
