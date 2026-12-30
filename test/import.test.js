import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { defaultArchives, listConversations, readConversation } from '../core/import.js';
import { DatabaseSync } from 'node:sqlite';

const WIN = process.platform === 'win32';
const ZIP = WIN ? [`${process.env.SystemRoot}\\System32\\tar.exe`, ['-a', '-cf']] : ['/usr/bin/zip', ['-qr']];

const home = mkdtempSync(join(tmpdir(), 'imp-'));
after(() => rmSync(home, { recursive: true, force: true }));
const put = (rel, data) => {
  const f = join(home, rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, data);
  return f;
};
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n{"type":"user","mess'; // half-written tail
const long = 'x'.repeat(20000);
const at = (n) => `2026-01-0${n}T00:00:00Z`;

test('missing dirs give an empty list', async () => {
  const empty = join(home, 'nope');
  assert.deepEqual(defaultArchives(empty), []);
  assert.deepEqual(await listConversations({ home: empty }), []);
  assert.equal(await readConversation('claude-code:none', { home: empty }), null);
});

test('all sources, complete text, ids round-trip', async () => {
  const msg = (type, content, extra) => ({ type, message: { content }, cwd: '/w/demo', timestamp: at(1), ...extra });
  put('.claude/projects/-w-demo/s1.jsonl', jsonl([
    msg('user', long),
    msg('user', 'meta', { isMeta: true }),
    msg('user', 'side', { isSidechain: true }),
    msg('user', '<wake><message from="human">hi &amp; bye</message><message from="bot">auto</message></wake>'),
    msg('assistant', [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }]),
    msg('user', [{ type: 'tool_result', tool_use_id: 't1', content: 'y'.repeat(5000), is_error: true }]),
  ]));
  put('.claude/projects/-w-demo/s2.jsonl', jsonl([msg('assistant', 'nobody asked')]));
  put((WIN ? 'AppData/Roaming' : 'Library/Application Support') + '/Claude/claude-code-sessions/a/b/local_1.json', JSON.stringify({ cliSessionId: 's1', title: 'Desktop title' }));

  const log = (id, rows) => put(`.gemini/antigravity/brain/${id}/.system_generated/logs/transcript_full.jsonl`, jsonl(rows));
  const turn = [
    { source: 'USER_EXPLICIT', type: 'USER_INPUT', created_at: at(2), content: '<USER_REQUEST>do it</USER_REQUEST><X>noise</X>' },
    { source: 'MODEL', type: 'PLANNER_RESPONSE', created_at: at(2), tool_calls: [{ name: 'view', args: { Path: 'a' } }] },
    { source: 'MODEL', type: 'GENERIC', status: 'DONE', content: 'file body' },
    { source: 'MODEL', type: 'PLANNER_RESPONSE', created_at: at(3), content: 'done' },
  ];
  log('main', turn);
  log('child', turn);
  const db = new DatabaseSync(join(home, '.gemini/antigravity/conversation_summaries.db'));
  db.exec(`create table conversation_summaries(conversation_id,title,workspace_uris,parent_conversation_id);
     insert into conversation_summaries values('main','Agy title','["file:///${WIN ? 'c%3A/' : ''}w/agy%20app"]',''),('child','c','','main');`);
  db.close();

  const takeout = [{ header: 'Gemini Apps', time: at(4), title: 'Prompted merhaba', safeHtmlItem: [{ html: `<p>selam</p>${long}` }], details: [{ url: 'https://gemini.google.com/app/abcdef123456' }] }];
  put('src/Takeout/Gemini Uygulamaları/Etkinliğim.json', JSON.stringify(takeout));
  mkdirSync(join(home, 'ai-hafiza/gelen'), { recursive: true });
  execFileSync(ZIP[0], [...ZIP[1], join(home, 'ai-hafiza/gelen/takeout.zip'), 'Takeout'], { cwd: join(home, 'src') });
  put('ai-hafiza/gelen/claude.json', JSON.stringify([{ uuid: 'u1', name: 'Web chat', chat_messages: [
    { sender: 'human', created_at: at(5), text: 'see file', attachments: [{ extracted_content: long }] },
    { sender: 'assistant', created_at: at(5), content: [{ type: 'text', text: 'seen' }] },
  ] }]));
  put('ai-hafiza/gelen/broken.zip', 'not a zip');

  const list = await listConversations({ home });
  assert.deepEqual(list.map((c) => c.id), ['claude-web:u1', 'gemini:abcdef123456', 'antigravity:main', 'claude-code:s1']);
  const read = {};
  for (const c of list) {
    const r = await readConversation(c.id, { home });
    assert.deepEqual(r.conv, c);
    read[c.source] = r;
  }

  const code = read['claude-code'];
  assert.equal(code.conv.title, 'Desktop title');
  assert.equal(code.conv.project, 'demo');
  assert.deepEqual(code.conv.native, { agent: 'claude', sessionId: 's1' });
  assert.deepEqual(code.items.map((i) => i.kind), ['user', 'user', 'note', 'assistant', 'tool']);
  assert.equal(code.items[0].text, long);
  assert.equal(code.items[1].text, 'hi & bye');
  assert.equal(code.items[4].output.length, 4000);
  assert.equal(code.items[4].status, 'error');

  const agy = read.antigravity;
  assert.equal(agy.conv.title, 'Agy title');
  assert.equal(agy.conv.cwd, WIN ? 'c:\\w\\agy app' : '/w/agy app');
  assert.deepEqual(agy.items.map((i) => [i.kind, i.text || i.output]), [['user', 'do it'], ['tool', 'file body'], ['assistant', 'done']]);

  assert.equal(read.gemini.items[0].text, 'merhaba');
  assert.equal(read.gemini.items[1].text, `selam\n${long}`);
  assert.equal(read['claude-web'].items[0].text, `see file\n\n${long}`);
  assert.equal(read['claude-web'].conv.native, null);
});

test('projeler.json maps by path, name and manual id', async () => {
  put('ai-hafiza/projeler.json', JSON.stringify({ alpha: { yollar: ['/w'], adlar: ['web chat'] }, beta: { yollar: [], adlar: [], sohbetler: ['antigravity:main'] } }));
  const by = Object.fromEntries((await listConversations({ home })).map((c) => [c.id, c.project]));
  assert.equal(by['claude-code:s1'], 'alpha');
  assert.equal(by['claude-web:u1'], 'alpha');
  assert.equal(by['antigravity:main'], 'beta');
  assert.equal(by['gemini:abcdef123456'], 'genel');
});
