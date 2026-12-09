import { createTenantMigrator } from '../src/data/tenantMigration';
import { createTenantPlacementResolver, TenantPlacementError } from '../src/data/tenantPlacement';
import { TenantPoolManager } from '../src/data/tenantPool';
import { provisionDevTenant, validateTenantProvisioning } from '../src/data/tenantProvisioning';

async function main() {
  validateTenantProvisioning();
  const companies = new Set((process.env.ERP_TENANT_COMPANIES ?? '').split(',').map((value) => value.trim()).filter(Boolean));
  if (!companies.size) throw new Error('ERP_TENANT_COMPANIES must list Pomelo company IDs separated by commas');

  const resolver = createTenantPlacementResolver();
  const pools = new TenantPoolManager();
  try {
    const migrate = createTenantMigrator(pools);
    let failures = 0;
    for (const companyId of companies) {
      try {
        const placement = await resolver.resolveTenantPlacement(companyId);
        await provisionDevTenant(placement);
        await migrate(placement);
        console.log(`Current: ${JSON.stringify(companyId)}`);
      } catch (error) {
        const reason = error instanceof TenantPlacementError ? error.code : 'database_operation_failed';
        console.error(`Failed: ${JSON.stringify(companyId)} (${reason})`);
        failures++;
      }
    }
    if (failures) process.exitCode = 1;
  } finally {
    await pools.close();
  }
}

await main();
