import { execFile } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo, Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import { chromium } from 'playwright';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { roleTemplate } from '../auth/accessCatalog';
import { insertProvisionedCompanyRole } from '../modules/setup/platformProvisioning';
import { PomeloVerifier } from '../auth/pomelo';
import { PomeloTenantPlacementResolver, tenantTls, type TenantPlacementState } from '../data/tenantPlacement';
import { scramVerifier } from '../data/tenantProvisioning';
import { TenantPoolManager } from '../data/tenantPool';
import { createPlacedDb } from '../data/placedDb';
import { schema } from '../data/db';
import { createDocumentStorageRegistry, createManagedDocument } from '../modules/documents/storage';
import { createApp } from './app';
import { createPomeloSatellite } from './pomeloSatellite';

const exec = promisify(execFile);
const PG_BIN = process.env.ERP_TEST_PG_BIN ?? '/usr/lib/postgresql/16/bin';
const COMPANY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMPANY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DB_A = 't_' + COMPANY_A.replaceAll('-', '');
const DB_B = 't_' + COMPANY_B.replaceAll('-', '');
const tenantRole = (dbName: string) => 'erp_app_' + dbName.slice(2);
const PATH = '/api/hr/organization/business_unit';
const COMPANIES = '/api/settings/companies';
const SWITCH = '/api/auth/session/actions/switch-company';
const FEEDBACK = '/api/feedback';
const AGENT_FEEDBACK = '/api/agent/feedback';
const credentials = {
  postgres: randomBytes(24).toString('hex'),
  platform: randomBytes(24).toString('hex'),
  provisioner: randomBytes(24).toString('hex'),
  backup: randomBytes(24).toString('hex'),
  dev: randomBytes(24).toString('hex'),
  placement: randomBytes(24).toString('hex'),
};

// Independent platform-side implementation for the fixture.
function tenantPassword(database: string) {
  return createHmac('sha256', Buffer.from(credentials.placement, 'utf8'))
    .update('pomelo-db-role-v1:' + tenantRole(database)).digest('base64url');
}

async function listen(server: Server) {
  // Keep fixture listeners outside the high port range used by other local clusters.
  for (let attempt = 0; ; attempt++) {
    server.listen(randomInt(20000, 48000), '127.0.0.1');
    try {
      await once(server, 'listening');
      return (server.address() as AddressInfo).port;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE' || attempt >= 5) throw error;
    }
  }
}

async function stop(server: Server) {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

function authHeaders(response: Response): Record<string, string> {
  const pairs = response.headers.getSetCookie().map((value) => value.split(';')[0]);
  const csrf = pairs.find((value) => value.startsWith('erp_csrf='))?.slice('erp_csrf='.length);
  if (!csrf) throw new Error('Expected an ERP CSRF cookie');
  return { Cookie: pairs.join('; '), 'X-CSRF-Token': csrf };
}

describe.skipIf(process.env.ERP_TEST_TENANT_POSTGRES !== '1')('Pomelo HTTP and disposable PostgreSQL 16', () => {
  const states = new Map<string, TenantPlacementState>();
  const companies = new Map([[COMPANY_A, DB_A], [COMPANY_B, DB_B]]);
  const roles = new Map([['alpha', 'manager'], ['beta', 'superadmin'], ['staff', 'staff'], ['manager', 'manager']]);
  const pools = new TenantPoolManager();
  let pgDir: string | undefined;
  let clusterRunning = false;
  let pgPort: number;
  let api: Server | undefined;
  let upstream: Server | undefined;
  let platformDb: Pool | undefined;
  let resolver: PomeloTenantPlacementResolver;
  let base: string;
  let now = 0;
  let issuer: string;
  let oauthOutcome: 'allow' | 'deny' | 'refuse' = 'allow';
  let tlsEnv: { ERP_TENANT_DB_SSLROOTCERT: string; ERP_TENANT_DB_SSLMODE: string };
  const tickets = new Map<string, { ticketId: string; ticketNumber: string; status: string }>();
  const ticketRequests: Array<{ company: string; arguments: Record<string, unknown>; key: string }> = [];

  const admin = (database: string) => new Pool({
    host: '127.0.0.1', port: pgPort, database, ssl: tenantTls(tlsEnv), user: 'postgres', password: credentials.postgres,
  });

  const provisioner = (database: string) => new Pool({
    host: '127.0.0.1', port: pgPort, database, ssl: tenantTls(tlsEnv), user: 'provisioner', password: credentials.provisioner,
  });

  async function signIn(token: string) {
    return fetch(base + '/api/auth/pomelo/session', {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenant: COMPANY_B, companyId: COMPANY_B }),
    });
  }

  async function writeUnit(headers: Record<string, string>, code: string, extra = {}) {
    return fetch(base + PATH, {
      method: 'POST',
      headers: { ...headers, 'Idempotency-Key': `test-${code}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name: code, isActive: true, expectedVersion: 0, ...extra }),
    });
  }

  beforeAll(async () => {
    pgDir = await mkdtemp(join(tmpdir(), 'erp-pomelo-pg-'));
    const passwordFile = join(pgDir, 'password');
    await writeFile(passwordFile, credentials.postgres + '\n', { mode: 0o600 });
    const portProbe = createServer();
    pgPort = await listen(portProbe);
    await stop(portProbe);
    const dataDir = join(pgDir, 'data');
    await exec(join(PG_BIN, 'initdb'), [
      '-D', dataDir, '-U', 'postgres', '--auth-local=trust', '--auth-host=scram-sha-256',
      `--pwfile=${passwordFile}`, '--no-locale', '--encoding=UTF8',
    ]);
    await rm(passwordFile);
    const cert = join(dataDir, 'server.crt');
    await exec('openssl', [
      'req', '-new', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1',
      '-keyout', join(dataDir, 'server.key'), '-out', cert,
    ]);
    tlsEnv = { ERP_TENANT_DB_SSLROOTCERT: cert, ERP_TENANT_DB_SSLMODE: 'verify-full' };
    const hba = join(dataDir, 'pg_hba.conf');
    await writeFile(hba, `hostnossl ${DB_A},${DB_B} all 127.0.0.1/32 reject\n` + await readFile(hba, 'utf8'));
    await exec(join(PG_BIN, 'pg_ctl'), [
      '-D', dataDir, '-l', join(pgDir, 'postgres.log'),
      '-o', `-h 127.0.0.1 -p ${pgPort} -k ${pgDir} -c max_connections=20 -c ssl=on`, '-w', 'start',
    ]);
    clusterRunning = true;

    const control = admin('postgres');
    try {
      await control.query(`create role provisioner login createdb createrole password '${scramVerifier(credentials.provisioner)}'`);
      await control.query(`create role platform_app login password '${scramVerifier(credentials.platform)}'`);
      await control.query(`create role backup_reader login password '${scramVerifier(credentials.backup)}'`);
      await control.query('revoke all on database postgres, template1 from public');
      await control.query('grant connect on database postgres to provisioner');
    } finally {
      await control.end();
    }

    const owner = provisioner('postgres');
    try {
      await owner.query('create database platform');
      await owner.query('revoke all on database platform from public');
      await owner.query('grant connect on database platform to platform_app');
      const roleSql = await readFile('deploy/pomelo/roles.sql', 'utf8');
      for (const dbName of companies.values()) {
        await owner.query(`create database "${dbName}"`);
        const tenantAdmin = provisioner(dbName);
        try {
          const role = tenantRole(dbName);
          await tenantAdmin.query(roleSql);
          await tenantAdmin.query(roleSql); // Reconcile an existing role and schema as the same limited owner.
          await tenantAdmin.query(`alter role "${role}" password '${scramVerifier(tenantPassword(dbName))}'`);
          await tenantAdmin.query(`create table public.canary (value text); grant select on public.canary to "${role}"`);
          await tenantAdmin.query(`create schema other_app; create table other_app.canary (value text); grant select on other_app.canary to "${role}"`);
        } finally {
          await tenantAdmin.end();
        }
      }
    } finally {
      await owner.end();
    }

    await exec('npm', ['run', 'migrate'], { env: {
      ...process.env, DATABASE_URL: `postgresql://provisioner:${credentials.provisioner}@127.0.0.1:${pgPort}/platform`,
    } });
    const platformAdmin = provisioner('platform');
    try {
      await platformAdmin.query('revoke all on schema public from public');
      await platformAdmin.query('grant usage on schema public to platform_app');
      await platformAdmin.query('grant select, insert, update, delete on public.pomelo_session to platform_app');
    } finally {
      await platformAdmin.end();
    }
    platformDb = new Pool({
      host: '127.0.0.1', port: pgPort, database: 'platform', max: 2,
      user: 'platform_app', password: credentials.platform,
    });

    const pomelo = express();
    pomelo.use(['/apps/api/v1/me', '/apps/erp/oauth/token'], (req, res, next) => {
      if (base && req.get('origin') === base) {
        res.setHeader('Access-Control-Allow-Origin', base);
        res.setHeader('Access-Control-Allow-Headers', 'Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      }
      if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
      next();
    });
    const challenges = new Map<string, string>();
    pomelo.get('/apps/erp/oauth/authorize', (req, res) => {
      const q = req.query;
      if (q.client_id !== 'erp' || q.response_type !== 'code' || q.redirect_uri !== base + '/' ||
          q.resource !== issuer + '/apps/erp' || q.code_challenge_method !== 'S256' ||
          typeof q.state !== 'string' || !q.state || typeof q.code_challenge !== 'string' || !q.code_challenge) {
        res.sendStatus(400);
        return;
      }
      const callback = new URL(q.redirect_uri);
      callback.searchParams.set('state', q.state);
      if (oauthOutcome === 'deny') {
        callback.searchParams.set('error', 'access_denied');
      } else {
        const code = randomBytes(24).toString('hex');
        challenges.set(code, q.code_challenge);
        callback.searchParams.set('code', code);
      }
      res.redirect(callback.href);
    });
    pomelo.post('/apps/erp/oauth/token', express.urlencoded({ extended: false }), (req, res) => {
      const grant = req.body;
      const challenge = challenges.get(grant.code);
      challenges.delete(grant.code);
      if (grant.client_id !== 'erp' || grant.grant_type !== 'authorization_code' ||
          grant.redirect_uri !== base + '/' || grant.resource !== issuer + '/apps/erp' ||
          typeof grant.code_verifier !== 'string' ||
          createHash('sha256').update(grant.code_verifier).digest('base64url') !== challenge) {
        res.sendStatus(400);
        return;
      }
      res.json({ access_token: oauthOutcome === 'refuse' ? 'refused' : 'alpha',
        refresh_token: randomBytes(24).toString('hex'), expires_in: 3600 });
    });
    pomelo.get('/apps/api/v1/me', (req, res) => {
      const token = req.header('authorization')?.split(' ')[1] ?? '';
      const role = roles.get(token);
      if (!role) { res.sendStatus(401); return; }
      const companyId = token === 'beta' ? COMPANY_B : COMPANY_A;
      res.json({
        sub: token, company_id: companyId, company_name: companyId, app_id: 'erp', role,
        ...(token==='beta'?{}:{ company_slug: companyId }),
        scopes: token==='manager'?['pomelo.read']:['pomelo.read','pomelo.tickets.report'], name: 'Test User',
      });
    });
    pomelo.post('/mcp/c/:company', express.json(), (req, res) => {
      const token = req.header('authorization')?.split(' ')[1];
      const key = req.header('idempotency-key');
      const company = token === 'beta' ? COMPANY_B : COMPANY_A;
      if (!token || !roles.has(token) || req.params.company !== company || token === 'manager') {
        res.sendStatus(403);
        return;
      }
      if (!key || req.body.id !== key || req.body.method !== 'tools/call' || req.body.params?.name !== 'report_ticket') {
        res.sendStatus(400);
        return;
      }
      ticketRequests.push({ company, arguments: req.body.params.arguments, key });
      if (!tickets.has(key)) tickets.set(key, {
        ticketId: 'feedback-ticket-' + (tickets.size + 1),
        ticketNumber: 'TK-' + String(tickets.size + 1).padStart(4, '0'),
        status: 'open',
      });
      res.json({ jsonrpc: '2.0', id: key, result: { structuredContent: tickets.get(key) } });
    });
    pomelo.get('/internal/placements/:companyId', (req, res) => {
      if (req.header('authorization') !== `Bearer ${credentials.placement}` || req.header('x-pomelo-app') !== 'erp') { res.sendStatus(401); return; }
      const companyId = req.params.companyId;
      const database = companies.get(companyId);
      if (!database || req.query.app !== 'erp') { res.sendStatus(404); return; }
      res.json({
        companyId, database, schema: 'erp', role: tenantRole(database),
        host: '127.0.0.1', port: pgPort, state: states.get(companyId) ?? 'active',
      });
    });
    upstream = createServer(pomelo);
    issuer = `http://127.0.0.1:${await listen(upstream)}`;
    resolver = new PomeloTenantPlacementResolver(issuer, credentials.placement, tenantTls(tlsEnv), fetch, () => now);
    const db = drizzle(platformDb, { schema });
    const satellite = createPomeloSatellite(db, {
      pools, resolver, verifier: new PomeloVerifier(issuer, fetch, () => now),
      companyMcpUrl: issuer + '/mcp/c/{company_id}',
    });
    const webDist = join(pgDir, 'web');
    if (process.env.ERP_TEST_POMELO_WEB === '1') {
      const built = resolve(process.env.ERP_TEST_POMELO_WEB_DIST ?? 'web/dist');
      if (!existsSync(join(built, 'index.html'))) throw new Error('Build the Pomelo API web bundle before running the browser tests');
      await cp(built, webDist, { recursive: true });
      const index = join(webDist, 'index.html');
      const html = await readFile(index, 'utf8');
      await writeFile(index, html.replace(/(<meta name="pomelo-issuer" content=")[^"]+/, `$1${issuer}`));
    }
    api = createServer(createApp(db, { pomelo: satellite, webDist }));
    base = `http://127.0.0.1:${await listen(api)}`;
  }, 60_000);

  afterAll(async () => {
    if (api) await stop(api);
    if (upstream) await stop(upstream);
    await pools.close();
    await platformDb?.end();
    if (pgDir && clusterRunning) await exec(join(PG_BIN, 'pg_ctl'), ['-D', join(pgDir, 'data'), '-m', 'fast', '-w', 'stop']);
    if (pgDir) await rm(pgDir, { recursive: true, force: true });
  }, 60_000);

  it('migrates both companies, provisions stable users and routes business requests by server session', async () => {
    const [a1, a2, b] = await Promise.all([signIn('alpha'), signIn('alpha'), signIn('beta')]);
    expect([a1.status, a2.status, b.status]).toEqual([200, 200, 200]);
    const [aUser, repeatUser, bUser] = await Promise.all([a1.json(), a2.json(), b.json()]);
    expect(aUser.userId).toBe(repeatUser.userId);
    expect(aUser.activeCompanyFn).not.toBe(bUser.activeCompanyFn);
    const aHeaders = authHeaders(a1);
    const bHeaders = authHeaders(b);
    const written = await writeUnit(aHeaders, 'ALPHA');
    expect(await written.text()).toContain('ALPHA');
    expect(written.status).toBe(201);
    expect((await writeUnit(aHeaders, 'WRONG', { companyFn: bUser.activeCompanyFn })).status).toBe(400);
    const readA = await fetch(base + PATH + '?companyId=' + COMPANY_B, { headers: { ...aHeaders, 'X-Tenant-Key': COMPANY_B } });
    expect((await readA.json()).data).toEqual([expect.objectContaining({ code: 'ALPHA' })]);
    const readB = await fetch(base + PATH, { headers: bHeaders });
    expect(readB.status).toBe(200);
    expect((await readB.json()).data).toEqual([]);
    expect((await fetch(base + SWITCH, {
      method: 'POST', headers: { ...aHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ companyFn: bUser.activeCompanyFn }),
    })).status).toBe(403);
    const withAnotherBearer = await fetch(base + PATH, { headers: { ...aHeaders, Authorization: 'Bearer beta' } });
    expect((await withAnotherBearer.json()).data).toEqual([expect.objectContaining({ code: 'ALPHA' })]);
    expect((await fetch(base + '/api/auth/login', { method: 'POST' })).status).toBe(404);
    expect((await signIn('invalid')).status).toBe(401);
  }, 60_000);

  it('uses a restricted role, original migration journal and transaction-local RLS context', async () => {
    const signed = await signIn('alpha');
    expect(signed.status).toBe(200);
    const user = await signed.json();
    const placement = await resolver.resolveTenantPlacement(COMPANY_A);
    const direct = new Pool(placement.connection);
    try {
      expect((await direct.query(`select current_user, current_schema(), pg_get_userbyid(n.nspowner) as owner,
        pg_get_userbyid(d.datdba) as db_owner, has_database_privilege(d.oid, 'CREATE') as db_create,
        has_database_privilege(d.oid, 'TEMP') as db_temp, pg_get_userbyid(c.relowner) as table_owner,
        c.relrowsecurity, c.relforcerowsecurity, s.ssl
        from pg_namespace n join pg_class c on c.relnamespace = n.oid
        join pg_database d on d.datname = current_database()
        join pg_stat_ssl s on s.pid = pg_backend_pid()
        where n.nspname = 'erp' and c.relname = 'hr_business_unit'`)).rows).toEqual([{
        current_user: tenantRole(DB_A), current_schema: null, owner: 'provisioner', db_owner: 'provisioner',
        db_create: false, db_temp: false, table_owner: tenantRole(DB_A), relrowsecurity: true, relforcerowsecurity: true, ssl: true,
      }]);
      expect((await direct.query('select count(*)::int as count from erp.__drizzle_migrations')).rows[0].count).toBeGreaterThan(119);
      await expect(direct.query('select * from public.canary')).rejects.toMatchObject({ code: '42501' });
      await expect(direct.query('select * from other_app.canary')).rejects.toMatchObject({ code: '42501' });
      expect((await direct.query('select code from erp.hr_business_unit')).rows).toEqual([]);
    } finally {
      await direct.end();
    }
    for (const database of ['platform', DB_B]) {
      const wrongDatabase = new Pool({ ...placement.connection, database });
      try { await expect(wrongDatabase.query('select 1')).rejects.toMatchObject({ code: '42501' }); }
      finally { await wrongDatabase.end(); }
    }
    const wrongPassword = new Pool({ ...placement.connection, password: tenantPassword(DB_B) });
    try { await expect(wrongPassword.query('select 1')).rejects.toMatchObject({ code: '28P01' }); }
    finally { await wrongPassword.end(); }
    const placed = createPlacedDb(pools, {
      ...placement, connection: { ...placement.connection, options: '-c search_path=pg_catalog' },
    }, { masterFn: user.masterFn, companyFn: user.activeCompanyFn });
    const result = await placed.execute(sql`select current_schema(), code from hr_business_unit`);
    expect(result.rows).toEqual([{ current_schema: 'erp', code: 'ALPHA' }]);
    await expect(placed.transaction(async (tx) => {
      await tx.execute(sql`update hr_business_unit set code = 'ROLLBACK_ME'`);
      throw new Error('rollback check');
    })).rejects.toThrow('rollback check');
    expect((await placed.execute(sql`select code from hr_business_unit`)).rows).toEqual([{ code: 'ALPHA' }]);
  });

  it('assigns the staff role and replaces managed authority on a verified role change', async () => {
    const staff = await signIn('staff');
    expect(staff.status).toBe(200);
    const staffUser = await staff.json();
    const staffHeaders = authHeaders(staff);
    expect((await fetch(base + PATH, { headers: staffHeaders })).status).toBe(403);
    const manager = await signIn('manager');
    expect(manager.status).toBe(200);
    const managerUser = await manager.json();
    expect((await fetch(base + PATH, { headers: authHeaders(manager) })).status).toBe(200);
    roles.set('manager', 'staff');
    const downgraded = await signIn('manager');
    expect(downgraded.status).toBe(200);
    expect((await downgraded.json()).userId).toBe(managerUser.userId);
    expect(staffUser.userId).not.toBe(managerUser.userId);
    expect((await fetch(base + PATH, { headers: authHeaders(manager) })).status).toBe(403);
  });

  it('lets managers create and switch companies only inside their bound group', async () => {
    roles.set('second', 'manager');
    roles.set('admin', 'staff');
    const owner = await signIn('alpha');
    const main = await owner.json();
    const ownerHeaders = authHeaders(owner);
    const second = authHeaders(await signIn('second'));
    const secondMain = authHeaders(await signIn('second'));
    const legacy = await signIn('admin');
    const adminHeaders = authHeaders(legacy);
    const { userId } = await legacy.json();
    // Reproduce a pre-upgrade manager's managed Company Admin assignment.
    const scope = { masterFn: main.masterFn, companyFn: main.activeCompanyFn };
    const placed = createPlacedDb(pools, await resolver.resolveTenantPlacement(COMPANY_A), scope);
    await placed.transaction(async tx => {
      const template = roleTemplate('company_admin')!;
      const roleId = await insertProvisionedCompanyRole(tx, scope.masterFn, scope.companyFn,
        template.name, template.key, template.permissions, Object.keys(template.scopes));
      await tx.execute(sql`update user_company set role_id=${roleId}
        where user_id=${userId} and company_fn=${scope.companyFn}`);
      await tx.execute(sql`update user_company_role set role_id=${roleId}
        where user_id=${userId} and company_fn=${scope.companyFn} and assignment_reason='Pomelo SSO'`);
    });
    const other = authHeaders(await signIn('beta'));
    const post = (path: string, body: unknown, headers = ownerHeaders, key = 'group-company-create') =>
      fetch(base + path, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify(body),
      });
    const session = async (headers = ownerHeaders) => (await fetch(base + '/api/auth/session', { headers })).json();
    const input = { name: 'Test subsidiary', country: 'MY' };
    expect(await session()).toMatchObject({ pomeloGroupOwner: true, capabilities: { isCompanyOwner: true } });
    expect((await post('/api/platform/companies', input)).status).toBe(404);
    expect((await post(COMPANIES, input, { ...ownerHeaders, 'X-CSRF-Token': '' })).status).toBe(403);
    expect((await post(COMPANIES, { ...input, masterFn: main.masterFn })).status).toBe(400);
    expect((await post(COMPANIES, { ...input, companyFn: main.activeCompanyFn })).status).toBe(400);
    expect((await post(COMPANIES, { ...input, country: 'XX' })).status).toBe(400);
    expect((await post(COMPANIES, input, ownerHeaders, '')).status).toBe(428);
    expect((await post(COMPANIES, input, adminHeaders)).status).toBe(403);
    expect((await post(COMPANIES, input, authHeaders(await signIn('staff')))).status).toBe(403);
    const created = await post(COMPANIES, input);
    const body = await created.json();
    expect(created.status, JSON.stringify(body)).toBe(200);
    const { companyFn } = body.data;
    expect(companyFn).toMatch(/^C-MY-/);
    const replay = await post(COMPANIES, input);
    expect(replay.headers.get('Idempotency-Replayed')).toBe('true');
    expect(await replay.json()).toEqual(body);
    expect((await post(COMPANIES, { ...input, name: 'Changed' })).status).toBe(409);
    expect((await session()).companyFns.sort()).toEqual([main.activeCompanyFn, companyFn].sort());
    expect((await session(adminHeaders)).companyFns).toEqual([main.activeCompanyFn]);
    const shell = await (await fetch(base + '/api/dashboard?view=shell', { headers: adminHeaders })).json();
    expect(shell.companies).toHaveLength(1);
    expect((await post(SWITCH, { companyFn }, adminHeaders)).status).toBe(403);
    expect((await post(SWITCH, { companyFn }, other)).status).toBe(403);
    expect((await post(SWITCH, { companyFn, masterFn: main.masterFn })).status).toBe(400);
    expect((await post(SWITCH, { companyFn }, { ...ownerHeaders, 'X-CSRF-Token': '' })).status).toBe(403);
    expect((await post(SWITCH, { companyFn })).status).toBe(200);
    expect(await session()).toMatchObject({
      activeCompanyFn: companyFn, masterFn: main.masterFn, userId: main.userId,
      capabilities: { isCompanyOwner: true }, onboarding: { status: 'live' },
    });
    expect((await post(COMPANIES, input, { ...ownerHeaders, 'X-ERP-Expected-Company': main.activeCompanyFn })).status).toBe(409);
    expect((await (await fetch(base + PATH, { headers: ownerHeaders })).json()).data).toEqual([]);
    expect((await writeUnit(ownerHeaders, 'CHILD')).status).toBe(201);
    expect((await post(SWITCH, { companyFn: main.activeCompanyFn })).status).toBe(200);
    expect((await (await fetch(base + PATH, { headers: ownerHeaders })).json()).data).toEqual([expect.objectContaining({ code: 'ALPHA' })]);
    expect((await post(SWITCH, { companyFn }, second)).status).toBe(200);
    // Reuse the same token immediately, inside the verifier's usual cache TTL.
    roles.set('second', 'staff');
    const demoted = await signIn('second');
    expect((await session(authHeaders(demoted))).companyFns).toEqual([main.activeCompanyFn]);
    expect(await session(secondMain)).toMatchObject({
      pomeloGroupOwner: false, companyFns: [main.activeCompanyFn], capabilities: { isCompanyOwner: false },
    });
    expect((await post(COMPANIES, input, secondMain)).status).toBe(403);
    expect((await post(SWITCH, { companyFn }, secondMain)).status).toBe(403);
    expect((await fetch(base + PATH, { headers: second })).status).toBe(401);
    const demotedUser = await demoted.json();
    const grants = await placed.execute(sql`select r.source_template_key from user_company_role a
      join role r on r.role_id=a.role_id where r.master_fn=${main.masterFn} and a.user_id=${demotedUser.userId}
      and a.assignment_reason='Pomelo SSO' and a.revoked_at is null`);
    expect(grants.rows).toEqual([{ source_template_key: 'employee' }]);
    roles.set('admin', 'manager');
    const late = await signIn('admin');
    const lateUser = await late.json();
    expect(lateUser.userId).toBe(userId);
    const lateHeaders = authHeaders(late);
    expect((await post(SWITCH, { companyFn }, lateHeaders)).status).toBe(200);
    const db = admin(DB_A);
    try {
      const deny = (permission: string) => db.query(`insert into erp.user_permission_override
        (master_fn, company_fn, user_id, permission_key, effect, reason, assigned_by_user_id)
        values ($1, $2, $3, $4, 'deny', 'Permission test', $5)`,
      [main.masterFn, companyFn, lateUser.userId, permission, main.userId]);
      await deny('settings.manage');
      expect((await post(COMPANIES, input, lateHeaders)).status).toBe(403);
      await deny('session.switch_company');
      expect((await post(SWITCH, { companyFn: main.activeCompanyFn }, lateHeaders)).status).toBe(403);
      expect((await session(lateHeaders)).activeCompanyFn).toBe(companyFn);
      const audit = await db.query(`select action from erp.audit_log where company_fn=$1 and master_fn=$2
        and actor_user_id=$3 and action in ('pomelo_company_provisioned','switch_company') order by id`,
      [companyFn, main.masterFn, main.userId]);
      expect(audit.rows).toEqual([{ action: 'pomelo_company_provisioned' }, { action: 'switch_company' }]);
      for (const table of ['company_module', 'tax_rule', 'account']) {
        const result = await db.query(`select 1 from erp.${table} where company_fn=$1 and master_fn=$2 limit 1`, [companyFn, main.masterFn]);
        expect(result.rowCount).toBe(1);
      }
    } finally { await db.end(); }
  }, 60_000);

  it('routes human feedback once with verified identity, scopes and tenant isolation', async () => {
    const [alpha, beta, staff, manager] = await Promise.all(['alpha', 'beta', 'staff', 'manager'].map(signIn));
    expect([alpha.status, beta.status, staff.status, manager.status]).toEqual([200, 200, 200, 200]);
    const aUser = await alpha.json();
    const bUser = await beta.json();
    const aHeaders = authHeaders(alpha);
    const bHeaders = authHeaders(beta);
    const staffHeaders = authHeaders(staff);
    const managerHeaders = authHeaders(manager);
    const payload = { kind: 'bug', subject: 'Alpha feedback', body: 'An ERP problem.', pageUrl: 'https://erp.test/?token=private#dashboard' };
    const headers: Record<string, string> = {
      ...aHeaders, 'X-Pomelo-Token': 'alpha', 'Content-Type': 'application/json', 'Idempotency-Key': 'human-feedback-alpha-1',
    };
    const send = (body: unknown = payload, requestHeaders = headers) => fetch(base + FEEDBACK, {
      method: 'POST', headers: requestHeaders, body: JSON.stringify(body),
    });
    expect((await send(payload, { ...headers, 'X-CSRF-Token': '' })).status).toBe(403);
    for (const token of ['beta', 'staff']) {
      const mismatch = await send(payload, { ...headers, 'X-Pomelo-Token': token });
      expect(mismatch.status).toBe(403);
      expect(await mismatch.json()).toMatchObject({ error: { code: 'pomelo_feedback_identity_mismatch' } });
    }
    const missingScope = await send(payload, { ...headers, ...managerHeaders, 'X-Pomelo-Token': 'manager' });
    expect(missingScope.status).toBe(403);
    expect(await missingScope.json()).toMatchObject({ error: { code: 'pomelo_feedback_scope_denied' } });
    expect((await send({ ...payload, companyId: COMPANY_B })).status).toBe(400);

    const count = ticketRequests.length;
    const concurrent = await Promise.all([send(), send()]);
    expect(concurrent.map((response) => response.status).sort()).toEqual([200, 201]);
    const [first, second] = await Promise.all(concurrent.map((response) => response.json()));
    expect(first.data).toEqual(second.data);
    expect(first.data).toMatchObject({ subject: payload.subject, status: 'open', ticketNumber: /^TK-/ });
    expect(first.data.ticketUrl).toBe(issuer + '/app/tickets/' + first.data.ticketId);
    expect(ticketRequests.slice(count)).toEqual([
      { company: COMPANY_A, key: expect.any(String), arguments: { ...payload, pageUrl: 'https://erp.test/#dashboard', priority: 'normal' } },
    ]);
    const changed = await send({ ...payload, body: 'Changed report' });
    expect(changed.status).toBe(409);
    expect(await changed.json()).toMatchObject({ error: { code: 'feedback_idempotency_conflict' } });

    const betaReport = await send({ ...payload, subject: 'Beta feedback' }, { ...headers, ...bHeaders, 'X-Pomelo-Token': 'beta' });
    expect(betaReport.status).toBe(201);
    const staffReport = await send({ ...payload, subject: 'Staff feedback' }, { ...headers, ...staffHeaders, 'X-Pomelo-Token': 'staff' });
    expect(staffReport.status).toBe(201);
    const list = (query: string, requestHeaders: Record<string, string>) => fetch(base + FEEDBACK + query, { headers: requestHeaders });
    expect((await (await list('', aHeaders)).json()).data).toEqual([first.data]);
    expect((await (await list('?scope=company&companyId=' + COMPANY_B, aHeaders)).json()).data)
      .toEqual([expect.objectContaining({ subject: 'Staff feedback' }), first.data]);
    expect((await (await list('?scope=company', bHeaders)).json()).data)
      .toEqual([expect.objectContaining({ subject: 'Beta feedback' })]);
    expect((await list('?scope=company', staffHeaders)).status).toBe(403);
    expect((await fetch(base + '/api/product-cases', { headers: aHeaders })).status).toBe(404);
    expect((await fetch(base + '/api/agent/cases', { method: 'POST', headers: aHeaders })).status).toBe(404);
    const placement = await resolver.resolveTenantPlacement(COMPANY_A);
    const foreign = createPlacedDb(pools, placement, { masterFn: bUser.masterFn, companyFn: bUser.activeCompanyFn });
    expect((await foreign.execute(sql`select * from feedback_reference`)).rows).toEqual([]);
    const placed = createPlacedDb(pools, placement, { masterFn: aUser.masterFn, companyFn: aUser.activeCompanyFn });
    const rows = (await placed.execute(sql`select * from feedback_reference`)).rows;
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain(payload.body);
    expect(JSON.stringify(rows)).not.toContain(headers['Idempotency-Key']);
  }, 60_000);

  it('requires the accountable owner, Agent credential and explicit field grants', async () => {
    const [alpha, staff, beta] = await Promise.all(['alpha', 'staff', 'beta'].map(signIn));
    const owner = await alpha.json();
    const adminPost = (path: string, body: unknown) => fetch(base + '/api/admin/agents' + path, {
      method: 'POST', headers: { ...authHeaders(alpha), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const created = await adminPost('', { principalKey: 'pomelo-feedback-agent', displayName: 'Feedback Agent', ownerUserId: owner.userId });
    const createdBody = await created.json();
    expect(created.status, JSON.stringify(createdBody)).toBe(201);
    const agent = createdBody.data;
    const issued = await adminPost('/' + agent.id + '/actions/rotate-credential', { expectedVersion: agent.version });
    const issuedBody = await issued.json();
    expect(issued.status).toBe(201);
    const token = issuedBody.data.token;
    expect(typeof token).toBe('string');
    const call = (method: 'GET' | 'POST', pomeloToken = 'alpha', body: unknown = { kind: 'question', subject: 'Agent feedback', body: 'Please investigate.' }) =>
      fetch(base + AGENT_FEEDBACK, {
        method,
        headers: {
          Authorization: 'Bearer ' + token, 'X-Pomelo-Token': pomeloToken, 'Content-Type': 'application/json',
          'Idempotency-Key': 'agent-feedback-alpha-1',
        },
        body: method === 'POST' ? JSON.stringify(body) : undefined,
      });
    const ungranted = await call('POST');
    expect(ungranted.status).toBe(403);
    expect(await ungranted.json()).toMatchObject({ error: { code: 'agent_grant_not_found' } });
    const submitGrant = await adminPost('/' + agent.id + '/grants', {
      actionName: 'product_case.submit', permissionKey: 'product.cases.submit', resourceKey: 'product/cases',
      scope: 'company', targetType: 'none', fieldAllowlist: ['kind', 'subject', 'body'],
    });
    const grantBody = await submitGrant.json();
    expect(submitGrant.status, JSON.stringify(grantBody)).toBe(201);
    expect((await call('POST', 'staff')).status).toBe(403);
    expect((await call('POST', 'beta')).status).toBe(401);
    expect((await call('POST', 'alpha', { kind: 'bug', subject: 'Denied', body: 'test', priority: 'high' })).status).toBe(403);
    const sent = await call('POST');
    expect(sent.status).toBe(201);
    const receipt = (await sent.json()).data;
    expect(receipt).toMatchObject({ source: 'agent', subject: 'Agent feedback' });
    expect((await call('GET')).status).toBe(403);
    const readGrant = await adminPost('/' + agent.id + '/grants', {
      actionName: 'product_case.read_own', permissionKey: 'product.cases.read_own', resourceKey: 'product/cases',
      scope: 'self', targetType: 'employee', targetId: String(owner.userId), fieldAllowlist: ['id', 'ticketNumber', 'status'],
    });
    expect(readGrant.status).toBe(201);
    expect(await (await call('GET')).json()).toEqual({
      data: [{ id: receipt.id, ticketNumber: receipt.ticketNumber, status: receipt.status }], meta: { nextBefore: null },
    });
    const grant = grantBody.data;
    const revoke = await adminPost('/' + agent.id + '/grants/' + grant.id + '/actions/revoke', { expectedVersion: grant.version, reason: 'Verification complete' });
    expect(revoke.status).toBe(200);
    const revoked = await call('POST');
    expect(revoked.status).toBe(403);
    expect(await revoked.json()).toMatchObject({ error: { code: 'agent_grant_inactive' } });
    expect(staff.status).toBe(200);
    expect(beta.status).toBe(200);
  }, 60_000);

  it('rechecks state and allows logout without writing to the company database', async () => {
    const signed = await signIn('alpha');
    expect(signed.status).toBe(200);
    const headers = authHeaders(signed);
    try {
      states.set(COMPANY_A, 'read_only');
      now += 60_000;
      expect((await fetch(base + PATH, { headers })).status).toBe(200);
      for (const path of [COMPANIES, SWITCH]) {
        const blocked = await fetch(base + path, { method: 'POST', headers });
        expect((await blocked.json()).error.code).toBe('workspace_read_only');
      }
      const refused = await writeUnit(headers, 'READONLY');
      expect(refused.status).toBe(403);
      expect((await refused.json()).error.code).toBe('workspace_read_only');
      const readonlyDb = createPlacedDb(pools, await resolver.resolveTenantPlacement(COMPANY_A));
      await expect(readonlyDb.execute(sql`update system_state set value = value`))
        .rejects.toMatchObject({ cause: { code: '25006' } });
      expect((await signIn('alpha')).status).toBe(200);

      for (const state of ['migrating', 'maintenance', 'disabled'] as const) {
        states.set(COMPANY_A, state);
        now += 60_000;
        const response = await fetch(base + PATH, { headers });
        expect(response.status).toBe(state === 'disabled' ? 403 : 503);
        expect(response.headers.get('retry-after')).toBe(state === 'disabled' ? null : '60');
      }
      expect((await fetch(base + '/api/auth/logout', { method: 'POST', headers })).status).toBe(200);
      expect((await fetch(base + PATH, { headers })).status).toBe(401);
    } finally {
      states.delete(COMPANY_A);
      now += 60_000;
    }
  });

  it('rechecks both placed journals through the production migration CLI', async () => {
    const { stdout } = await exec('npm', ['run', 'tenant:migrate-all'], { env: {
      ...process.env, ...tlsEnv, NODE_ENV: 'production', POMELO_INTERNAL_URL: issuer,
      POMELO_PLACEMENT_SECRET: credentials.placement, ERP_TENANT_COMPANIES: [COMPANY_A, COMPANY_B].join(','),
    } });
    for (const company of companies.keys()) expect(stdout).toContain(`Current: "${company}"`);
  });

  it('provisions local databases and runs the bulk migration CLI idempotently', async () => {
    const env = {
      ...process.env, NODE_ENV: 'test', ERP_TENANT_PLACEMENT: 'env',
      ERP_TENANT_PROVISIONING: 'admin',
      ERP_TENANT_ADMIN_URL: `postgresql://postgres:${credentials.postgres}@127.0.0.1:${pgPort}/postgres`,
      ERP_TENANT_DB_URL_TEMPLATE: `postgresql://erp_app:${credentials.dev}@127.0.0.1:${pgPort}/{database}`,
      ERP_TENANT_COMPANIES: 'local_cli',
    };
    const provisioned = await exec('npm', ['run', 'tenant:provision', '--', '--company', 'local_cli'], { env });
    expect(provisioned.stdout).toContain('Provisioned: "local_cli"');
    const migrated = await exec('npm', ['run', 'tenant:migrate-all'], { env });
    expect(migrated.stdout).toContain('Current: "local_cli"');
  }, 60_000);

  it('exports one reviewed group with both document stores and proves the restore and CSV counts', async () => {
    const owner = await signIn('alpha');
    const { masterFn, activeCompanyFn: companyFn, userId } = await owner.json();
    const scope = { masterFn, companyFn };
    const child = await fetch(base + COMPANIES, {
      method: 'POST',
      headers: { ...authHeaders(owner), 'Content-Type': 'application/json', 'Idempotency-Key': 'export-test-company' },
      body: JSON.stringify({ name: 'Export fixture', country: 'SG' }),
    });
    expect(child.status).toBe(200);
    const childScope = { masterFn, companyFn: (await child.json()).data.companyFn };
    const db = createPlacedDb(pools, await resolver.resolveTenantPlacement(COMPANY_A), scope);
    const root = await mkdtemp(join(pgDir!, 'store-'));
    const registry = createDocumentStorageRegistry({ DOCUMENT_STORAGE_FS_ROOT: root });
    const content = Buffer.from('Synthetic, "document"\nsecond line');
    for (const backend of ['database', 'filesystem'] as const) {
      await createManagedDocument(db, backend === 'database' ? scope : childScope, { userId }, {
        documentKey: 'test-export-' + backend, purpose: 'other', ownerUserId: userId,
        originalFileName: 'sample,"test".txt', mimeType: 'text/plain', content,
        retentionUntil: new Date('2040-01-01'), storageBackend: backend,
      }, registry);
    }
    await writeFile(join(root, 'unrelated.txt'), 'unrelated');
    async function grantBackupAccess(database: string) {
      const grantor = admin(database);
      try {
        await grantor.query(`grant connect on database "${database}" to backup_reader`);
        await grantor.query('grant usage on schema erp to backup_reader');
        await grantor.query('grant select on all tables in schema erp to backup_reader');
        await grantor.query('grant select on all sequences in schema erp to backup_reader');
      } finally { await grantor.end(); }
    }
    await grantBackupAccess(DB_A);
    const env = {
      ...process.env, ...tlsEnv, ERP_TENANT_PLACEMENT: 'pomelo', POMELO_INTERNAL_URL: issuer,
      POMELO_PLACEMENT_SECRET: credentials.placement, ERP_EXPORT_USER: 'backup_reader',
      ERP_EXPORT_PASSWORD: credentials.backup, ERP_EXPORT_PG_BIN: PG_BIN,
      DOCUMENT_STORAGE_FS_ROOT: root, PGDATABASE: 'platform', PGHOSTADDR: '127.0.0.2',
    };
    const output = join(pgDir!, 'handoff');
    const run = (group = COMPANY_A, database = DB_A, reviewed = true) =>
      exec('npm', ['run', 'tenant:export', '--', '--group', group, '--database', database,
        '--output', output, ...(reviewed ? ['--reviewed'] : [])], { env });
    await expect(run(COMPANY_A, DB_A, false)).rejects.toMatchObject({ stderr: expect.stringContaining('Usage:') });
    await expect(run(COMPANY_B)).rejects.toMatchObject({ stderr: expect.stringContaining('does not match') });
    await expect(run()).rejects.toMatchObject({ stderr: expect.stringContaining('42501') });
    expect(existsSync(output)).toBe(false);
    const grantor = admin(DB_A);
    try { await grantor.query('alter role backup_reader bypassrls'); }
    finally { await grantor.end(); }

    const before = await db.execute(sql`select count(*) from document_version`);
    const result = await run();
    expect(result.stdout).toContain('Filesystem document storage configured');
    for (const secret of [credentials.placement, credentials.backup, tenantPassword(DB_A)]) {
      expect((result.stdout + result.stderr).includes(secret)).toBe(false);
    }
    expect((await stat(output)).mode & 0o077).toBe(0);
    const manifestText = await readFile(join(output, 'manifest.json'), 'utf8');
    expect(manifestText).not.toContain(root);
    expect(manifestText.includes(credentials.backup)).toBe(false);
    const sums = await readFile(join(output, 'SHA256SUMS'), 'utf8');
    expect(sums).toContain(createHash('sha256').update(manifestText).digest('hex') + '  manifest.json');
    const manifest = JSON.parse(manifestText);
    expect(manifest).toMatchObject({
      masterFn, schema: 'erp', database: DB_A, restore: { countsMatch: true, version: /^16\./ },
      documents: { filesystemConfigured: true, files: [{ bytes: content.length }] },
    });
    expect(manifest.tables.length).toBeGreaterThan(200);
    expect(manifest.tables).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'master', rows: 1 }),
      expect.objectContaining({ name: 'document_blob', rows: 1 }),
      expect.objectContaining({ name: 'document_file_location', rows: 1 }),
      expect.objectContaining({ name: '__drizzle_migrations' }),
    ]));
    expect(await readdir(join(output, 'csv'))).toHaveLength(manifest.tables.length);
    for (const table of manifest.tables) {
      expect(table.csvRows).toBe(table.rows);
      expect(table.restoredRows).toBe(table.rows);
      expect(table.file).toBe('csv/' + table.name + '.csv');
      expect(table.bytes).toBeGreaterThan(0);
    }
    for (const item of [manifest.dump, ...manifest.tables, ...manifest.documents.files]) {
      expect(createHash('sha256').update(await readFile(join(output, item.file))).digest('hex')).toBe(item.sha256);
      expect(sums).toContain(item.sha256 + '  ' + item.file + '\n');
    }
    expect(await readFile(join(output, manifest.documents.files[0].file))).toEqual(content);
    expect(await readFile(join(output, 'csv/document_blob.csv'), 'utf8')).toContain(content.toString('hex'));
    const companiesCsv = await readFile(join(output, 'csv/company.csv'), 'utf8');
    expect(companiesCsv).toContain(COMPANY_A);
    expect(companiesCsv).toContain('Export fixture');
    expect(companiesCsv).not.toContain(COMPANY_B);
    const archive = await exec(join(PG_BIN, 'pg_restore'), ['--list', join(output, 'erp.dump')]);
    expect(archive.stdout).toContain('TABLE DATA erp document_blob');
    expect(archive.stdout).not.toContain('canary');
    expect((await db.execute(sql`select count(*) from document_version`)).rows).toEqual(before.rows);
    await expect(run()).rejects.toMatchObject({ stderr: expect.stringContaining('EEXIST') });
    expect(await readFile(join(output, 'manifest.json'), 'utf8')).toBe(manifestText);

    // Corrupt only the second disposable fixture. Even a correct placement
    // must be refused if the physical schema contains multiple groups.
    await signIn('beta');
    await grantBackupAccess(DB_B);
    const mixed = admin(DB_B);
    try {
      await mixed.query(`insert into erp.master (master_fn, login_code, name) values ('M-TEST', 'TEST', 'Test fixture')`);
      await expect(run(COMPANY_B, DB_B)).rejects.toMatchObject({ stderr: expect.stringContaining('one matching ERP Master') });
    } finally { await mixed.end(); }
  }, 120_000);

  it.runIf(process.env.ERP_TEST_POMELO_WEB === '1')('allows retry after OAuth denial or ERP refusal and accepts an existing token', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const button = page.getByRole('button', { name: 'Continue with Pomelo' });
      const error = page.locator('#pomeloLoginError');
      await page.goto(base);
      oauthOutcome = 'deny';
      await button.click();
      await error.filter({ hasText: 'cancelled, or this app is not enabled' }).waitFor();
      expect(await button.isEnabled()).toBe(true);
      // A real ERP refusal, even though the issuer returned a token and /me succeeds.
      roles.set('refused', 'owner');
      oauthOutcome = 'refuse';
      await button.click();
      await error.filter({ hasText: 'role is unavailable' }).waitFor();
      expect(await button.isEnabled()).toBe(true);
      oauthOutcome = 'allow';
      await button.click();
      const app = page.locator('#app[aria-hidden="false"]');
      await app.waitFor();
      // Expire only the ERP browser session. A retained Pomelo token still needs a click.
      await page.context().clearCookies();
      await page.reload();
      await button.waitFor();
      const navigations: string[] = [];
      page.on('request', req => { if (req.isNavigationRequest()) navigations.push(new URL(req.url()).pathname); });
      await button.click();
      await app.waitFor();
      expect(navigations).toEqual([]);
    } finally {
      oauthOutcome = 'allow';
      roles.delete('refused');
      await browser.close();
    }
  }, 60_000);

  it.runIf(process.env.ERP_TEST_POMELO_WEB === '1')('signs in through PKCE, writes feedback, reloads and signs out on desktop and mobile', async () => {
    expect((await fetch(base + '/health')).status).toBe(200);
    const shell = await fetch(base + '/workspaces/erp', { headers: { Accept: 'text/html' } });
    expect(shell.status).toBe(200);
    expect(shell.headers.get('content-security-policy')).toBe("frame-ancestors 'self' https://os.pomelostem.com");
    expect(shell.headers.get('cache-control')).toBe('no-cache');
    const html = await shell.text();
    expect(html).toContain('Aria ERP');
    expect(html).toContain('<meta name="pomelo-signin" content="1"');
    const bundledScript = html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
    expect(bundledScript).toBeDefined();
    expect((await fetch(base + bundledScript)).headers.get('cache-control')).toContain('immutable');
    expect((await fetch(base + '/assets/app.js')).headers.get('cache-control')).toBe('public, max-age=300');
    const missing = await fetch(base + '/assets/missing.js');
    expect(missing.status).toBe(404);
    expect((await fetch(base + '/api/unknown')).headers.get('content-type')).toContain('application/json');

    const browser = await chromium.launch();
    try {
      for (const width of [1440, 375]) {
        const page = await browser.newPage({ viewport: { width, height: 820 } });
        const pageErrors: string[] = [];
        page.on('pageerror', (error) => pageErrors.push(error.message));
        page.on('console', (message) => {
          if (message.type() === 'error') pageErrors.push(`${message.location().url}: ${message.text()}`);
        });
        const screenshot = async (stage: string) => {
          const dir = process.env.ERP_TEST_POMELO_SCREENSHOTS;
          if (dir) await page.screenshot({ path: join(dir, `pomelo-${width}-${stage}.png`), animations: 'disabled' });
        };
        const exchanges: string[] = [];
        page.on('request', req => {
          const path = new URL(req.url()).pathname;
          if (path.startsWith('/apps/erp/oauth/') || path === '/api/auth/pomelo/session') exchanges.push(path);
        });
        await page.goto(base + '/workspaces/erp');
        const button = page.getByRole('button', { name: 'Continue with Pomelo' });
        const app = page.locator('#app[aria-hidden="false"]');
        await button.waitFor();
        expect(await button.evaluate(el => getComputedStyle(el).justifyContent)).toBe('center');
        await screenshot('login');
        await button.click();
        await app.waitFor();
        expect(new URL(page.url()).search).toBe('');
        await screenshot('app');
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.locator('#avatarBtn').click();
        await page.locator('#acctMenu [data-acct="feedback"]').click();
        const form = page.getByRole('dialog', { name: 'Send feedback', exact: true });
        const subject = 'Satellite browser feedback at ' + width + 'px';
        await form.getByLabel('Subject').fill(subject);
        await form.getByLabel('Description').fill('A mocked ticket from the real ERP API.');
        expect(await form.evaluate((modal) => Math.max(
          modal.scrollWidth - modal.clientWidth, document.documentElement.scrollWidth - window.innerWidth,
        ))).toBeLessThanOrEqual(1);
        await form.getByRole('button', { name: 'Send feedback' }).click();
        const sent = page.getByRole('dialog', { name: 'Feedback sent', exact: true });
        const link = sent.getByRole('link', { name: /^TK-/ });
        await link.waitFor();
        const ticketNumber = (await link.innerText()).trim();
        expect(await link.getAttribute('href')).toContain(issuer + '/app/tickets/');
        await sent.getByRole('button', { name: 'Close', exact: true }).last().click();
        await page.locator('#avatarBtn').click();
        await page.locator('#acctMenu [data-acct="prefs"]').click();
        if (width === 375) await page.locator('#set-feedback').scrollIntoViewIfNeeded();
        else await page.getByRole('button', { name: 'My feedback', exact: true }).click();
        const reference = page.locator('#set-feedback .feedback-refs li').filter({ hasText: subject });
        await reference.getByRole('link', { name: ticketNumber }).waitFor();
        expect(await reference.innerText()).toContain('Open');
        const childName = 'Test unit ' + width;
        await page.locator('[data-group-add]').click();
        const add = page.getByRole('dialog', { name: 'Add sub-company' });
        await add.getByLabel('Company name').fill(childName);
        await add.getByLabel('Country').selectOption('MY');
        expect(await add.evaluate(dialog => dialog.scrollWidth - dialog.clientWidth)).toBeLessThanOrEqual(1);
        await add.getByRole('button', { name: 'Add sub-company' }).click();
        await add.waitFor({ state: 'hidden' });
        await page.locator(width === 375 ? '[data-group-switch]' : '#ctxCompany').click();
        await page.locator('#companyMenu [data-co]').filter({ hasText: childName }).click();
        await page.locator('#ctxCompany').filter({ hasText: childName }).waitFor({ state: 'attached' });
        await page.locator('#app[aria-hidden="false"]').waitFor();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        const session = (await page.context().cookies(base)).find(cookie => cookie.name === 'erp_session');
        expect(session?.httpOnly).toBe(true);
        await page.reload();
        await app.waitFor();
        await page.locator('#ctxCompany').filter({ hasText: childName }).waitFor({ state: 'attached' });
        await screenshot('reloaded');
        await page.locator('#avatarBtn').click();
        await page.locator('#acctMenu [data-acct="signout"]').click();
        await button.waitFor();
        await screenshot('logout');
        expect(await page.evaluate(() => localStorage.getItem('erp.pomelo-session.v1') === null)).toBe(true);
        expect((await page.context().cookies(base)).map(cookie => cookie.name)).not.toContain('erp_session');
        expect((await fetch(base + PATH, { headers: { Cookie: 'erp_session=' + session?.value } })).status).toBe(401);
        await page.reload();
        await button.waitFor();
        expect(exchanges).toEqual(['/apps/erp/oauth/authorize', '/apps/erp/oauth/token', '/api/auth/pomelo/session']);
        expect(pageErrors).toEqual([]);
        await page.close();
      }
    } finally {
      await browser.close();
    }
  }, 60_000);
});
