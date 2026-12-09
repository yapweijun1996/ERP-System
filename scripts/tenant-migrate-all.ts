import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
if (process.env.ERP_TENANT_PROVISIONING !== 'admin') throw new Error('Tenant migration requires ERP_TENANT_PROVISIONING=admin');
const tenants = (process.env.ERP_TENANT_IDS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
if (tenants.length === 0) throw new Error('ERP_TENANT_IDS must list known company ids for tenant:migrate-all');
for (const company of tenants) {
  await run(process.execPath, ['--import', 'tsx', 'scripts/tenant-provision.ts', '--company', company], { env: process.env });
  console.log(`Migrated ${company}`);
}
