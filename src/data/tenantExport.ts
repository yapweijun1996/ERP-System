import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { appendFile, copyFile, mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { Client } from 'pg';
import { pomeloCompanyScope } from '../auth/pomelo';
import { assertTenantAvailable, createTenantPlacementResolver, tenantIdentifier } from './tenantPlacement';

const exec = promisify(execFile);
const DUMP = 'erp.dump';
const REHEARSAL = { database: 'postgres', user: 'postgres', port: 5432 };

export class TenantExportError extends Error {}

interface ExportRequest {
  group: string;
  database: string;
  output: string;
}

interface TableCount {
  name: string;
  rows: number;
}

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TenantExportError(message);
}

function program(name: string) {
  const dir = process.env.ERP_EXPORT_PG_BIN;
  return dir ? join(dir, name) : name;
}

// Explicit libpq settings prevent an inherited PGDATABASE, PGSERVICE or
// PGHOSTADDR from redirecting either side of the rehearsal.
function pgEnv(host: string, pgPort: number, db: string, role: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH, LC_ALL: 'C', PGHOST: host, PGPORT: String(pgPort),
    PGDATABASE: db, PGUSER: role, PGCONNECT_TIMEOUT: '10',
  };
}

async function artifact(directory: string, file: string) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(join(directory, file))) {
    bytes += chunk.length;
    hash.update(chunk);
  }
  return { file, bytes, sha256: hash.digest('hex') };
}

async function inventory(client: Client, group: string): Promise<TableCount[]> {
  const { masterFn, companyFn } = pomeloCompanyScope(group);
  const { rows } = await client.query(`
    select (select count(*) from erp.master) = 1
       and exists (select 1 from erp.master where master_fn = $1)
       and exists (select 1 from erp.company where master_fn = $1 and company_fn = $2)
       and exists (select 1 from erp.system_state where key = 'pomelo_company' and value = to_jsonb($3::text))
       as bound`, [masterFn, companyFn, group]);
  check(rows[0].bound, 'Expected one matching ERP Master, main company and Pomelo binding.');
  const tables = await client.query<{ name: string; kind: string; columns: string[] }>(`
    select c.relname as name, c.relkind as kind, array_agg(a.attname::text) as columns
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where n.nspname = 'erp' and c.relkind in ('r','p','f','m')
     group by c.oid, c.relname, c.relkind order by c.relname collate "C"`);
  const counts: TableCount[] = [];
  for (const { name, kind, columns } of tables.rows) {
    check(kind === 'r', 'Review non-ordinary ERP relations before exporting.');
    const identifier = tenantIdentifier(name);
    const violations: string[] = [];
    if (columns.includes('master_fn')) violations.push('master_fn <> $1');
    for (const key of ['company_fn', 'active_company_fn']) {
      if (columns.includes(key)) {
        violations.push(`${key} is not null and ${key} not in (select company_fn from erp.company where master_fn = $1)`);
      }
    }
    // Check even tables whose scope keys are not foreign keys. Never filter
    // offending rows out of a dump and call the result a whole-group export.
    const invalid = violations.length ? `bool_or(${violations.join(' or ')})` : 'false';
    const result = await client.query(`select count(*) as total, ${invalid} as invalid from only erp.${identifier}`,
      violations.length ? [masterFn] : []);
    const count = Number(result.rows[0].total);
    check(!result.rows[0].invalid && Number.isSafeInteger(count), 'Invalid group scope or row count in ERP data.');
    counts.push({ name, rows: count });
  }
  return counts;
}

async function dumpSource(request: ExportRequest, output: string) {
  const { ERP_EXPORT_USER: role, ERP_EXPORT_PASSWORD: password } = process.env;
  check(role && password, 'Supply the dedicated export role through ERP_EXPORT_USER and ERP_EXPORT_PASSWORD.');
  const resolver = createTenantPlacementResolver();
  const placement = await resolver.resolveTenantPlacement(request.group);
  assertTenantAvailable(placement);
  check(placement.database === request.database && placement.companyId === request.group && placement.schema === 'erp',
    'The reviewed database does not match the group placement.');
  const url = placement.connection.connectionString ? new URL(placement.connection.connectionString) : undefined;
  const host = url ? url.hostname.replace(/^\[|\]$/g, '') : placement.connection.host;
  const pgPort = url ? Number(url.port || 5432) : placement.connection.port;
  check(host && pgPort, 'Incomplete placement endpoint.');
  const { ssl } = placement.connection;
  const client = new Client({
    host, port: pgPort, user: role, password, database: request.database, ssl,
    connectionTimeoutMillis: 10_000, options: '-c default_transaction_read_only=on -c search_path=pg_catalog',
  });
  try {
    await client.connect();
    await client.query('begin isolation level repeatable read read only');
    // Any partial RLS view must fail, including on a table with no visible rows.
    await client.query('set local row_security = off');
    const { rows: [source] } = await client.query(`
      select current_database() as db, transaction_timestamp() as captured,
             pg_export_snapshot() as snapshot, current_setting('server_version') as version`);
    check(source.db === request.database, 'Unexpected source database.');
    const counts = await inventory(client, request.group);
    await mkdir(output, { mode: 0o700 });
    const env = {
      ...pgEnv(host, pgPort, request.database, role), PGPASSWORD: password,
      PGOPTIONS: '-c default_transaction_read_only=on',
      PGSSLMODE: ssl === undefined ? process.env.PGSSLMODE : ssl ? 'verify-full' : 'disable',
      PGSSLROOTCERT: process.env.ERP_TENANT_DB_SSLROOTCERT ?? process.env.PGSSLROOTCERT,
    };
    await exec(program('pg_dump'), [
      '--no-password', '--format=custom', '--schema=erp', '--strict-names', '--no-privileges', '--no-owner',
      '--snapshot', source.snapshot, '--file', join(output, DUMP),
    ], { env });
    return { counts, captured: source.captured as Date, version: source.version as string };
  } finally {
    // Closing the read-only transaction also releases the exported snapshot.
    await client.end();
  }
}

async function collectDocuments(client: Client, output: string) {
  const configured = process.env.DOCUMENT_STORAGE_FS_ROOT?.trim();
  const files: Awaited<ReturnType<typeof artifact>>[] = [];
  const invalid = await client.query(`
    select 1 from erp.document_version v
      left join erp.document_blob b on b.master_fn=v.master_fn and b.company_fn=v.company_fn and b.version_id=v.id
      where v.storage_backend = 'database'
        and (b.id is null or octet_length(b.content) <> v.size_bytes or encode(sha256(b.content),'hex') <> v.sha256)
      limit 1`);
  check(!invalid.rowCount, 'A database document is missing or failed its size or SHA-256 check.');
  let cursor = '0';
  for (;;) {
    const { rows } = await client.query(`
      select v.id, v.master_fn, v.company_fn, v.sha256, v.size_bytes, f.relative_path
        from erp.document_version v left join erp.document_file_location f
          on f.master_fn=v.master_fn and f.company_fn=v.company_fn and f.version_id=v.id
       where v.storage_backend='filesystem' and v.id > $1 order by v.id limit 100`, [cursor]);
    if (!rows.length) break;
    check(configured, 'Filesystem documents found. Mount the reviewed store and set DOCUMENT_STORAGE_FS_ROOT.');
    const root = await realpath(configured);
    for (const row of rows) {
      cursor = row.id;
      const segment = createHash('sha256').update(`${row.master_fn}\0${row.company_fn}`).digest('hex').slice(0, 16);
      const locator = row.relative_path;
      check(typeof locator === 'string' && locator.startsWith(`${segment}/${cursor}-`)
        && /^[0-9a-f]{16}\/\d+-[0-9a-f-]{36}\.bin$/.test(locator), 'Unexpected filesystem document locator.');
      const source = join(root, locator);
      check(await realpath(source) === source && (await stat(source)).isFile(), 'Unsafe document file or symlink.');
      const file = 'documents/' + locator;
      await mkdir(dirname(join(output, file)), { recursive: true, mode: 0o700 });
      await copyFile(source, join(output, file), constants.COPYFILE_EXCL);
      const item = await artifact(output, file);
      check(item.bytes === row.size_bytes && item.sha256 === row.sha256, 'Filesystem document verification failed.');
      files.push(item);
    }
  }
  return { filesystemConfigured: Boolean(configured), files };
}

// The rehearsal has no operator-selectable destination. A private Unix socket
// and empty listen_addresses keep even the temporary trust rule off TCP.
async function rehearse(output: string, group: string, expected: TableCount[]) {
  const scratch = await mkdtemp(join(await realpath(tmpdir()), 'erp-restore-'));
  const data = join(scratch, 'data');
  const { database, user, port } = REHEARSAL;
  const env = pgEnv(scratch, port, database, user);
  let started = false;
  try {
    check(Buffer.byteLength(scratch) <= 84 && !/['\\,\r\n]/.test(scratch), 'Use a short, private TMPDIR for the rehearsal socket.');
    await exec(program('initdb'), [
      '-D', data, '-U', user, '--no-locale', '--encoding=UTF8', '--auth-local=trust', '--auth-host=reject',
    ], { env });
    await appendFile(join(data, 'postgresql.conf'), `
listen_addresses = ''
unix_socket_directories = '${scratch}'
unix_socket_permissions = 0700
port = ${port}
`);
    await exec(program('pg_ctl'), ['-D', data, '-l', join(scratch, 'server.log'), '-w', 'start'], { env });
    started = true;
    const client = new Client({ host: scratch, port, database, user, ssl: false });
    try {
      await client.connect();
      const { rows: [server] } = await client.query(`
        select current_setting('server_version_num')::int / 10000 as major,
               current_setting('server_version') as version, to_regnamespace('erp') is null as clean`);
      check(server.major === 16 && server.clean, 'Restore requires a clean disposable PostgreSQL 16.');
      await exec(program('pg_restore'), [
        '--exit-on-error', '--no-owner', '--no-privileges', '--no-password', '-d', database, join(output, DUMP),
      ], { env });
      await client.query('begin read only');
      await client.query('set local search_path = pg_catalog');
      const actual = await inventory(client, group);
      check(actual.length === expected.length && actual.every(({ name, rows }, i) =>
        name === expected[i].name && rows === expected[i].rows), 'Restore failed the ERP table or row-count comparison.');

      // Export the verified restore to avoid keeping a source snapshot open
      // during CSV conversion. psql streams COPY locally, including bytea.
      await mkdir(join(output, 'csv'), { mode: 0o700 });
      const script = join(scratch, 'tables.sql');
      const copies = actual.map(({ name }) =>
        `\\copy (select * from only erp.${tenantIdentifier(name)}) to 'csv/${name}.csv' with (format csv, header true, encoding 'UTF8')`);
      await writeFile(script, [
        'begin read only;', "set local timezone = 'UTC';", "set local bytea_output = 'hex';", ...copies, 'commit;', '',
      ].join('\n'));
      const { stdout } = await exec(program('psql'), ['-X', '-w', '-v', 'ON_ERROR_STOP=1', '-f', script], { env, cwd: output });
      const copied = [...stdout.matchAll(/^COPY (\d+)$/gm)].map(match => Number(match[1]));
      check(copied.length === actual.length && copied.every((rows, i) => rows === actual[i].rows),
        'CSV export failed the row-count comparison.');
      const tables = [];
      for (const [i, table] of actual.entries()) {
        tables.push({
          ...expected[i], restoredRows: table.rows, csvRows: copied[i],
          ...await artifact(output, `csv/${table.name}.csv`),
        });
      }
      const documents = await collectDocuments(client, output);
      await client.query('commit');
      return { tables, documents, restore: { version: server.version as string, countsMatch: true } };
    } finally {
      await client.end();
    }
  } finally {
    if (started) await exec(program('pg_ctl'), ['-D', data, '-w', '-m', 'fast', 'stop'], { env });
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function exportTenant(request: ExportRequest) {
  let phase = 'checking export paths and PostgreSQL 16 tools';
  try {
    const parent = await realpath(dirname(request.output));
    const output = resolve(parent, basename(request.output));
    const repo = await realpath(process.cwd());
    check(output !== repo && !output.startsWith(repo + sep), 'Choose a new directory outside the repository.');
    for (const tool of ['pg_dump', 'pg_restore', 'psql', 'initdb', 'pg_ctl']) {
      const { stdout } = await exec(program(tool), ['--version']);
      check(/\(PostgreSQL\) 16\./.test(stdout), 'ERP_EXPORT_PG_BIN must point to the PostgreSQL 16 bin directory.');
    }
    phase = 'checking placement, RLS access, the new output directory and read-only snapshot';
    const source = await dumpSource(request, output);
    const dump = await artifact(output, DUMP);
    phase = 'restoring the dump, writing CSVs and verifying documents on disposable PostgreSQL 16';
    const verified = await rehearse(output, request.group, source.counts);
    phase = 'writing private checksums and manifest';
    const manifest = {
      formatVersion: 1, schema: 'erp', database: request.database,
      masterFn: pomeloCompanyScope(request.group).masterFn, capturedAt: source.captured,
      sourceVersion: source.version, dump, ...verified,
    };
    await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    const artifacts = [dump, ...verified.tables, ...verified.documents.files, await artifact(output, 'manifest.json')];
    await writeFile(join(output, 'SHA256SUMS'), artifacts.map(item => `${item.sha256}  ${item.file}\n`).join(''),
      { flag: 'wx', mode: 0o600 });
    return manifest;
  } catch (error) {
    if (error instanceof TenantExportError) throw error;
    const failure = error as { code?: unknown; cmd?: string };
    const code = typeof failure.code === 'string' && /^[A-Z0-9_]+$/.test(failure.code) ? failure.code : '';
    const tool = failure.cmd?.match(/(?:^|\/)(pg_dump|pg_restore|initdb|pg_ctl|psql) /)?.[1];
    const detail = tool || code;
    throw new TenantExportError(`ERP export failed while ${phase}${detail ? ' (' + detail + ')' : ''}. Do not distribute partial output.`);
  }
}
