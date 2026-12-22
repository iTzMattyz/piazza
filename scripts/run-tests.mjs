// ponytail: node --test's directory auto-discovery only recognizes .js/.cjs/.mjs
// (not .ts) on this Node version, so we glob test files ourselves with stdlib fs
// and pass them as explicit paths, which node --test runs regardless of extension.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function findTests(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...findTests(p));
    else if (name.endsWith('.test.ts')) out.push(p);
  }
  return out;
}

const files = findTests('tests');
if (files.length === 0) {
  console.error('run-tests: no *.test.ts files found under tests/ — refusing to run a bare `node --test` (would report 0 tests and exit 0).');
  process.exit(1);
}
const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...files], { stdio: 'inherit' });
process.exit(result.status ?? 1);
