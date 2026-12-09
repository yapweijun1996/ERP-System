import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { readFile } from 'node:fs/promises';
import { createTenantPlacementResolver } from '../src/data/tenantPlacement';
import * as schema from '../src/data/schema';

function quoteIdentifier(value: string): string {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(value)) throw new Error('Unsafe PostgreSQL identifier');
  return `"${value}"`;
}

async function provision(companyId: string): Promise<void> {
  if (process.env.ERP_TENANT_PROVISIONING !== 'admin') throw new Error('Tenant provisioning requires ERP_TENANT_PROVISIONING=admin');
  const placement = await createTenantPlacementResolver().resolveTenantPlacement(companyId);
  const adminUrl = process.env.ERP_TENANT_ADMIN_URL;
  if (!adminUrl) throw new Error('ERP_TENANT_ADMIN_URL is required');
  const admin = new Pool({ connectionString: adminUrl });
  const lockKey = `erp-tenant:${companyId}`;
  const lock = await admin.connect();
  try {
    await lock.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [lockKey]);
    const exists = await lock.query('SELECT 1 FROM pg_database WHERE datname = $1', [placement.database]);
    if (exists.rowCount === 0) await lock.query(`CREATE DATABASE ${quoteIdentifier(placement.database)}`);
  } finally { await lock.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [lockKey]); lock.release(); await admin.end(); }
  if (!placement.connectionUrl) throw new Error('ERP_TENANT_DB_URL_TEMPLATE is required for admin provisioning');
  const pool = new Pool({ connectionString: placement.connectionUrl });
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoteIdentifier(placement.schema)}`);
    await client.query(`SET search_path TO ${quoteIdentifier(placement.schema)}, pg_catalog`);
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: 'drizzle', migrationsSchema: placement.schema });
    const overlay = await readFile('deploy/sql/production-rls.sql', 'utf8');
    await client.query(overlay);
  } finally { client.release(); await pool.end(); }
  console.log(`Provisioned tenant database ${placement.database} for ${companyId}. Run platform provisioning to create Master/Company facts.`);
}

const companyArg = process.argv.indexOf('--company');
const companyId = companyArg >= 0 ? process.argv[companyArg + 1] : undefined;
if (!companyId) throw new Error('Usage: npm run tenant:provision -- --company <id>');
await provision(companyId);
