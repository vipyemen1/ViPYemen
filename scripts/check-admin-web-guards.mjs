#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dir = join(root, 'src/components/admin');
const files = readdirSync(dir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));

// Dangerous unguarded patterns: property access directly on a possibly-undefined
// value followed by .length/.map/.join/.slice/.filter without optional chaining
// or an explicit Array.isArray guard on the same line.
const dangerous = [
  // direct .length on a property that may be undefined
  { re: /\b\w+\.\w+\.length\b(?!\s*\?\?)/, hint: 'unguarded .length on nested property' },
];

// Specific known-dangerous bare accesses that caused the crash.
const barePatterns = [
  /\.history\.length/,
  /\.phones\.join/,
  /\.phones\[/,
  /publishedTo\.length/,
  /byCategory\[/,
  /financeTotal\.toLocaleString/,
  /offers\.length/,
  /ads\.length/,
  /messages\.length/,
  /allMessages\.length/,
];

const failures = [];
for (const f of files) {
  const src = readFileSync(join(dir, f), 'utf8');
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    // skip comments
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    for (const pat of barePatterns) {
      if (pat.test(line)) {
        // allow if guarded by Array.isArray or optional chaining or ??
        const guarded =
          line.includes('Array.isArray') ||
          line.includes('?.') ||
          line.includes('??') ||
          line.includes('|| []') ||
          line.includes('|| 0') ||
          /length\s*===\s*0\s*\?/.test(line) ||
          /length\s*>\s*0/.test(line) ||
          /row\.history\s*&&/.test(line);
        if (!guarded) {
          failures.push(`${f}:${i + 1}: unguarded access matching ${pat} -> ${trimmed.slice(0, 120)}`);
        }
      }
    }
  });
}

// Also ensure AdminOverview and AdminPromotions use safe fallbacks.
const mustContain = [
  { file: 'AdminOverview.tsx', needle: 'safePending' },
  { file: 'AdminPromotions.tsx', needle: 'verificationHistory' },
];
for (const { file, needle } of mustContain) {
  const src = readFileSync(join(dir, file), 'utf8');
  if (!src.includes(needle)) failures.push(`${file}: missing guard token '${needle}'`);
}

console.log(`admin web guards: scanned ${files.length} files`);
if (failures.length) {
  console.error('GUARD FAILURES:');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('RESULT: no unguarded array accesses found in admin web components.');