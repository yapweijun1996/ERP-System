import { createTenantMigrator } from '../src/data/tenantMigration';
import { createTenantPlacementResolver } from '../src/data/tenantPlacement';
import { TenantPoolManager } from '../src/data/tenantPool';
import { provisionDevTenant, validateTenantProvisioning } from '../src/data/tenantProvisioning';

validateTenantProvisioning();
if (process.env.ERP_TENANT_PROVISIONING !== 'admin') {
  throw new Error('Tenant provisioning requires ERP_TENANT_PROVISIONING=admin');
}
const [flag, companyId] = process.argv.slice(2);
if (flag !== '--company' || !companyId) throw new Error('Usage: npm run tenant:provision -- --company <id>');

const pools = new TenantPoolManager();
try {
  const placement = await createTenantPlacementResolver().resolveTenantPlacement(companyId);
  await provisionDevTenant(placement);
  await createTenantMigrator(pools)(placement);
  console.log(`Provisioned: ${JSON.stringify(companyId)}`);
} catch {
  console.error('Tenant provisioning failed. Check the local database settings and migration history.');
  process.exitCode = 1;
} finally {
  await pools.close();
}
