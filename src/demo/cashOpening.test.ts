import { asc } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { account, company, currency, glEntry, master, payrollRun } from '../data/schema';
import { readHomeWidgetWithin } from '../modules/reporting/homeDashboard';
import { freshDb } from '../test/helpers';
import { DEMO_PAYROLL_JOURNAL, seedDemoCashOpeningWithin } from './cashOpening';

it('appends retained Demo funding once without changing existing journals or funding other companies', async () => {
  const db = await freshDb();
  const sample = { masterFn: 'M1', companyFn: 'C-SG' };
  const otherMaster = { masterFn: 'OTHER', companyFn: 'C-MY' };
  const otherCompany = { masterFn: 'M1', companyFn: 'C-USER' };
  await db.insert(master).values([
    { masterFn: 'M1', loginCode: 'ACME', name: 'Acme Group' },
    { masterFn: 'OTHER', loginCode: 'OTHER', name: 'Other Group' },
  ]);
  await db.insert(currency).values({ code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' });
  await db.insert(company).values([sample, otherMaster, otherCompany].map(scope => ({
    ...scope, name: 'Fixture company', country: 'SG', currency: 'SGD', taxRegime: 'GST',
  })));
  await db.insert(payrollRun).values([sample, otherMaster, otherCompany].map(scope => ({
    ...scope, docNo: DEMO_PAYROLL_JOURNAL, status: 'posted',
    periodStart: '2026-06-01', periodEnd: '2026-06-30', payDate: '2026-06-28',
  })));
  const [bank, wages, otherBank, otherEquity] = await db.insert(account).values([
    { ...sample, code: '1000', name: 'Cash and bank', type: 'asset' },
    { ...sample, code: '6100', name: 'Wages', type: 'expense' },
    { ...otherMaster, code: '1000', name: 'Bank', type: 'asset' },
    { ...otherMaster, code: '3000', name: 'Equity', type: 'equity' },
    { ...otherCompany, code: '1000', name: 'New company bank', type: 'asset' },
  ]).returning();
  await db.insert(glEntry).values([
    { ...sample, journalRef: DEMO_PAYROLL_JOURNAL, accountId: wages.id, debit: '20880.00' },
    { ...sample, journalRef: DEMO_PAYROLL_JOURNAL, accountId: bank.id, credit: '20880.00' },
    { ...otherMaster, journalRef: 'OTHER-CAPITAL', accountId: otherBank.id, debit: '100.00' },
    { ...otherMaster, journalRef: 'OTHER-CAPITAL', accountId: otherEquity.id, credit: '100.00' },
  ]);
  const journalRows = () => db.select().from(glEntry).orderBy(asc(glEntry.id));
  const original = await journalRows();
  const cash = (scope: typeof sample) => readHomeWidgetWithin(
    db, scope, 1, 'cash', { month: '2030-01', months: 1 }, new Date('2030-02-01T00:00:00Z'),
  );
  expect(await cash(sample)).toMatchObject({ data: '-20880.00' });
  await expect(db.transaction(async tx => {
    await seedDemoCashOpeningWithin(tx);
    throw new Error('Interrupted startup');
  })).rejects.toThrow('Interrupted startup');
  expect(await journalRows()).toEqual(original);

  await db.transaction(seedDemoCashOpeningWithin);
  const funded = await journalRows();
  expect(funded.slice(0, original.length)).toEqual(original);
  expect(funded.slice(original.length)).toMatchObject([
    { ...sample, journalRef: 'DEMO-CASH-OPENING', accountId: bank.id, debit: '50000.00', credit: '0.00' },
    { ...sample, journalRef: 'DEMO-CASH-OPENING', debit: '0.00', credit: '50000.00' },
  ]);
  expect(await cash(sample)).toMatchObject({ data: '29120.00' });
  expect(await cash(otherMaster)).toMatchObject({ data: '100.00' });
  expect(await cash(otherCompany)).toMatchObject({ data: '0.00' });

  await db.transaction(seedDemoCashOpeningWithin);
  expect(await journalRows()).toEqual(funded);
});
