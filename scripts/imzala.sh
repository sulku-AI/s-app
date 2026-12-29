#!/bin/sh
# Kalıcı kimlikle imzalar: macOS yeni sürümü aynı uygulama sayar, izinler ve "Her Zaman İzin Ver" korunur.
# Kimlik yoksa geçici imza kullanılır; o zaman her sürümde yeniden sorulur.
id=$(security find-identity -v -p codesigning | awk '/Developer ID Application|Apple Development/ {print $2; exit}')
[ -n "$id" ] || echo "Uyarı: imza kimliği yok, geçici imza kullanılıyor." >&2
exec codesign --force --deep --timestamp=none --sign "${id:--}" "$1"
