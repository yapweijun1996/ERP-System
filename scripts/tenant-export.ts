import { parseArgs } from 'node:util';
import { isAbsolute } from 'node:path';
import { exportTenant, TenantExportError } from '../src/data/tenantExport';

process.umask(0o077);

const usage = 'Usage: npm run tenant:export -- --group <Pomelo ID> --database <placed database> --output <new absolute directory> --reviewed';

async function main() {
  const { values, tokens } = parseArgs({
    options: {
      group: { type: 'string' }, database: { type: 'string' }, output: { type: 'string' },
      reviewed: { type: 'boolean' }, help: { type: 'boolean' },
    },
    tokens: true,
  });
  if (values.help) { console.log(usage); return; }
  const { group, database, output, reviewed } = values;
  if (!reviewed || !group || group.trim() !== group || group.length > 256 || !database
    || !output || !isAbsolute(output) || tokens.length !== 4) throw new TenantExportError(usage);
  const manifest = await exportTenant({ group, database, output });
  console.log(`Verified ERP export. Restored ${manifest.tables.length} tables on PostgreSQL 16 with matching row counts.`);
  if (manifest.documents.filesystemConfigured) {
    console.log(`Filesystem document storage configured. Verified ${manifest.documents.files.length} files.`);
  }
}

try {
  await main();
} catch (error) {
  // Never echo a connection string, command line, database row or upstream error.
  console.error(error instanceof TenantExportError ? error.message : usage);
  process.exitCode = 1;
}
