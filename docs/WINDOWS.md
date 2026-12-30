S - Windows kurulumu

1. Zip'i bir klasöre çıkar (ör. C:\Users\<adın>\S). Zip'in içinden çalıştırma.
2. PowerShell'de Claude Code'u kur ve kendi hesabınla giriş yap:
     irm https://claude.ai/install.ps1 | iex
     claude auth login
   (Komut bulunamazsa PowerShell'i kapatıp yeniden aç.)
3. Antigravity kullanacaksan:
     irm https://antigravity.google/cli/install.ps1 | iex
     & "$env:LOCALAPPDATA\agy\bin\agy.exe" login
4. S.exe'yi aç. Uygulama Microsoft'a kayıtlı bir imza taşımadığı için Windows ilk açılışta uyarabilir:
   "Ek bilgi" > "Yine de çalıştır". Bunu yalnız zip'i doğrudan Emirhan'dan aldıysan yap.
5. Pencereyi kapatınca S saat yanındaki simgede çalışmayı sürdürür. Çıkmak için simgeye sağ tıkla > Çıkış.

Herkes kendi Claude / Google hesabıyla giriş yapar; hesap paylaşılmaz.
