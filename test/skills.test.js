import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listSkills, addSkill } from '../core/skills.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 's-skills-'));
function skill(dir, name, description = 'd') {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\nbody\n`);
  return dir;
}

test('lists, follows links, reads synced, merges same names', () => {
  const home = tmp();
  const claude = path.join(home, '.claude/skills');
  skill(path.join(claude, 'a'), 'a', '>\n  two\n  lines');
  skill(path.join(claude, 'synced/acct/b'), 'b', '"quoted"');
  skill(path.join(claude, 'synced/c'), 'c');
  skill(path.join(home, 'elsewhere/d'), 'd');
  fs.symlinkSync(path.join(home, 'elsewhere/d'), path.join(claude, 'd'));
  skill(path.join(home, '.gemini/config/skills/a'), 'a');
  const rows = listSkills(home);
  assert.deepEqual(rows.map((r) => r.name), ['a', 'b', 'c', 'd']);
  assert.deepEqual(rows[0].agents, ['claude', 'agy']);
  assert.equal(rows[0].description, 'two lines');
  assert.equal(rows[1].description, 'quoted');
});

test('adds to both folders, keeps internal links, never overwrites', () => {
  const home = tmp();
  const src = skill(path.join(tmp(), 'src'), 'new-one');
  fs.symlinkSync(path.join(src, 'SKILL.md'), path.join(src, 'alias.md'));
  addSkill(home, src);
  for (const root of ['.claude/skills', '.gemini/config/skills']) {
    const alias = path.join(home, root, 'new-one/alias.md');
    assert.equal(fs.readlinkSync(alias), 'SKILL.md');
  }
  assert.throws(() => addSkill(home, src), /zaten var/);
});

test('refuses existing name in either, bad name, outside links', () => {
  const home = tmp();
  skill(path.join(home, '.gemini/config/skills/x'), 'x', 'original');
  assert.throws(() => addSkill(home, skill(path.join(tmp(), 's'), 'x')), /zaten var/);
  assert.equal(fs.existsSync(path.join(home, '.claude/skills/x')), false);
  assert.throws(() => addSkill(home, skill(path.join(tmp(), 's'), '../evil')), /geçersiz/);
  assert.throws(() => addSkill(home, tmp()), /SKILL\.md/);
  const src = skill(path.join(tmp(), 's'), 'y');
  fs.symlinkSync(os.tmpdir(), path.join(src, 'out'));
  assert.throws(() => addSkill(home, src), /dışını/);
  assert.equal(fs.existsSync(path.join(home, '.claude/skills/y')), false);
});
