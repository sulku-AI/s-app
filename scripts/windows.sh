#!/bin/sh
# Windows (x64) paketini Mac'te hazırlar: out/S-windows.zip
set -e
cd "$(dirname "$0")/.."
npm run build
npx electron-packager . S --platform=win32 --arch=x64 --icon=assets/icon.ico --out=out --overwrite --no-asar --ignore='^/(docs|test|out|scripts)'
app=out/S-win32-x64/resources/app
# npm yalnızca bu makinenin opencode dosyasını kurar; aynı sürümün Windows dosyasını koy
v=$(node -p "require('./node_modules/opencode-ai/package.json').version")
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
npm pack --silent --pack-destination "$tmp" "opencode-windows-x64-baseline@$v" >/dev/null
tar -xzf "$tmp"/*.tgz -C "$tmp"
rm -rf "$app"/node_modules/opencode-darwin-* "$app"/node_modules/opencode-linux-*
cp "$tmp/package/bin/opencode.exe" "$app/node_modules/opencode-ai/bin/opencode.exe"
cp docs/WINDOWS.md out/S-win32-x64/OKU-BENI.txt
rm -f out/S-windows.zip
cd out && zip -qry S-windows.zip S-win32-x64
