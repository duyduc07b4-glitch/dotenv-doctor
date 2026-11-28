// dotenv-doctor — parse, lint, fix and diff .env files. Zero dependencies.
//
// The parser is deliberately small and predictable: it understands
// comments, blank lines, `export KEY=value`, single/double quotes and
// trailing ` # comments` on unquoted values. It does NOT expand
// variables and never evaluates anything.

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_.]*$/;

/**
 * Parse .env text into entries:
 * { type: 'blank'|'comment'|'assignment'|'key-only'|'invalid', line, raw, … }
 */
export function parseEnv(text) {
  const entries = [];
  const lines = String(text).split('\n');
  lines.forEach((rawWithCr, i) => {
    const line = i + 1;
    const raw = rawWithCr.replace(/\r$/, '');
    const trimmed = raw.trim();
    if (trimmed === '') {
      entries.push({ type: 'blank', line, raw });
      return;
    }
    if (trimmed.startsWith('#')) {
      entries.push({ type: 'comment', line, raw });
      return;
    }
    let body = trimmed;
    let exported = false;
    if (body.startsWith('export ')) {
      exported = true;
      body = body.slice('export '.length).trimStart();
    }
    const eq = body.indexOf('=');
    if (eq === -1) {
      if (KEY_RE.test(body)) {
        entries.push({ type: 'key-only', line, raw, key: body, value: '', exported });
      } else {
        entries.push({ type: 'invalid', line, raw });
      }
      return;
    }
    const keyPart = body.slice(0, eq);
    const key = keyPart.trim();
    const spaceBeforeEq = /\s$/.test(keyPart);
    let rest = body.slice(eq + 1);
    const spaceAfterEq = /^\s/.test(rest);
    rest = rest.replace(/^\s+/, '');

    let value = '';
    let quote = 'none';
    let inlineComment = null;
    let malformed = false;
    if (rest.startsWith('"') || rest.startsWith("'")) {
      const q = rest[0];
      quote = q === '"' ? 'double' : 'single';
      const close = rest.indexOf(q, 1);
      if (close === -1) {
        value = rest.slice(1);
        malformed = true;
      } else {
        value = rest.slice(1, close);
        const tail = rest.slice(close + 1).trim();
        if (tail.startsWith('#')) inlineComment = tail.slice(1).trim();
      }
    } else {
      let v = rest;
      const ci = v.search(/\s#/);
      if (ci !== -1) {
        inlineComment = v.slice(ci).trim().replace(/^#\s*/, '');
        v = v.slice(0, ci);
      }
      value = v.trim();
    }
    entries.push({
      type: 'assignment', line, raw, key, value, quote, exported,
      spaceBeforeEq, spaceAfterEq, inlineComment, malformed,
    });
  });
  return entries;
}

const PLACEHOLDER_PATTERNS = [
  /^x+$/i,
  /^(your|my|the)[-_ ]/i,
  /placeholder/i,
  /example/i,
  /change[-_ ]?me/i,
  /^<.*>$/,
  /^\$\{.*\}$/,
  /^(todo|tbd|none|null|test|dummy|sample|fake)/i,
  /^0+$/,
  /^[-_]+$/,
];

/** Heuristic: does this value look like a placeholder rather than a real secret? */
export function isPlaceholderValue(value) {
  return PLACEHOLDER_PATTERNS.some((re) => re.test(value));
}

function needsQuotes(value) {
  return /[\s#]/.test(value);
}

/**
 * Lint parsed entries. Options:
 *   example — treat the file as a .env.example (flag real-looking secrets)
 *   sort    — also report keys that are out of alphabetical order
 * Returns [{ line, rule, severity: 'error'|'warning'|'info', message }].
 */
export function lintEnv(entries, opts = {}) {
  const issues = [];
  const push = (line, rule, severity, message) => issues.push({ line, rule, severity, message });
  const seen = new Map();
  let blankRun = 0;
  let prevKey = null;

  for (const e of entries) {
    if (e.type === 'blank') {
      blankRun++;
      if (blankRun > 1) push(e.line, 'extra-blank-line', 'info', 'more than one consecutive blank line');
      continue;
    }
    blankRun = 0;
    if (/[ \t]+$/.test(e.raw)) push(e.line, 'trailing-whitespace', 'warning', 'line ends with whitespace');
    if (e.type === 'comment') continue;
    if (e.type === 'invalid') {
      push(e.line, 'invalid-line', 'error', 'line is not a comment, blank line, or KEY=value assignment');
      continue;
    }

    const key = e.key;
    if (!KEY_RE.test(key)) push(e.line, 'invalid-key', 'error', `invalid key name: ${key === '' ? '(empty)' : key}`);
    if (/[a-z]/.test(key)) {
      push(e.line, 'lowercase-key', 'warning', `key ${key} is not UPPERCASE_SNAKE_CASE`);
    }
    if (seen.has(key)) {
      push(e.line, 'duplicate-key', 'error', `duplicate key ${key} (first defined on line ${seen.get(key)})`);
    } else {
      seen.set(key, e.line);
    }
    if (opts.sort && prevKey !== null && key < prevKey) {
      push(e.line, 'unordered-key', 'info', `key ${key} is out of alphabetical order`);
    }
    prevKey = key;

    if (e.type === 'key-only') {
      push(e.line, 'key-without-value', 'warning', `key ${key} has no value`);
      continue;
    }

    if (e.spaceBeforeEq || e.spaceAfterEq) {
      push(e.line, 'delimiter-spacing', 'warning', 'whitespace around the = delimiter');
    }
    if (e.malformed) {
      push(e.line, 'unclosed-quote', 'error', `value for ${key} opens a quote that never closes`);
    }
    if (e.quote === 'none') {
      if (e.value === '') {
        push(e.line, 'empty-value', 'info', `key ${key} has an empty value`);
      } else if (/\s/.test(e.value)) {
        push(e.line, 'unquoted-value-with-spaces', 'error', `value for ${key} contains spaces but is not quoted`);
      }
    } else if (e.value !== '' && !needsQuotes(e.value)) {
      push(e.line, 'unnecessary-quotes', 'warning', `value for ${key} is quoted but does not need quotes`);
    }
    if (opts.example && e.value !== '' && !isPlaceholderValue(e.value)) {
      push(e.line, 'possible-secret-in-example', 'error', `value for ${key} looks like a real secret in an example file`);
    }
  }
  return issues;
}

/** Lint raw text (adds the final-newline check on top of lintEnv). */
export function checkText(text, opts = {}) {
  const entries = parseEnv(text);
  const issues = lintEnv(entries, opts);
  if (text.length > 0 && !text.endsWith('\n')) {
    issues.push({
      line: entries.length,
      rule: 'no-final-newline',
      severity: 'info',
      message: 'file does not end with a newline',
    });
  }
  return { entries, issues };
}

/**
 * Apply the safe fixes: delimiter spacing, unnecessary quotes, quoting
 * values with spaces, duplicate keys (first wins), extra blank lines,
 * trailing whitespace, final newline. Options: { uppercase }.
 * Returns { text, fixes: [{ line, rule }] }.
 */
export function fixEnv(text, opts = {}) {
  const entries = parseEnv(text);
  const seen = new Set();
  const out = [];
  const fixes = [];
  let blankRun = 0;

  for (const e of entries) {
    if (e.type === 'blank') {
      blankRun++;
      if (blankRun > 1) {
        fixes.push({ line: e.line, rule: 'extra-blank-line' });
        continue;
      }
      out.push('');
      continue;
    }
    blankRun = 0;
    if (e.type === 'comment' || e.type === 'invalid') {
      const trimmed = e.raw.replace(/[ \t]+$/, '');
      if (trimmed !== e.raw) fixes.push({ line: e.line, rule: 'trailing-whitespace' });
      out.push(trimmed);
      continue;
    }
    const key = opts.uppercase ? e.key.toUpperCase() : e.key;
    if (opts.uppercase && key !== e.key) fixes.push({ line: e.line, rule: 'lowercase-key' });
    if (seen.has(key)) {
      fixes.push({ line: e.line, rule: 'duplicate-key' });
      continue;
    }
    seen.add(key);
    if (e.type === 'key-only') {
      out.push(`${e.exported ? 'export ' : ''}${key}`);
      continue;
    }
    let { value, quote } = e;
    if (e.spaceBeforeEq || e.spaceAfterEq) fixes.push({ line: e.line, rule: 'delimiter-spacing' });
    if (quote !== 'none' && value !== '' && !needsQuotes(value)) {
      quote = 'none';
      fixes.push({ line: e.line, rule: 'unnecessary-quotes' });
    } else if (quote === 'none' && /\s/.test(value) && !value.includes('"')) {
      quote = 'double';
      fixes.push({ line: e.line, rule: 'unquoted-value-with-spaces' });
    }
    let rendered = value;
    if (quote === 'double') rendered = `"${value}"`;
    else if (quote === 'single') rendered = `'${value}'`;
    let line = `${e.exported ? 'export ' : ''}${key}=${rendered}`;
    if (e.inlineComment) line += ` # ${e.inlineComment}`;
    out.push(line);
  }

  let result = out.join('\n');
  if (result !== '' && !result.endsWith('\n')) result += '\n';
  return { text: result, fixes };
}

function keyMap(text) {
  const map = new Map();
  for (const e of parseEnv(text)) {
    if (e.type === 'assignment' || e.type === 'key-only') map.set(e.key, e.value);
  }
  return map;
}

/**
 * Compare two .env texts by key. Values are only ever compared,
 * never returned in full — `different` lists key names only.
 */
export function diffEnv(textA, textB) {
  const a = keyMap(textA);
  const b = keyMap(textB);
  const onlyInA = [];
  const onlyInB = [];
  const different = [];
  const same = [];
  for (const [k, v] of a) {
    if (!b.has(k)) onlyInA.push(k);
    else if (b.get(k) !== v) different.push(k);
    else same.push(k);
  }
  for (const k of b.keys()) if (!a.has(k)) onlyInB.push(k);
  return { onlyInA, onlyInB, different, same };
}

/** Mask a value for display: first two characters + *** (never the full secret). */
export function maskValue(value) {
  if (value === '') return '(empty)';
  if (value.length <= 2) return '••';
  return `${value.slice(0, 2)}***`;
}
