import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv, lintEnv, checkText, fixEnv, diffEnv, isPlaceholderValue, maskValue } from '../src/dotenv.js';

const rules = (text, opts) => lintEnv(parseEnv(text), opts).map((i) => i.rule);

test('parse: assignments, comments, blanks, export, quotes, inline comments', () => {
  const entries = parseEnv([
    '# a comment',
    '',
    'export PLAIN=hello',
    'DOUBLE="two words"',
    "SINGLE='one'",
    'TRAIL=value # note',
    'QUOTED_TRAIL="v" # after',
  ].join('\n'));
  assert.deepEqual(entries.map((e) => e.type), [
    'comment', 'blank', 'assignment', 'assignment', 'assignment', 'assignment', 'assignment',
  ]);
  assert.equal(entries[2].exported, true);
  assert.equal(entries[2].value, 'hello');
  assert.equal(entries[3].quote, 'double');
  assert.equal(entries[3].value, 'two words');
  assert.equal(entries[4].quote, 'single');
  assert.equal(entries[5].value, 'value');
  assert.equal(entries[5].inlineComment, 'note');
  assert.equal(entries[6].inlineComment, 'after');
});

test('parse: bare key is key-only, garbage line is invalid', () => {
  const entries = parseEnv('JUST_A_KEY\nthis is not an assignment');
  assert.equal(entries[0].type, 'key-only');
  assert.equal(entries[1].type, 'invalid');
});

test('lint: duplicate key is an error pointing at the first definition', () => {
  const issues = lintEnv(parseEnv('A=1\nB=2\nA=3'));
  const dup = issues.find((i) => i.rule === 'duplicate-key');
  assert.equal(dup.severity, 'error');
  assert.equal(dup.line, 3);
  assert.match(dup.message, /line 1/);
});

test('lint: lowercase key, delimiter spacing, key without value', () => {
  const found = rules('lower = 1\nNO_VALUE');
  assert.ok(found.includes('lowercase-key'));
  assert.ok(found.includes('delimiter-spacing'));
  assert.ok(found.includes('key-without-value'));
});

test('lint: unquoted value with spaces is an error; quoted is fine', () => {
  assert.ok(rules('MSG=hello world').includes('unquoted-value-with-spaces'));
  assert.ok(!rules('MSG="hello world"').includes('unquoted-value-with-spaces'));
});

test('lint: unnecessary quotes and invalid key', () => {
  assert.ok(rules('A="simple"').includes('unnecessary-quotes'));
  assert.ok(rules('1BAD=2').includes('invalid-key'));
  assert.ok(rules('BROKEN="never closed').includes('unclosed-quote'));
});

test('lint: empty value and extra blank lines are info only', () => {
  const issues = lintEnv(parseEnv('A=\n\n\nB=2'));
  assert.ok(issues.some((i) => i.rule === 'empty-value' && i.severity === 'info'));
  assert.ok(issues.some((i) => i.rule === 'extra-blank-line' && i.severity === 'info'));
});

test('lint: example files flag real-looking secrets but not placeholders', () => {
  const bad = lintEnv(parseEnv('API_KEY=sk-live-9f8e7d6c5b4a3210'), { example: true });
  assert.ok(bad.some((i) => i.rule === 'possible-secret-in-example' && i.severity === 'error'));
  const ok = lintEnv(parseEnv('API_KEY=your-api-key-here\nDB_URL=<connection-string>'), { example: true });
  assert.ok(!ok.some((i) => i.rule === 'possible-secret-in-example'));
});

test('checkText adds the final-newline info', () => {
  const { issues } = checkText('A=1');
  assert.ok(issues.some((i) => i.rule === 'no-final-newline'));
  const clean = checkText('A=1\n');
  assert.equal(clean.issues.length, 0);
});

test('fix: spacing, quotes, duplicates and blank lines in one pass', () => {
  const input = [
    '# config',
    'API_KEY = "abc"',
    'api_key=def',
    '',
    '',
    'EMPTY=',
    'SPACED=hello world',
    'DUP=1',
    'DUP=2',
    '',
  ].join('\n');
  const { text, fixes } = fixEnv(input);
  assert.equal(text, [
    '# config',
    'API_KEY=abc',
    'api_key=def',
    '',
    'EMPTY=',
    'SPACED="hello world"',
    'DUP=1',
    '',
  ].join('\n'));
  const applied = fixes.map((f) => f.rule);
  assert.ok(applied.includes('delimiter-spacing'));
  assert.ok(applied.includes('unnecessary-quotes'));
  assert.ok(applied.includes('duplicate-key'));
  assert.ok(applied.includes('extra-blank-line'));
  assert.ok(applied.includes('unquoted-value-with-spaces'));
});

test('fix: --uppercase normalizes keys; clean files are unchanged', () => {
  assert.equal(fixEnv('abc=1\n', { uppercase: true }).text, 'ABC=1\n');
  const clean = 'A=1\nB="two words"\n';
  const { text, fixes } = fixEnv(clean);
  assert.equal(text, clean);
  assert.equal(fixes.length, 0);
});

test('diff: only-in-A, only-in-B, different and same keys', () => {
  const d = diffEnv('A=1\nB=2\nC=3\n', 'B=2\nC=changed\nD=4\n');
  assert.deepEqual(d.onlyInA, ['A']);
  assert.deepEqual(d.onlyInB, ['D']);
  assert.deepEqual(d.different, ['C']);
  assert.deepEqual(d.same, ['B']);
});

test('isPlaceholderValue and maskValue basics', () => {
  assert.equal(isPlaceholderValue('your-password-here'), true);
  assert.equal(isPlaceholderValue('xxxxxxxx'), true);
  assert.equal(isPlaceholderValue('${API_KEY}'), true);
  assert.equal(isPlaceholderValue('sk-live-9f8e7d6c5b'), false);
  assert.equal(maskValue(''), '(empty)');
  assert.equal(maskValue('ab'), '••');
  assert.equal(maskValue('supersecret'), 'su***');
});
