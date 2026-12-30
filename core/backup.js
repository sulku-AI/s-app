import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const INCLUDE = ['state.json', 'threads', 'projects'];
const BACKUP = /^S-yedek-\d{4}-\d{2}-\d{2}\.zip$/;
const KEEP = 14;

export async function backup(dataDir, destDir, now = new Date()) {
  const entries = INCLUDE.filter((e) => fs.existsSync(path.join(dataDir, e)));
  if (!entries.length) throw new Error('Yedeklenecek veri yok.');
  const two = (n) => String(n).padStart(2, '0');
  const name = `S-yedek-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.zip`;
  const file = path.join(destDir, name);
  const part = path.join(destDir, `.${name}.${process.pid}.tmp`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 's-yedek-'));
  try {
    const zip = path.join(work, name);
    // -y stores symlinks as links, so they cannot pull accounts or secrets in.
    if (process.platform === 'win32') await run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-cf', zip, '--exclude=*secrets.json', ...entries], { cwd: dataDir, windowsHide: true });
    else await run('/usr/bin/zip', ['-r', '-q', '-y', zip, ...entries, '-x', '*secrets.json'], { cwd: dataDir });
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(zip, part);
    fs.renameSync(part, file);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(part, { force: true });
  }
  const old = fs.readdirSync(destDir, { withFileTypes: true })
    .filter((e) => e.isFile() && BACKUP.test(e.name))
    .map((e) => e.name).sort().reverse().slice(KEEP);
  for (const n of old) fs.rmSync(path.join(destDir, n));
  return { file, bytes: fs.statSync(file).size };
}

export function driveFolder(home = os.homedir()) {
  const list = (dir) => { try { return fs.readdirSync(dir).sort(); } catch { return []; } };
  const drive = (dir) => { const n = list(dir).find((x) => x === 'My Drive' || /^Drive['’‘ʼ′`´]ım$/.test(x.normalize('NFC'))); return n && path.join(dir, n); };
  // Windows'ta Google Drive kendi sürücü harfiyle bağlanır
  if (process.platform === 'win32') return [...'GHIJKLMNOPQRSTUVWXYZDEF'].map((l) => drive(`${l}:\\`)).find(Boolean) ?? null;
  const cloud = path.join(home, 'Library', 'CloudStorage');
  for (const account of list(cloud).filter((n) => n.startsWith('GoogleDrive-'))) {
    const child = drive(path.join(cloud, account));
    if (child) return child;
  }
  return null;
}
