// One command for Cloudflare's build: find or create the database, update its
// tables, then publish. The real database ID goes in a temporary config file.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const NAME = 'sofra',
  PLACEHOLDER = '00000000-0000-4000-8000-000000000000',
  CONFIG = 'wrangler.deploy.jsonc';
const run = (args, capture = false) =>
  execFileSync('npx', ['wrangler', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'],
  });
const find = () => {
  const out = run(['d1', 'list', '--json'], true);
  return JSON.parse(out.slice(out.indexOf('['))).find((db) => db.name === NAME)?.uuid;
};

let id;
try {
  id = find();
  if (!id) {
    run(['d1', 'create', NAME]);
    id = find();
  }
} catch {
  console.error('\nSofra could not open its database. Give the build token the D1 Edit permission. See docs/setup.md.');
  process.exit(1);
}
if (!/^[0-9a-f-]{36}$/.test(id || '')) throw Error('Database ID not found after creating it.');
const source = fs.readFileSync('wrangler.jsonc', 'utf8');
if (!source.includes(PLACEHOLDER)) throw Error('wrangler.jsonc has no database placeholder.');
fs.writeFileSync(CONFIG, source.replace(PLACEHOLDER, id));
try {
  run(['d1', 'migrations', 'apply', NAME, '--remote', '--config', CONFIG]);
  run(['deploy', '--config', CONFIG]);
} catch {
  process.exitCode = 1;
} finally {
  fs.rmSync(CONFIG, { force: true });
}
