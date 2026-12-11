#!/usr/bin/env node
// Measures the React Compiler rule findings without enforcing them.
//
// The regular guard (`lint:hooks`) only enforces rules-of-hooks and
// exhaustive-deps. This probe applies the full recommended set read-only and
// prints a summary per rule, so the remaining debt can be tracked over time.
// It always exits 0: it is a measurement, not a gate.
//
// Usage:
//   npm run lint:compiler                 # summary for src
//   npm run lint:compiler -- --list       # one line per finding
//   npm run lint:compiler -- src/App.tsx  # limit to a path

import { ESLint } from 'eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import path from 'node:path';
import tseslint from 'typescript-eslint';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const list = args.includes('--list');
const patterns = args.filter((arg) => !arg.startsWith('--'));

const eslint = new ESLint({
  cwd: root,
  errorOnUnmatchedPattern: false,
  overrideConfigFile: true,
  overrideConfig: [
    {
      ignores: ['dist/**', 'dist-electron/**', 'release/**', 'node_modules/**', 'artifacts/**'],
    },
    {
      files: ['**/*.{ts,tsx}'],
      languageOptions: { parser: tseslint.parser },
      plugins: { 'react-hooks': reactHooks },
      rules: { ...reactHooks.configs.recommended.rules },
    },
  ],
});

const results = await eslint.lintFiles(patterns.length > 0 ? patterns : ['src']);

const counts = new Map();
const findings = [];
for (const result of results) {
  for (const message of result.messages) {
    const rule = message.ruleId ?? '(parse error)';
    counts.set(rule, (counts.get(rule) ?? 0) + 1);
    findings.push({
      file: path.relative(root, result.filePath).split(path.sep).join('/'),
      line: message.line,
      column: message.column,
      rule,
      text: message.message.split('\n')[0],
    });
  }
}

const total = findings.length;
console.log(`React Compiler probe: ${total} findings in ${results.length} files`);

for (const [rule, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(count).padStart(4)}  ${rule}`);
}

if (list) {
  console.log('');
  for (const finding of findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
    console.log(`  ${finding.file}:${finding.line}:${finding.column}  ${finding.rule}  ${finding.text}`);
  }
}
