# dotenv-doctor

**A doctor for your `.env` files: diagnose, treat, and compare — with zero dependencies.**
Catches duplicate keys, values that silently break parsers, and real secrets
hiding in `.env.example` — then fixes the safe ones automatically.

![node](https://img.shields.io/badge/node-%3E%3D18-green)
![dependencies](https://img.shields.io/badge/dependencies-0-blue)
![license](https://img.shields.io/badge/license-MIT-blue)

## The problem

`.env` files are edited by hand, copied between machines, and committed by
accident. The failures are silent:

- A **duplicated key** means one of your two values is dead — which one wins
  depends on the parser.
- An **unquoted value with spaces** (`MSG=hello world`) is truncated or
  misread by strict parsers.
- A **real API key pasted into `.env.example`** gets committed to git and
  lives in the history forever.
- `.env` and `.env.example` **drift apart**, and the new teammate's app
  crashes on a missing variable three deploys later.

dotenv-doctor checks all of this in one `npx` call, fixes what is safe to
fix, and diffs two files **without ever printing a full secret**.

## Quick start

```bash
# diagnose
npx dotenv-doctor check .env
# .env:7 error [duplicate-key] duplicate key API_KEY (first defined on line 3)
# .env:12 error [unquoted-value-with-spaces] value for MSG contains spaces but is not quoted

# treat (prints to stdout; add --write to save in place)
npx dotenv-doctor fix --write .env

# keep the example file honest
npx dotenv-doctor check --example .env.example
npx dotenv-doctor diff .env .env.example
```

## Commands

| Command | Description |
|---|---|
| `check [--example] [--sort] [--json] <file...>` | Lint files; exit 1 on any error or warning |
| `fix [--uppercase] [--write] <file>` | Print the fixed file, or rewrite it with `--write` |
| `diff [--values] <fileA> <fileB>` | Compare keys/values; exit 1 when they differ |

`--values` in diff shows only masked values (`sk***`), never full secrets.

## Rules

| Rule | Severity | Auto-fix |
|---|---|---|
| `duplicate-key` | error | ✔ (first definition wins) |
| `unquoted-value-with-spaces` | error | ✔ (wraps in double quotes) |
| `unclosed-quote` | error | — |
| `invalid-key` / `invalid-line` | error | — |
| `possible-secret-in-example` | error (`--example` only) | — |
| `lowercase-key` | warning | ✔ with `--uppercase` |
| `delimiter-spacing` | warning | ✔ |
| `unnecessary-quotes` | warning | ✔ |
| `key-without-value` | warning | — |
| `trailing-whitespace` | warning | ✔ |
| `empty-value`, `extra-blank-line`, `unordered-key` (`--sort`), `no-final-newline` | info | ✔ (blank lines) |

The example-file check uses placeholder heuristics (`your-…`, `<…>`,
`${…}`, `changeme`, `xxxx`, …) — anything that does **not** look like a
placeholder is treated as a possible real secret.

## Library API

```js
import { checkText, fixEnv, diffEnv } from 'dotenv-doctor';

const { issues } = checkText('A=1\nA=2\n');
// issues: [{ line: 2, rule: 'duplicate-key', severity: 'error', … }]

fixEnv('KEY = "abc"\n').text;   // 'KEY=abc\n'
diffEnv('A=1\n', 'A=1\nB=2\n'); // { onlyInA: [], onlyInB: ['B'], … }
```

## How it differs

- **Node-native**: the well-known linter in this space is a Rust binary;
  dotenv-doctor runs anywhere Node runs, straight from `npx`, and doubles
  as a library for your own tooling and CI scripts.
- **check + fix + diff in one tool**, including the `.env` ↔ `.env.example`
  drift check other linters don't do.
- **Secret-safe output**: values are never echoed in full — diffs mask them.

## Limitations

- The parser is intentionally small: no variable expansion (`${VAR}` is
  treated as literal text), no multi-line values, no `export` prefix
  variants beyond the standard one.
- Placeholder detection is a heuristic — review flagged lines instead of
  trusting it blindly, in both directions.
- Fix never invents values and never touches comments' wording; unsafe
  problems (unclosed quotes, invalid keys) are reported, not rewritten.

## Roadmap

- `--format sarif` for code-scanning dashboards
- A GitHub Action wrapper
- Ignore comments (`# dotenv-doctor-ignore-next-line`)

## Sponsors

dotenv-doctor is free and MIT-licensed. If it keeps a secret out of your
git history, consider sponsoring its development on GitHub Sponsors.

## License

MIT © Nguyen Duy Duc
