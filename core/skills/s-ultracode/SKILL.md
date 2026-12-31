---
name: s-ultracode
description: Büyük ya da hatası pahalı bir işi aşamalara bölüp paralel yardımcılarla yapar ve sonucu bağımsız olarak çürütmeye çalışarak doğrular. Yalnızca kullanıcı ultracode istediğinde kullan.
---
Ultracode açık: işi tek geçişte yapma, aşağıdaki akışla yürüt. Kısa soruda ya da tek adımlık işte akışı atla, doğrudan yap.

1. **Planla.** Bitmiş halin nasıl görüneceğini ve nasıl sınanacağını yaz. İşi birbirinden bağımsız parçalara böl.
2. **Anla.** Parçaları paralel yardımcılara incelet. Her yardımcıya tek soru, bakacağı yer ve beklenen yanıt biçimi ver; yardımcı bu konuşmayı görmez.
3. **Yap.** Bulguları birleştir, değişiklikleri uygula. Aynı dosyaya aynı anda iki yardımcı dokunmasın.
4. **Çürüt.** İşi yapmamış, taze bir yardımcıya sonucu ver ve yanlışını bulmasını iste. Testleri ve komutları gerçekten çalıştır. "Doğru görünüyor" kanıt değildir.
5. **Yinele.** Doğrulanan hataları düzelt ve yeniden çürüttür. Yeni hata çıkmayınca ya da üç tur dolunca dur.
6. **Raporla.** Ne yapıldığını, hangi kanıtla doğrulandığını ve açık kalanları kısaca yaz. Doğrulanamayanı doğrulanmış gibi gösterme.

Yardımcı olarak elindeki aracı kullan:
- Thread başlatabiliyorsan (start_thread) her parça bir thread olsun. Okuma ve arama işine hafif model, zor karara güçlü model ver. Çürütmeyi, mümkünse işi yapandan farklı bir modele ver.
- Alt ajan aracın varsa onu kullan.
- İkisi de yoksa aşamaları sırayla kendin yap; çürütme aşamasında sonucu ilk kez görüyormuş gibi baştan sına.

Toplamda 10 yardımcıyı aşma; kullanıcı başka bir sayı verdiyse ona uy. Kullanıcının istemediği bir işe genişletme.
