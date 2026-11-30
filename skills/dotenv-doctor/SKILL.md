---
name: dotenv-doctor
description: Lint, safely auto-fix and diff dotenv files — catching duplicate keys, unquoted values with spaces, unclosed quotes, invalid keys and real-looking secrets hiding in an example file, and reporting drift between an env file and its example without ever printing a full secret. Use when reviewing or cleaning an env file, keeping an example file honest, or gating env changes in CI. Never use it for variable expansion, multi-line values, or as a guarantee that a flagged or unflagged value is or is not a real secret.
---

# dotenv-doctor

`dotenv-doctor` is a doctor for `.env` files — it diagnoses, treats
and compares them. It catches the failures that stay silent in hand
edited env files: a duplicated key where one value is dead, an
unquoted value with spaces that strict parsers truncate or misread,
a real API key pasted into `.env.example` and committed, and drift
between `.env` and `.env.example` that crashes the next teammate's
app on a missing variable. Safe problems are fixed automatically;
diffs never print a full secret.

Requires Node.js ≥ 18. Zero dependencies, fully offline. Not on
npm — run it in place from a clone of the repository.

## When to use

- Checking an env file before committing it or in a CI gate —
  `check` exits 1 on any error or warning.
- Auditing an `.env.example` file for values that look like real
  secrets rather than placeholders, with `check --example`.
- Applying the safe fixes (duplicate keys, spacing, quoting,
  trailing whitespace, blank lines) in one pass with `fix`.
- Comparing an env file with its example, or two environments,
  to find keys that exist on only one side or hold different
  values — without leaking values into logs.

## When NOT to use

- Variable expansion or multi-line values — the parser is
  intentionally small; `${VAR}` is treated as literal text, and
  `export` prefix variants beyond the standard one are not handled.
- Unsafe problems — unclosed quotes and invalid keys are reported,
  never rewritten; `fix` never invents values and never changes
  the wording of comments.
- Treating the placeholder heuristic as proof — anything that does
  not look like a placeholder (`your-…`, `<…>`, `${…}`, `changeme`,
  `xxxx`, …) is flagged as a possible secret in example mode, and
  the reverse can also miss; review flagged lines in both
  directions instead of trusting the heuristic blindly.

## Commands

Run from the repository clone:

```bash
node src/cli.js check sample.env                            # diagnose; exit 1 on any error or warning
node src/cli.js check --json sample.env                     # machine-readable output
node src/cli.js check --sort sample.env                     # also report keys out of alphabetical order
node src/cli.js check --example sample.env.example          # flag real-looking secrets in an example file
node src/cli.js fix sample.env                              # print the fixed file to stdout
node src/cli.js fix --uppercase sample.env                  # also normalise keys to UPPERCASE_SNAKE_CASE
node src/cli.js fix --write sample.env                      # rewrite the file in place with the safe fixes
node src/cli.js diff sample.env sample.env.example          # compare keys and values; exit 1 when they differ
node src/cli.js diff --values sample.env other.env          # also show masked values such as fi***
node src/cli.js -h                                          # help
```

Exit codes, verified below: `check` and `diff` exit `0` when
clean or identical and `1` when problems or differences are
found; `fix` exits `0` on success (it reports on stderr how many
fixes would be applied, or were applied with `--write`); usage
errors and unreadable files exit `2`.

## Rules

| Rule | Severity | Auto-fix |
| --- | --- | --- |
| `duplicate-key` | error | yes — first definition wins |
| `unquoted-value-with-spaces` | error | yes — wraps in double quotes |
| `unclosed-quote` | error | no |
| `invalid-key` / `invalid-line` | error | no |
| `possible-secret-in-example` | error, example mode only | no |
| `lowercase-key` | warning | yes, with `--uppercase` |
| `delimiter-spacing` | warning | yes |
| `unnecessary-quotes` | warning | yes |
| `key-without-value` | warning | no |
| `trailing-whitespace` | warning | yes |
| `empty-value`, `extra-blank-line`, `unordered-key` (with `--sort`), `no-final-newline` | info | yes for blank lines |

## Verified behavior (smoke-tested 30/11/2026, fictional data)

- `check` on a fictional file with a duplicated key, an unquoted
  value with spaces, a lowercase key and an empty value reported
  all four findings with line numbers and rules, exiting 1;
  `--json` printed the same findings as structured data, `--sort`
  added the out-of-order finding, and a clean file printed OK and
  exited 0.
- `check --example` on a fictional example file holding a
  random-looking value flagged `possible-secret-in-example` and
  exited 1, while placeholder values in the same run were accepted.
- `fix` on a file with a duplicate key and an unquoted spaced
  value printed the deduplicated file with the value double
  quoted; `--uppercase` also uppercased the lowercase key, and
  `--write` rewrote a copy in place reporting 2 fixes.
- `diff` between two fictional files listed the keys only in
  each file and the keys with different values, exiting 1;
  `--values` showed only masked values (first two characters
  plus `***`); identical files exited 0. A missing file and an
  unknown command both exited 2.

## Library use

```js
import { checkText, fixEnv, diffEnv } from './src/dotenv.js';

checkText('A=1\nA=2\n').issues;
// [{ line: 2, rule: 'duplicate-key', severity: 'error', ... }]
fixEnv('KEY = "abc"\n').text;    // 'KEY=abc\n'
diffEnv('A=1\n', 'A=1\nB=2\n');  // { onlyInA: [], onlyInB: ['B'], ... }
```

## Limitations

Honest list:

- The parser is intentionally small — no variable expansion
  (`${VAR}` is literal text), no multi-line values, no `export`
  prefix variants beyond the standard one.
- Placeholder detection is a heuristic — review flagged lines
  instead of trusting it blindly, in both directions.
- Fix never invents values and never touches the wording of
  comments; unsafe problems (unclosed quotes, invalid keys) are
  reported, not rewritten.
