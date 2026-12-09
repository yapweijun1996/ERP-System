import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import { chromium } from 'playwright';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import { PomeloVerifier } from '../auth/pomelo';
import { PomeloTenantPlacementResolver, type TenantPlacementState } from '../data/tenantPlacement';
import { TenantPoolManager } from '../data/tenantPool';
import { createPlacedDb } from '../data/placedDb';
import { schema } from '../data/db';
import { createApp } from './app';
import { createPomeloSatellite } from './pomeloSatellite';

const exec = promisify(execFile);
const PG_BIN = '/usr/lib/postgresql/16/bin';
const COMPANY_A = 'company-alpha';
const COMPANY_B = 'company-beta';
const PATH = '/api/hr/organization/business_unit';
const credentials = {
  postgres: randomBytes(24).toString('hex'),
  platform: randomBytes(24).toString('hex'),
  tenant: randomBytes(24).toString('hex'),
  placement: randomBytes(24).toString('hex'),
};

function listen(server: Server) {
  return new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', () => resolve((server.address() as AddressInfo).port));
  });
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
  const companies = new Map([[COMPANY_A, 't_alpha'], [COMPANY_B, 't_beta']]);
  const roles = new Map([['alpha', 'owner'], ['beta', 'owner'], ['staff', 'staff'], ['manager', 'manager']]);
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

  const admin = (database: string) => new Pool({
    host: '127.0.0.1', port: pgPort, database, user: 'postgres', password: credentials.postgres,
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
    const portProbe = createServer().listen(0, '127.0.0.1');
    pgPort = await listen(portProbe);
    await stop(portProbe);
    const dataDir = join(pgDir, 'data');
    await exec(join(PG_BIN, 'initdb'), [
      '-D', dataDir, '-U', 'postgres', '--auth-local=trust', '--auth-host=scram-sha-256',
      `--pwfile=${passwordFile}`, '--no-locale',
    ]);
    await rm(passwordFile);
    await exec(join(PG_BIN, 'pg_ctl'), [
      '-D', dataDir, '-l', join(pgDir, 'postgres.log'),
      '-o', `-h 127.0.0.1 -p ${pgPort} -k ${pgDir} -c max_connections=20`, '-w', 'start',
    ]);
    clusterRunning = true;

    const control = admin('postgres');
    try {
      for (const dbName of ['platform', ...companies.values()]) {
        await control.query(`create database "${dbName}"`);
      }
      await control.query(`create role platform_app login password '${credentials.platform}' nosuperuser nocreatedb nocreaterole nobypassrls`);
      await control.query('revoke connect on database platform, postgres, template1 from public');
      await control.query('grant connect on database platform to platform_app');
      const roleSql = await readFile('deploy/pomelo/roles.sql', 'utf8');
      for (const dbName of companies.values()) {
        const tenantAdmin = admin(dbName);
        try {
          await tenantAdmin.query(roleSql);
          await tenantAdmin.query('create table public.canary (value text); grant select on public.canary to erp_app');
          await tenantAdmin.query('create schema other_app; create table other_app.canary (value text); grant select on other_app.canary to erp_app');
        } finally {
          await tenantAdmin.end();
        }
      }
      await control.query(`alter role erp_app password '${credentials.tenant}'`);
    } finally {
      await control.end();
    }

    const platformAdmin = admin('platform');
    try {
      await migrate(drizzle(platformAdmin), { migrationsFolder: 'drizzle' });
      await platformAdmin.query('grant select, insert, update, delete on public.pomelo_session to platform_app');
    } finally {
      await platformAdmin.end();
    }
    platformDb = new Pool({
      host: '127.0.0.1', port: pgPort, database: 'platform', max: 2,
      user: 'platform_app', password: credentials.platform,
    });

    const pomelo = express();
    pomelo.get('/apps/api/v1/me', (req, res) => {
      const token = req.header('authorization')?.split(' ')[1] ?? '';
      const role = roles.get(token);
      if (!role) { res.sendStatus(401); return; }
      const companyId = token === 'beta' ? COMPANY_B : COMPANY_A;
      res.json({ sub: token, company_id: companyId, company_name: companyId, app_id: 'erp', role, scopes: ['erp'], name: 'Test User' });
    });
    pomelo.get('/internal/placements/:companyId', (req, res) => {
      if (req.header('authorization') !== `Bearer ${credentials.placement}`) { res.sendStatus(401); return; }
      const companyId = req.params.companyId;
      const database = companies.get(companyId);
      if (!database || req.query.app !== 'erp') { res.sendStatus(404); return; }
      res.json({
        companyId, database, schema: 'erp', role: 'erp_app',
        host: '127.0.0.1', port: pgPort, state: states.get(companyId) ?? 'active',
      });
    });
    upstream = pomelo.listen(0, '127.0.0.1');
    const url = `http://127.0.0.1:${await listen(upstream)}`;
    resolver = new PomeloTenantPlacementResolver(url, credentials.placement, credentials.tenant, undefined, fetch, () => now);
    const db = drizzle(platformDb, { schema });
    const satellite = createPomeloSatellite(db, { pools, resolver, verifier: new PomeloVerifier(url, fetch, () => now) });
    const webDist = process.env.ERP_TEST_POMELO_WEB === '1' ? resolve('web/dist') : join(pgDir, 'web');
    if (process.env.ERP_TEST_POMELO_WEB === '1' && !existsSync(join(webDist, 'index.html'))) {
      throw new Error('Build the Pomelo API web bundle before running the browser tests');
    }
    api = createApp(db, { pomelo: satellite, webDist }).listen(0, '127.0.0.1');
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
    expect((await fetch(base + '/api/auth/session/actions/switch-company', {
      method: 'POST', headers: aHeaders, body: JSON.stringify({ companyFn: bUser.activeCompanyFn }),
    })).status).toBe(404);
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
      expect((await direct.query('show search_path')).rows[0]).toEqual({ search_path: 'erp' });
      expect((await direct.query('select count(*)::int as count from erp.__drizzle_migrations')).rows[0].count).toBeGreaterThan(119);
      await expect(direct.query('select * from public.canary')).rejects.toMatchObject({ code: '42501' });
      await expect(direct.query('select * from other_app.canary')).rejects.toMatchObject({ code: '42501' });
      expect((await direct.query('select code from erp.hr_business_unit')).rows).toEqual([]);
    } finally {
      await direct.end();
    }
    const wrongDatabase = new Pool({ ...placement.connection, database: 'platform' });
    try { await expect(wrongDatabase.query('select 1')).rejects.toMatchObject({ code: '42501' }); }
    finally { await wrongDatabase.end(); }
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
    now += 60_000;
    const downgraded = await signIn('manager');
    expect(downgraded.status).toBe(200);
    expect((await downgraded.json()).userId).toBe(managerUser.userId);
    expect(staffUser.userId).not.toBe(managerUser.userId);
    expect((await fetch(base + PATH, { headers: authHeaders(manager) })).status).toBe(403);
  });

  it('rechecks state and allows logout without writing to the company database', async () => {
    const signed = await signIn('alpha');
    expect(signed.status).toBe(200);
    const headers = authHeaders(signed);
    try {
      states.set(COMPANY_A, 'read_only');
      now += 60_000;
      expect((await fetch(base + PATH, { headers })).status).toBe(200);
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

  it('provisions local databases and runs the bulk migration CLI idempotently', async () => {
    const env = {
      ...process.env, NODE_ENV: 'test', ERP_TENANT_PLACEMENT: 'env',
      ERP_TENANT_PROVISIONING: 'admin',
      ERP_TENANT_ADMIN_URL: `postgresql://postgres:${credentials.postgres}@127.0.0.1:${pgPort}/postgres`,
      ERP_TENANT_DB_URL_TEMPLATE: `postgresql://erp_app:${credentials.tenant}@127.0.0.1:${pgPort}/{database}`,
      ERP_TENANT_COMPANIES: 'local_cli',
    };
    const provisioned = await exec('npm', ['run', 'tenant:provision', '--', '--company', 'local_cli'], { env });
    expect(provisioned.stdout).toContain('Provisioned: "local_cli"');
    const migrated = await exec('npm', ['run', 'tenant:migrate-all'], { env });
    expect(migrated.stdout).toContain('Current: "local_cli"');
  }, 60_000);

  it.runIf(process.env.ERP_TEST_POMELO_WEB === '1')('serves the SPA and signs in on desktop and mobile', async () => {
    expect((await fetch(base + '/health')).status).toBe(200);
    const shell = await fetch(base + '/workspaces/erp', { headers: { Accept: 'text/html' } });
    expect(shell.status).toBe(200);
    expect(shell.headers.get('content-security-policy')).toBe("frame-ancestors 'self' https://os.pomelostem.com");
    expect(shell.headers.get('cache-control')).toBe('no-cache');
    const html = await shell.text();
    expect(html).toContain('Aria ERP');
    const bundledScript = html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
    expect(bundledScript).toBeDefined();
    expect((await fetch(base + bundledScript)).headers.get('cache-control')).toContain('immutable');
    expect((await fetch(base + '/assets/app.js')).headers.get('cache-control')).toBe('public, max-age=300');
    const missing = await fetch(base + '/assets/missing.js');
    expect(missing.status).toBe(404);
    expect((await fetch(base + '/api/unknown')).headers.get('content-type')).toContain('application/json');

    const browser = await chromium.launch();
    try {
      for (const width of [1280, 375]) {
        const page = await browser.newPage({ viewport: { width, height: 820 } });
        const pageErrors: string[] = [];
        page.on('pageerror', (error) => pageErrors.push(error.message));
        page.on('console', (message) => {
          if (message.type() === 'error') pageErrors.push(`${message.location().url}: ${message.text()}`);
        });
        await page.addInitScript(() => {
          Object.assign(globalThis, { PomeloSession: { getToken: async () => 'alpha' } });
        });
        await page.goto(base + '/workspaces/erp');
        await page.getByRole('button', { name: 'Continue with Pomelo' }).click();
        await page.locator('#app[aria-hidden="false"]').waitFor();
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.locator('#avatarBtn').click();
        await page.locator('#acctMenu [data-acct="signout"]').click();
        await page.getByRole('button', { name: 'Continue with Pomelo' }).waitFor();
        expect(pageErrors).toEqual([]);
        await page.close();
      }
    } finally {
      await browser.close();
    }
  }, 60_000);
});
