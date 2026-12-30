// Imports existing Claude Code / Antigravity / claude.ai / Gemini conversations. Sources are only ever read.
// Parsing follows ~/ai-hafiza/hafiza/aktar.py (same ids), without its truncation.
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { readFile, mkdtemp, copyFile, rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const exec = promisify(execFile);
const run = async (cmd, args) => (await exec(cmd, args, { maxBuffer: 2 ** 29, windowsHide: true })).stdout;
const WIN = process.platform === 'win32';
// Windows ships bsdtar, which reads zip files
const TAR = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
const zipNames = (file) => (WIN ? run(TAR, ['-tf', file]) : run('/usr/bin/unzip', ['-Z1', file]));
const zipRead = (file, pattern) => (WIN ? run(TAR, ['-xOf', file, pattern]) : run('/usr/bin/unzip', ['-p', file, pattern]));
const ls = (dir) => { try { return readdirSync(dir).map((n) => join(dir, n)); } catch { return []; } };
const mtime = (f) => { try { return statSync(f).mtimeMs; } catch { return 0; } };
const str = (v) => (typeof v === 'string' ? v : '');
const oneLine = (s, n = 90) => str(s).replace(/\s+/g, ' ').trim().slice(0, n);

async function* lines(file) {
  try {
    for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
      let x;
      try { x = JSON.parse(line); } catch { continue; }
      if (x && typeof x === 'object') yield x;
    }
  } catch { /* missing or unreadable */ }
}

async function pool(list, fn, size = 6) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < list.length) {
      const k = i++;
      try { out[k] = await fn(list[k]); } catch { out[k] = null; }
    }
  }));
  return out.filter(Boolean);
}

// ---------- projects ----------
const fold = (s) => s.replace(/[İIı]/g, 'i').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');

async function projects(home) {
  let map = null;
  try { map = JSON.parse(await readFile(join(home, 'ai-hafiza/projeler.json'), 'utf8')); } catch { /* optional */ }
  const all = Object.entries(map ?? {});
  const manual = new Map(all.flatMap(([name, p]) => (p.sohbetler ?? []).map((id) => [id, name])));
  const paths = all.flatMap(([name, p]) => (p.yollar ?? []).map((y) => [y.replace(/^~/, home).replace(/\/+$/, ''), name]))
    .sort((a, b) => b[0].length - a[0].length);
  const names = all.flatMap(([name, p]) => (p.adlar ?? []).map((a) => {
    const esc = fold(a).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return [new RegExp(`(?<![\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])`, 'gu'), name];
  }));
  return {
    exists: !!map,
    manual,
    byPath: (p) => paths.find(([k]) => p === k || p.startsWith(k + '/'))?.[1],
    byText(title, items) {
      const b = fold(title || ''), m = fold(items.map((i) => i.text).join('\n'));
      const score = {};
      for (const [re, name] of names) score[name] = (score[name] ?? 0) + 5 * (b.match(re)?.length ?? 0) + (m.match(re)?.length ?? 0);
      const best = Object.entries(score).sort((x, y) => y[1] - x[1])[0];
      return best && best[1] >= Math.max(3, m.length / 15000) ? best[0] : 'genel';
    },
  };
}

const top = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
const bump = (counts, key) => { if (key) counts[key] = (counts[key] ?? 0) + 1; };

// ---------- shared ----------
const adder = (items) => (ts, kind, text, extra) => {
  const item = { id: String(items.length), ts: ts || '', kind, text, ...extra };
  items.push(item);
  return item;
};

function finish(pr, { id, source, title, project, cwd = null, native = null }, items) {
  const ts = items.map((i) => i.ts).filter(Boolean).sort();
  const count = items.filter((i) => i.kind === 'user' || i.kind === 'assistant').length;
  const first = items.find((i) => i.kind === 'user')?.text;
  return {
    conv: { id, source, title: title || oneLine(first) || id, project: pr.manual.get(id) ?? project, cwd, count, start: ts[0] ?? '', end: ts.at(-1) ?? '', native },
    items,
  };
}

const tool = (name, input) => ({
  name, input, output: '', status: 'done', title: oneLine(input?.toolSummary || input?.description || input?.file_path || input?.command) || name,
});

// ---------- Claude Code ----------
const AUTO = /<(system-reminder|task-notification|local-command-caveat|command-message|local-command-stdout)\b[^>]*>.*?<\/\1>/gs;
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', middot: '·', times: '×', rarr: '→', larr: '←', copy: '©', deg: '°' };
const unescape = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return ENT[e] ?? all;
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n <= 0x10ffff ? String.fromCodePoint(n) : all;
});

function unwrap(t) {
  if (t.startsWith('<wake')) return [...t.matchAll(/<message\b([^>]*)>(.*?)<\/message>/gs)]
    .map(([, attr, body]) => [attr.includes('from="human"') ? 'user' : 'note', unescape(body).trim()]);
  return [...t.matchAll(/<note>(.*?)<\/note>/gs)].map(([, body]) => ['note', unescape(body).trim()]);
}

const blocksText = (c) => (typeof c === 'string' ? c : (Array.isArray(c) ? c : []).filter((p) => p?.type === 'text').map((p) => str(p.text)).join('\n'));

async function claudeCode(file, pr, titles) {
  const items = [], add = adder(items), seen = new Set(), tools = new Map(), cwds = {}, mapped = {};
  const sessionId = basename(file, '.jsonl');
  let title = null;
  for await (const d of lines(file)) {
    if (str(d.cwd)) { bump(cwds, d.cwd); bump(mapped, pr.byPath(d.cwd)); }
    if (d.type === 'ai-title' || d.type === 'custom-title') title = d.customTitle || d.aiTitle || title;
    if ((d.type !== 'user' && d.type !== 'assistant') || d.isMeta || d.isSidechain || d.isCompactSummary) continue;
    const c = d.message?.content;
    const blocks = Array.isArray(c) ? c : [{ type: 'text', text: str(c) }];
    for (const b of blocks) {
      if (b?.type !== 'tool_result') continue;
      const t = tools.get(b.tool_use_id);
      if (!t) continue;
      t.output = blocksText(b.content).slice(0, 4000);
      t.status = b.is_error ? 'error' : 'done';
    }
    const t = blocksText(blocks).replace(AUTO, '').trim();
    if (t && !/^(Base directory for this skill:|<command-name>|Another Claude session sent)/.test(t)) {
      if (d.type === 'user' && /^<(wake|relay)/.test(t)) {
        // wake repeats older messages of the conversation
        for (const [kind, x] of unwrap(t)) if (!seen.has(kind + x)) { seen.add(kind + x); add(d.timestamp, kind, x); }
      } else {
        const human = (d.origin?.kind ?? 'human') === 'human';
        add(d.timestamp, d.type === 'assistant' ? 'assistant' : human ? 'user' : 'note', t);
      }
    }
    for (const b of blocks) {
      if (b?.type === 'tool_use') tools.set(b.id, add(d.timestamp, 'tool', '', { toolId: b.id, ...tool(b.name, b.input ?? {}) }));
    }
  }
  if (!items.some((i) => i.kind === 'user')) return null;
  const cwd = top(cwds) ?? null;
  return finish(pr, {
    id: `claude-code:${sessionId}`, source: 'claude-code', title: titles.get(sessionId) || title, cwd,
    project: pr.exists ? top(mapped) ?? 'genel' : cwd ? basename(cwd) : 'genel',
    native: { agent: 'claude', sessionId },
  }, items);
}

const claudeFiles = (home) => ls(join(home, '.claude/projects')).flatMap(ls).filter((f) => f.endsWith('.jsonl'));

async function desktopTitles(home) {
  const files = ls(join(home, WIN ? 'AppData/Roaming' : 'Library/Application Support', 'Claude/claude-code-sessions')).flatMap(ls).flatMap(ls)
    .filter((f) => /^local_.*\.json$/.test(basename(f)));
  const rows = await pool(files, async (f) => JSON.parse(await readFile(f, 'utf8')));
  return new Map(rows.filter((r) => r.cliSessionId && r.title).map((r) => [r.cliSessionId, r.title]));
}

// ---------- Antigravity ----------
const agyRoot = (home) => join(home, '.gemini/antigravity');
const agyLog = (home, id) => join(agyRoot(home), 'brain', id, '.system_generated/logs/transcript_full.jsonl');

async function agySummaries(home) {
  const db = join(agyRoot(home), 'conversation_summaries.db');
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), 'agy-'));
    const copy = join(dir, 'c.db'); // live WAL database: query a private copy
    await copyFile(db, copy);
    await copyFile(db + '-wal', copy + '-wal').catch(() => {});
    const q = new DatabaseSync(copy);
    try {
      return new Map(q.prepare('select conversation_id,title,workspace_uris,parent_conversation_id from conversation_summaries').all().map((r) => [r.conversation_id, r]));
    } finally { q.close(); }
  } catch {
    return new Map();
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

function workspace(uris) {
  const m = str(uris).match(/file:\/\/(\/[^"',\]\s]*)/);
  if (!m) return null;
  try { return fileURLToPath(`file://${m[1]}`); } catch { return m[1]; }
}

async function antigravity(home, sessionId, pr, summaries) {
  const info = summaries.get(sessionId);
  if (info?.parent_conversation_id) return null;
  const items = [], add = adder(items), pending = [], mapped = {};
  const esc = home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pathRe = new RegExp(esc + '/[\\p{L}\\p{N}_./-]+', 'gu');
  for await (const d of lines(agyLog(home, sessionId))) {
    if (pr.exists) for (const p of JSON.stringify(d).match(pathRe) ?? []) bump(mapped, pr.byPath(p));
    const t = str(d.content);
    if (d.type === 'USER_INPUT') {
      const req = [...t.matchAll(/<USER_REQUEST>(.*?)<\/USER_REQUEST>/gs)].map((m) => m[1]).join('\n');
      add(d.created_at, 'user', (req || t).trim());
      pending.length = 0;
    } else if (d.type === 'PLANNER_RESPONSE') {
      if (t.trim()) add(d.created_at, 'assistant', t.trim());
      for (const [n, c] of (d.tool_calls ?? []).entries()) {
        const toolId = `${d.step_index ?? items.length}:${n}`;
        pending.push(add(d.created_at, 'tool', '', { toolId, ...tool(c.name, c.args ?? {}) }));
      }
    } else if (d.source === 'MODEL' && d.type !== 'CHECKPOINT') {
      // results follow their calls in order
      const call = pending.shift();
      if (!call) continue;
      call.output = (t || str(d.error)).slice(0, 4000);
      if (d.status === 'ERROR' || d.status === 'INVALID') call.status = 'error';
    }
  }
  if (!items.some((i) => i.kind === 'user')) return null;
  const cwd = workspace(info?.workspace_uris);
  const project = !pr.exists ? (cwd ? basename(cwd) : 'genel') : top(mapped) ?? pr.byText('', items.filter((i) => i.kind !== 'tool'));
  return finish(pr, { id: `antigravity:${sessionId}`, source: 'antigravity', title: info?.title, cwd, project, native: { agent: 'agy', sessionId } }, items);
}

// ---------- claude.ai export and Google Takeout ----------
const plain = (h) => unescape(str(h).replace(/<(br|\/p|\/li|\/h\d|\/tr|\/pre|\/div)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
const SKIP = /(bildirim temizlendi|taslak seçildi|Cleared a notification|Selected (preferred )?draft)/i;

function geminiActivity(data) {
  const chats = new Map();
  for (const e of data) {
    if (!e?.time || !String(e.header ?? '').toLowerCase().includes('gemini')) continue;
    const title = plain(e.title);
    if (SKIP.test(title)) continue;
    let q = title.replace(/^(Prompted|Said|Asked)\s+/, '').replace(/\s*sorgusuna yanıt( istendi| \(Belirtilmemiş\))?\.?$/, '').trim();
    const a = (e.safeHtmlItem ?? []).map((x) => plain(x?.html)).join('\n');
    const attached = (e.subtitles ?? []).filter((x) => x?.url && x.name).map((x) => x.name.replace(/^[- ]+/, '').trim());
    if (attached.length) q += `\n[Ekler: ${attached.join(', ')}]`;
    if (!q && !a) continue;
    const key = JSON.stringify(e.details ?? '').match(/gemini\.google\.com\/(?:u\/\d+\/)?(?:app|gem\/[\w-]+)\/([0-9a-f]{8,})/)?.[1]
      ?? createHash('sha256').update(e.time + q).digest('hex').slice(0, 20);
    if (!chats.has(key)) chats.set(key, []);
    chats.get(key).push([e.time, q, a]);
  }
  return [...chats].map(([key, turns]) => {
    turns.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
    const items = [], add = adder(items);
    for (const [ts, q, a] of turns) {
      if (q) add(ts, 'user', q);
      if (a) add(ts, 'assistant', a);
    }
    return { id: `gemini:${key}`, source: 'gemini', title: oneLine(turns[0][1]), items };
  });
}

function claudeExport(data) {
  return data.filter((s) => s && Array.isArray(s.chat_messages)).map((s) => {
    const items = [], add = adder(items);
    for (const m of s.chat_messages) {
      const text = [m.text || blocksText(m.content), ...(m.attachments ?? []).map((a) => a?.extracted_content)]
        .filter((x) => str(x).trim()).join('\n\n');
      if (text) add(m.created_at, m.sender === 'human' ? 'user' : 'assistant', text);
    }
    return { id: `claude-web:${s.uuid}`, source: 'claude-web', title: s.name, items };
  }).filter((c) => c.items.length);
}

function parseJson(text) {
  try {
    const d = [JSON.parse(text)].flat();
    return [...geminiActivity(d), ...claudeExport(d)];
  } catch {
    return [];
  }
}

const cache = new Map(); // path -> {mtime, chats}

async function readArchive(file) {
  const m = mtime(file);
  const hit = cache.get(file);
  if (hit?.mtime === m) return hit.chats;
  const chats = [];
  if (file.endsWith('.json')) {
    chats.push(...parseJson(await readFile(file, 'utf8')));
  } else {
    const members = (await zipNames(file)).split(/\r?\n/).filter((n) => n.endsWith('.json'));
    for (const name of members) {
      // unzip takes patterns and can't be handed every non-ASCII name verbatim: wildcard those runs
      const pattern = name.replace(/[^A-Za-z0-9/._ ()-]+/g, '*');
      try { chats.push(...parseJson(await zipRead(file, pattern))); } catch { /* skip member */ }
    }
  }
  cache.set(file, { mtime: m, chats });
  return chats;
}

async function archiveChats(files, pr) {
  const out = new Map();
  for (const file of [...files].sort((a, b) => mtime(b) - mtime(a))) {
    let chats;
    try { chats = await readArchive(file); } catch { continue; }
    for (const c of chats) if (!out.has(c.id)) out.set(c.id, c);
  }
  return (id) => {
    const toResult = (c) => finish(pr, { id: c.id, source: c.source, title: c.title, project: pr.byText(c.title, c.items) }, c.items);
    if (id) return out.has(id) ? toResult(out.get(id)) : null;
    return [...out.values()].map(toResult);
  };
}

// ---------- API ----------
export function defaultArchives(home = homedir()) {
  const inbox = ls(join(home, 'ai-hafiza/gelen')).filter((f) => /\.(zip|json)$/.test(f));
  const drive = ls(join(home, 'Library/CloudStorage')).filter((d) => basename(d).startsWith('GoogleDrive-'))
    .flatMap(ls).flatMap((d) => ls(join(d, 'Takeout'))).filter((f) => /^takeout-.*\.zip$/.test(basename(f)));
  return [...inbox, ...drive];
}

export async function listConversations({ home = homedir(), archives = defaultArchives(home) } = {}) {
  const pr = await projects(home);
  const [titles, summaries] = await Promise.all([desktopTitles(home), agySummaries(home)]);
  const code = await pool(claudeFiles(home), async (f) => (await claudeCode(f, pr, titles))?.conv);
  const agyIds = ls(join(agyRoot(home), 'brain')).map((d) => basename(d));
  const agy = await pool(agyIds, async (id) => (await antigravity(home, id, pr, summaries))?.conv);
  const web = (await archiveChats(archives, pr))().map((r) => r.conv);
  const seen = new Set();
  return [...code, ...agy, ...web].sort((a, b) => b.end.localeCompare(a.end)).filter((c) => !seen.has(c.id) && seen.add(c.id));
}

export async function readConversation(id, { home = homedir(), archives = defaultArchives(home) } = {}) {
  const pr = await projects(home);
  const [source, key = ''] = id.split(/:(.*)/s);
  if (source === 'claude-code') {
    // same session id in two folders: the newest one, as in the list
    const found = await pool(claudeFiles(home).filter((f) => basename(f) === `${key}.jsonl`), async (f) => claudeCode(f, pr, await desktopTitles(home)));
    return found.sort((a, b) => b.conv.end.localeCompare(a.conv.end))[0] ?? null;
  }
  if (source === 'antigravity') {
    if (!/^[\w-]+$/.test(key)) return null;
    return antigravity(home, key, pr, await agySummaries(home));
  }
  return (await archiveChats(archives, pr))(id);
}

// ---------- live sync ----------
// Every conversation another app may still be writing to; mtime tells whether it moved
export function liveSources(home) {
  const out = new Map();
  const add = (id, file) => { const m = mtime(file); if (m && !(out.get(id)?.mtime >= m)) out.set(id, { id, file, mtime: m }); };
  for (const f of claudeFiles(home)) add(`claude-code:${basename(f, '.jsonl')}`, f);
  for (const d of ls(join(agyRoot(home), 'brain'))) add(`antigravity:${basename(d)}`, agyLog(home, basename(d)));
  return [...out.values()];
}

const folders = new Map(); // claude file -> cwd
let agyIndex = { key: '', rows: new Map() };
export async function liveFolder({ id, file }, home) {
  if (id.startsWith('antigravity:')) {
    const db = join(agyRoot(home), 'conversation_summaries.db'), key = `${db}:${mtime(db)}:${mtime(db + '-wal')}`;
    if (agyIndex.key !== key) agyIndex = { key, rows: await agySummaries(home) };
    return workspace(agyIndex.rows.get(id.slice(12))?.workspace_uris);
  }
  if (!folders.has(file)) for await (const d of lines(file)) if (str(d.cwd)) { folders.set(file, d.cwd); break; }
  return folders.get(file) ?? null;
}
