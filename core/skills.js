import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Official user-level folders: Claude Code, and Antigravity (app, CLI, IDE).
const ROOTS = { claude: '.claude/skills', agy: '.gemini/config/skills' };
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

function frontmatter(dir) {
  let text;
  try { text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'); } catch { return null; }
  const block = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const lines = block.split(/\r?\n/);
  const get = (key) => {
    const i = lines.findIndex((l) => l.startsWith(`${key}:`));
    if (i < 0) return '';
    let value = lines[i].slice(key.length + 1).trim();
    if (/^([>|][+-]?)?$/.test(value)) value = '';
    for (let j = i + 1; j < lines.length && /^(\s|$)/.test(lines[j]); j++) value += ` ${lines[j].trim()}`;
    return value.trim().replace(/^(["'])([\s\S]*)\1$/, '$2');
  };
  return { name: get('name'), description: get('description') };
}

function children(dir) {
  try {
    return fs.readdirSync(dir).filter((n) => !n.startsWith('.')).sort().map((n) => path.join(dir, n));
  } catch { return []; }
}

export function listSkills(home = os.homedir()) {
  const found = new Map();
  for (const [agent, root] of Object.entries(ROOTS)) {
    let dirs = children(path.join(home, root));
    if (agent === 'claude') {
      // synced/<skill> or synced/<account>/<skill>
      const synced = children(path.join(home, root, 'synced'))
        .flatMap((d) => (frontmatter(d) ? [d] : children(d)));
      dirs = dirs.concat(synced);
    }
    for (const dir of dirs) {
      const meta = frontmatter(dir);
      if (!meta) continue;
      const name = meta.name || path.basename(dir);
      const row = found.get(name) ?? { name, description: meta.description, path: dir, agents: [] };
      if (!row.agents.includes(agent)) row.agents.push(agent);
      found.set(name, row);
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const inside = (root, p) => p === root || p.startsWith(root + path.sep);

// Walks src, refusing links that leave it; returns entries to recreate.
function scan(root, rel = '', out = []) {
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = path.join(rel, entry.name);
    const full = path.join(root, r);
    if (entry.isSymbolicLink()) {
      let target;
      try { target = fs.realpathSync(full); } catch { throw new Error(`Kırık sembolik bağlantı: ${r}`); }
      if (!inside(root, target)) throw new Error(`Sembolik bağlantı skill klasörünün dışını gösteriyor: ${r}`);
      out.push({ rel: r, link: path.relative(path.dirname(full), target) || '.' });
    } else if (entry.isDirectory()) {
      out.push({ rel: r, dir: true });
      scan(root, r, out);
    } else if (entry.isFile()) {
      out.push({ rel: r });
    } else {
      throw new Error(`Desteklenmeyen dosya türü: ${r}`);
    }
  }
  return out;
}

export function addSkill(home, srcFolder) {
  let src;
  try { src = fs.realpathSync(srcFolder); } catch { throw new Error('Skill klasörü bulunamadı.'); }
  const meta = frontmatter(src);
  if (!meta) throw new Error('Klasörde SKILL.md yok.');
  const { name } = meta;
  if (!NAME.test(name)) throw new Error('SKILL.md içindeki "name" geçersiz (küçük harf, rakam ve tire; en fazla 64 karakter).');

  const dests = Object.values(ROOTS).map((root) => path.join(home, root, name));
  if (listSkills(home).some((s) => s.name === name) || dests.some((d) => fs.lstatSync(d, { throwIfNoEntry: false }))) {
    throw new Error(`"${name}" adlı bir skill zaten var.`);
  }
  const entries = scan(src);

  const created = [];
  try {
    for (const dest of dests) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (inside(src, fs.realpathSync(path.dirname(dest)))) throw new Error('Kaynak klasör, skill klasörünü içeremez.');
      fs.mkdirSync(dest); // fails if it exists: never overwrite
      created.push(dest);
      for (const e of entries) {
        const to = path.join(dest, e.rel);
        if (e.dir) fs.mkdirSync(to);
        else if (e.link) fs.symlinkSync(e.link, to);
        else fs.copyFileSync(path.join(src, e.rel), to, fs.constants.COPYFILE_EXCL);
      }
    }
  } catch (err) {
    for (const dest of created) fs.rmSync(dest, { recursive: true, force: true });
    throw err;
  }
  return { name, description: meta.description, path: dests[0], agents: Object.keys(ROOTS) };
}
