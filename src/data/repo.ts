// Minimal tenant-scoped query layer. Written ONCE against `DB`; runs on both adapters.
// Conventions (docs/SCALABILITY.md): explicit columns (no SELECT *), tenant-scoped by
// master_fn + company_fn, bounded with LIMIT, keyset-ready ordering.
import { and, eq, inArray, desc, lte, gt, isNull, or } from 'drizzle-orm';
import type { DB } from './db';
import { company, product, taxRule } from './schema';

export interface Scope {
  masterFn: string;
  companyFn: string;
}

/** Companies under a master (tenant root). */
export function listCompanies(db: DB, masterFn: string, allowedCompanyFns?: string[]) {
  return db
    .select({
      companyFn: company.companyFn, name: company.name, country: company.country,
      currency: company.currency, taxRegime: company.taxRegime, timeZone: company.timeZone,
    })
    .from(company)
    .where(and(eq(company.masterFn, masterFn), allowedCompanyFns && inArray(company.companyFn, allowedCompanyFns)))
    .orderBy(company.companyFn);
}

/** Products in a tenant, explicit columns, bounded. */
export function listProducts(db: DB, scope: Scope, limit = 50) {
  return db
    .select({ id: product.id, sku: product.sku, name: product.name, uom: product.uom })
    .from(product)
    .where(and(eq(product.masterFn, scope.masterFn), eq(product.companyFn, scope.companyFn)))
    .orderBy(desc(product.id))
    .limit(limit);
}

/** Write path: add a product, return the generated id. */
export async function addProduct(db: DB, scope: Scope, sku: string, name: string, uom = 'unit') {
  const rows = await db
    .insert(product)
    .values({ masterFn: scope.masterFn, companyFn: scope.companyFn, sku, name, uom })
    .returning({ id: product.id, sku: product.sku });
  return rows[0];
}

/**
 * Effective-dated tax lookup — the rate valid on `onDate` (YYYY-MM-DD), not "today".
 * Proves the localization model: historical documents reproduce their historical rate.
 */
export async function getEffectiveTaxRate(db: DB, scope: Scope, taxCode: string, onDate: string) {
  const [companyRow] = await db
    .select({ taxRegime: company.taxRegime })
    .from(company)
    .where(and(eq(company.masterFn, scope.masterFn), eq(company.companyFn, scope.companyFn)))
    .limit(1);
  const regimeCondition = companyRow ? eq(taxRule.taxRegime, companyRow.taxRegime) : undefined;
  const rows = await db
    .select({
      rate: taxRule.rate,
      code: taxRule.taxCode,
      taxRegime: taxRule.taxRegime,
      taxClassification: taxRule.taxClassification,
      inputTaxRecoverablePct: taxRule.inputTaxRecoverablePct,
      sourceUrl: taxRule.sourceUrl,
      sourceEffectiveDate: taxRule.sourceEffectiveDate,
      approvedByUserId: taxRule.approvedByUserId,
      reviewedAt: taxRule.reviewedAt,
      validFrom: taxRule.validFrom,
      validTo: taxRule.validTo,
    })
    .from(taxRule)
    .where(
      and(
        eq(taxRule.masterFn, scope.masterFn),
        eq(taxRule.companyFn, scope.companyFn),
        eq(taxRule.taxCode, taxCode),
        ...(regimeCondition ? [regimeCondition] : []),
        lte(taxRule.validFrom, onDate),
        or(isNull(taxRule.validTo), gt(taxRule.validTo, onDate)),
      ),
    )
    .orderBy(desc(taxRule.validFrom), desc(taxRule.id))
    .limit(2);
  // An overlapping effective window is an ambiguous tax fact. Returning no
  // rule makes every posting caller fail closed instead of silently choosing
  // one version based on insertion order.
  return rows.length === 1 ? rows[0] : null;
}
