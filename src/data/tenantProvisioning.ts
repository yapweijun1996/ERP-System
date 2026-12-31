import { Client } from 'pg';
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { assertTenantAvailable, tenantIdentifier, type TenantPlacement } from './tenantPlacement';

// PostgreSQL role DDL accepts a SCRAM verifier in place of a cleartext password.
export function scramVerifier(password: string): string {
  const salt = randomBytes(16);
  const iterations = 4096;
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const clientKey = createHmac('sha256', salted).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest('base64');
  const serverKey = createHmac('sha256', salted).update('Server Key').digest('base64');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey}:${serverKey}`;
}

export function validateTenantProvisioning(env: NodeJS.ProcessEnv = process.env): void {
  if (env.ERP_TENANT_PROVISIONING == null) return;
  if (env.ERP_TENANT_PROVISIONING !== 'admin' || env.NODE_ENV === 'production'
    || !['test', 'development'].includes(env.NODE_ENV ?? 'development')) {
    throw new Error('ERP_TENANT_PROVISIONING=admin is available only in development or test');
  }
  if (env.ERP_TENANT_PLACEMENT && env.ERP_TENANT_PLACEMENT !== 'env') {
    throw new Error('Admin tenant provisioning requires env placement');
  }
  if (!env.ERP_TENANT_ADMIN_URL) throw new Error('ERP_TENANT_ADMIN_URL is required');
}

export async function provisionDevTenant(
  placement: TenantPlacement,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  validateTenantProvisioning(env);
  if (env.ERP_TENANT_PROVISIONING !== 'admin') return;
  assertTenantAvailable(placement, true);
  if (!placement.connection.connectionString || placement.schema !== 'erp') {
    throw new Error('Admin tenant provisioning requires env placement and the erp schema');
  }
  const adminUrl = new URL(env.ERP_TENANT_ADMIN_URL!);
  const tenantUrl = new URL(placement.connection.connectionString);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(adminUrl.hostname)
    || adminUrl.host !== tenantUrl.host || adminUrl.search || tenantUrl.search
    || tenantUrl.username !== 'erp_app' || !tenantUrl.password) {
    throw new Error('Admin provisioning requires a local PostgreSQL cluster and an erp_app password in the URL template');
  }
  const roles = await readFile(new URL('../../deploy/pomelo/roles.sql', import.meta.url), 'utf8');
  const admin = new Client({ connectionString: adminUrl.href, connectionTimeoutMillis: 5_000 });
  try {
    await admin.connect();
    // This local, direct administrator connection owns the lock because
    // CREATE DATABASE cannot run in a transaction. Closing it releases the lock.
    await admin.query("select pg_advisory_lock(hashtextextended('erp:dev-provisioning', 0))");
    const exists = await admin.query('select 1 from pg_database where datname = $1', [placement.database]);
    if (!exists.rowCount) await admin.query(`create database ${tenantIdentifier(placement.database)}`);

    adminUrl.pathname = `/${placement.database}`;
    const target = new Client({ connectionString: adminUrl.href, connectionTimeoutMillis: 5_000 });
    try {
      await target.connect();
      await target.query('begin');
      await target.query("set local erp.dev_provisioning = 'on'");
      await target.query(roles);
      const verifier = scramVerifier(decodeURIComponent(tenantUrl.password));
      await target.query(`alter role erp_app password '${verifier}'`);
      await target.query('commit');
    } finally {
      await target.end();
    }
  } finally {
    await admin.end();
  }
}
