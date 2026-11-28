#!/usr/bin/env node
// dotenv-doctor CLI — check, fix and diff .env files.
import { readFileSync, writeFileSync } from 'node:fs';
import { checkText, fixEnv, diffEnv, maskValue, parseEnv } from './dotenv.js';

const USAGE = `dotenv-doctor — lint, fix and diff .env files

Usage:
  dotenv-doctor check [--example] [--sort] [--json] <file...>
  dotenv-doctor fix [--uppercase] [--write] <file>
  dotenv-doctor diff [--values] <fileA> <fileB>

Commands:
  check   report problems; exit 1 when any error or warning is found
          --example  treat files as .env.example (flag real-looking secrets)
          --sort     also report keys that are out of alphabetical order
  fix     print the fixed file to stdout, or rewrite it with --write
  diff    compare two files by key; exit 1 when they differ
          --values   also show masked values (first 2 chars + ***)

Options:
  --json    machine-readable output (check only)
  -h        show this help`;

function fail(message) {
  console.error(`error: ${message}`);
  console.error('Run `dotenv-doctor -h` for usage.');
  process.exit(2);
}

function read(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (err) {
    fail(`cannot read ${file}: ${err.message}`);
  }
}

function cmdCheck(args, flags) {
  if (args.length === 0) fail('check needs at least one file');
  let failed = false;
  const report = [];
  for (const file of args) {
    const { issues } = checkText(read(file), { example: flags.example, sort: flags.sort });
    report.push({ file, issues });
    if (issues.some((i) => i.severity === 'error' || i.severity === 'warning')) failed = true;
    if (!flags.json) {
      if (issues.length === 0) {
        console.log(`${file}: OK`);
      } else {
        for (const i of issues) console.log(`${file}:${i.line} ${i.severity} [${i.rule}] ${i.message}`);
      }
    }
  }
  if (flags.json) console.log(JSON.stringify(report, null, 2));
  process.exit(failed ? 1 : 0);
}

function cmdFix(args, flags) {
  if (args.length !== 1) fail('fix needs exactly one file');
  const file = args[0];
  const { text, fixes } = fixEnv(read(file), { uppercase: flags.uppercase });
  if (flags.write) {
    writeFileSync(file, text);
    console.log(`${file}: applied ${fixes.length} fix(es)`);
    for (const f of fixes) console.log(`  line ${f.line}: ${f.rule}`);
  } else {
    process.stdout.write(text);
    if (fixes.length > 0) console.error(`${file}: ${fixes.length} fix(es) would be applied (use --write to save)`);
  }
}

function cmdDiff(args, flags) {
  if (args.length !== 2) fail('diff needs exactly two files');
  const [fileA, fileB] = args;
  const textA = read(fileA);
  const textB = read(fileB);
  const d = diffEnv(textA, textB);
  const valuesA = new Map(parseEnv(textA).filter((e) => e.key).map((e) => [e.key, e.value]));
  const valuesB = new Map(parseEnv(textB).filter((e) => e.key).map((e) => [e.key, e.value]));
  const show = (k) => (flags.values ? `  (${maskValue(valuesA.get(k) ?? '')} vs ${maskValue(valuesB.get(k) ?? '')})` : '');

  let differs = false;
  if (d.onlyInA.length) {
    differs = true;
    console.log(`only in ${fileA}:`);
    for (const k of d.onlyInA) console.log(`  ${k}${flags.values ? `  (${maskValue(valuesA.get(k) ?? '')})` : ''}`);
  }
  if (d.onlyInB.length) {
    differs = true;
    console.log(`only in ${fileB}:`);
    for (const k of d.onlyInB) console.log(`  ${k}${flags.values ? `  (${maskValue(valuesB.get(k) ?? '')})` : ''}`);
  }
  if (d.different.length) {
    differs = true;
    console.log('different values:');
    for (const k of d.different) console.log(`  ${k}${show(k)}`);
  }
  if (!differs) console.log(`${fileA} and ${fileB} have the same keys and values`);
  process.exit(differs ? 1 : 0);
}

function main(argv) {
  const flags = {
    json: argv.includes('--json'),
    example: argv.includes('--example'),
    sort: argv.includes('--sort'),
    write: argv.includes('--write'),
    uppercase: argv.includes('--uppercase'),
    values: argv.includes('--values'),
  };
  const args = argv.filter((a) => !a.startsWith('--'));
  const [cmd, ...rest] = args;
  if (!cmd || cmd === '-h' || cmd === '--help') {
    console.log(USAGE);
    return;
  }
  switch (cmd) {
    case 'check':
      cmdCheck(rest, flags);
      return;
    case 'fix':
      cmdFix(rest, flags);
      return;
    case 'diff':
      cmdDiff(rest, flags);
      return;
    default:
      fail(`unknown command: ${cmd}`);
  }
}

main(process.argv.slice(2));
