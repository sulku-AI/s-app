# Açık kaynak destek başvurusu

Taslaktır, gönderilmedi. Şartlar 30 Aralık 2026'da resmî sayfalardan okundu.

| Program | Durum |
|---|---|
| Claude for Open Source | Şimdi olmaz: GitHub hesabı en az 2 yaşında olmalı (sulku-AI: 30 Ağustos 2025). En erken 30 Ağustos 2027; ayrıca kullanım/katkı eşiklerinden biri ya da "ekosistem etkisi" gerekçesi gerekiyor. |
| Codex for Open Source | Başvurulabilir, sayısal eşik yok, ihtimal düşük. https://openai.com/form/codex-for-oss/ |
| Hugging Face Community GPU Grant | En uygun kapı: çalışan bir demo (Space) yeterli. Space ayarlarından istenir. |
| Google | Açık kaynak projelerine özel bir program bulunamadı. |

## Göndermeden önce
1. sensa-ai PR #1'i `main`'e al: MIT lisansı ve asıl kod şu an yalnız orada.
2. PR #2, #3 ve #4'ü birleştir, ilk sürümü yayınla.
3. İngilizce README ve kansız önce/sonra GIF'i ekle.
4. S yayınlandıysa bağlantısını ekle; yayınlanmadıysa "planned" kalsın.

## OpenAI başvuru metni
Alttaki sağlık bilgisi (sinestezi) sana ait; istemezsen ikinci cümleyi çıkar.

Hi,

I'm Emirhan, a solo developer, and I maintain Sensa AI (soon to be renamed Frameshield): https://github.com/sulku-AI/sensa-ai. I have mirror-touch synesthesia, so seeing blood on screen can physically hurt. The tools I found skip the whole scene or mute it. I wanted to keep watching the film, so I started building one that finds only the bloody area, ahead of playback, and softly blurs it.

It's MIT licensed, non-profit and runs locally. I also had to work out how to build it without looking at blood myself: previews are gray and pixelated, tests use synthetic shapes, and no footage or model weights go into the repo.

I'll be honest about where it is. It's an early research prototype with no real user base yet. On a small photo test it caught 44 of 46 positive images. Real TV was much harder, because it kept mistaking red objects for blood. After training on those mistakes, false alarms on one held-out episode fell from about 4.5 to 0.7 per minute. That is a single episode with model-suggested labels, so I treat it as an early sign, not proof.

I know this isn't the widely used project your program is mainly for. I'm applying because people with synesthesia, trauma or a strong sensitivity to gore have few options, and an open tool could be something others build on. The .blurtrack.json format is meant to let other players and browser extensions reuse the results.

I'd use Codex to review pull requests, fix false alarms, simplify installation and build the browser extension. API credits would go to pull request review and release automation. I write much of the code with AI tools, and I check it with tests and dated experiment logs, including the experiments that failed.

I'm also planning to open source S, a small Mac app that brings official coding agents together in one project view.

If it's too early, I understand, and I'd be glad to apply again once people are using it. Thank you for reading!

Emirhan
