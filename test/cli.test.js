import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.js');
const dir = mkdtempSync(path.join(tmpdir(), 'dotenv-doctor-'));
const file = (name, content) => {
  const p = path.join(dir, name);
  writeFileSync(p, content);
  return p;
};
const run = (...args) => execFileSync('node', [cli, ...args], { encoding: 'utf8' });
const runFail = (...args) => {
  try {
    run(...args);
  } catch (err) {
    return err;
  }
  throw new Error('expected the command to fail');
};

test('check: clean file exits 0, dirty file exits 1 and names the rule', () => {
  const clean = file('.env.clean', 'API_KEY=abc\n');
  assert.match(run('check', clean), /OK/);
  const dirty = file('.env.dirty', 'A=1\nA=2\n');
  const err = runFail('check', dirty);
  assert.equal(err.status, 1);
  assert.match(err.stdout, /duplicate-key/);
});

test('check --example flags a real-looking secret', () => {
  const example = file('.env.example', 'API_KEY=sk-live-9f8e7d6c5b4a3210\n');
  const err = runFail('check', '--example', example);
  assert.equal(err.status, 1);
  assert.match(err.stdout, /possible-secret-in-example/);
});

test('fix --write rewrites the file in place', () => {
  const target = file('.env.fix', 'KEY = "abc"\nKEY=2\n');
  const out = run('fix', '--write', target);
  assert.match(out, /applied 3 fix\(es\)/);
  assert.equal(readFileSync(target, 'utf8'), 'KEY=abc\n');
});

test('diff: differing files exit 1 and list the keys', () => {
  const a = file('.env.a', 'A=1\nB=2\n');
  const b = file('.env.b', 'A=1\nB=3\nC=4\n');
  const err = runFail('diff', a, b);
  assert.equal(err.status, 1);
  assert.match(err.stdout, /different values:[\s\S]*B/);
  assert.match(err.stdout, /only in .*\.env\.b:[\s\S]*C/);
  const same = run('diff', a, a);
  assert.match(same, /same keys and values/);
});
