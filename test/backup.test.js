import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { backup, driveFolder } from '../core/backup.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 's-backup-'));
const put = (file, text = 'x') => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const [cmd, flag] = process.platform === 'win32' ? [`${process.env.SystemRoot}\\System32\\tar.exe`, '-tf'] : ['/usr/bin/unzip', '-Z1'];
const names = (zip) => execFileSync(cmd, [flag, zip], { encoding: 'utf8' }).trim().split(/\r?\n/);

test('zips only the allowed data, replaces same day', async () => {
  const data = tmp(), dest = tmp();
  for (const f of ['state.json', 'threads/1.json', 'projects/p/a', 'projects/p/secrets.json', 'accounts/t', 'secrets.json', 'other']) {
    put(path.join(data, f));
  }
  fs.symlinkSync(path.join(data, 'accounts'), path.join(data, 'projects/link'));
  const day = new Date(2026, 0, 5);
  await backup(data, dest, day);
  fs.rmSync(path.join(data, 'threads/1.json'));
  const { file, bytes } = await backup(data, dest, day);
  assert.equal(path.basename(file), 'S-yedek-2026-01-05.zip');
  assert.equal(bytes, fs.statSync(file).size);
  assert.deepEqual(names(file).filter((n) => !n.endsWith('/')).sort(), ['projects/link', 'projects/p/a', 'state.json']);
  assert.deepEqual(fs.readdirSync(dest), ['S-yedek-2026-01-05.zip']);
});

test('keeps newest 14 and touches nothing else', async () => {
  const data = tmp(), dest = tmp();
  put(path.join(data, 'state.json'));
  const others = ['S-yedek-2000-01-01.zip.bak', 'S-yedek-2000-1-1.zip', 'note.txt'];
  others.forEach((f) => put(path.join(dest, f)));
  for (let d = 1; d <= 16; d++) await backup(data, dest, new Date(2026, 0, d));
  const left = fs.readdirSync(dest);
  assert.equal(left.filter((n) => /^S-yedek-2026-01-\d\d\.zip$/.test(n)).length, 14);
  assert.ok(!left.includes('S-yedek-2026-01-02.zip'));
  others.forEach((f) => assert.ok(left.includes(f)));
});

test('finds the Drive folder', { skip: process.platform === 'win32' }, () => {
  const home = tmp();
  assert.equal(driveFolder(home), null);
  const root = path.join(home, 'Library/CloudStorage/GoogleDrive-a@b.c');
  fs.mkdirSync(path.join(root, 'Drive’ım'), { recursive: true });
  assert.equal(driveFolder(home), path.join(root, 'Drive’ım'));
});
