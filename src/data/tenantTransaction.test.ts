import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('transaction pooling SQL boundary', () => {
  it('uses transaction-local settings and unnamed statements in server code', () => {
    const root = new URL('../', import.meta.url);
    const forbidden = [
      /(?:[`"']|;)\s*set\s+(?!local\s|transaction\s|constraints\s)(?:(?:session|role|schema|names|time\s+zone)\b|[a-z_][\w.]*\s*(?:to\b|=))/i,
      /\bset_config\s*\([^\n]+,\s*false\s*\)/i,
      /\.prepare\s*\(/,
      /(?:[`"']|;)\s*prepare\s+"?\w+"?\s*(?:\(|as\b)/i,
    ];
    const violations: string[] = [];
    for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.ts') || entry.name.endsWith('.test.ts')) continue;
      const file = join(entry.parentPath, entry.name);
      if (/\/(?:demo|test)\//.test(file) || ['demo.ts', 'seed.ts'].includes(entry.name)) continue;
      const source = readFileSync(file, 'utf8');
      if (forbidden.some((pattern) => pattern.test(source))) violations.push(file);
    }
    expect(violations).toEqual([]);
  });
});
