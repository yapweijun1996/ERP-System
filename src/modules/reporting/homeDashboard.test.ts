import { and, eq, lt, sql, type SQLWrapper } from 'drizzle-orm';
import Decimal from 'decimal.js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { DB } from '../../data/db';
import type { Scope } from '../../data/repo';
import {
  account, appUser, company, customer, glEntry, inventoryAdjustment, invoice, master, product, purchaseOrder, purchaseOrderLine,
  salesCreditNote, salesCreditNoteLine, salesDebitNote, salesOrder, salesOrderApproval, salesOrderLine,
  salesQuotation, stockLevel, supplier, supplierDebitNote, supplierInvoice, warehouse,
} from '../../data/schema';
import { seedDemo } from '../../data/seed';
import { freshDb } from '../../test/helpers';
import { listStockValuationSummaryWithin } from '../inventory/valuation';
import { saveReorderRuleWithin } from '../inventory/replenishment';
import { parseHomePeriod, readHomeWidgetWithin, type HomeWidget } from './homeDashboard';

const sg = { masterFn: 'M1', companyFn: 'C-SG' };
const my = { masterFn: 'M1', companyFn: 'C-MY' };
const empty = { masterFn: 'M-EMPTY', companyFn: 'C-EMPTY' };
const period = { month: '2030-01', months: 1 } as const;
const now = new Date('2030-02-02T12:00:00Z');
const tenant = (table: { masterFn: SQLWrapper; companyFn: SQLWrapper }, scope: Scope) =>
  and(eq(table.masterFn, scope.masterFn), eq(table.companyFn, scope.companyFn));

describe('company home reporting', () => {
  let db: DB;
  let sgCustomer: typeof customer.$inferSelect;
  let myCustomer: typeof customer.$inferSelect;
  const read = (key: HomeWidget, scope: Scope = sg, asOf = now, chosen = period) =>
    readHomeWidgetWithin(db, scope, 1, key, chosen, asOf);

  beforeAll(async () => {
    db = await freshDb();
    await seedDemo(db);
    [sgCustomer] = await db.select().from(customer).where(and(tenant(customer, sg), eq(customer.code,'CUST1')));
    [myCustomer] = await db.insert(customer).values({...my,code:'HOME-MY-BUYER',name:'Malaysia Buyer'}).returning();
    await db.insert(master).values({ masterFn: empty.masterFn, loginCode: 'EMPTY-HOME', name: 'Empty' });
    await db.insert(company).values({ ...empty, name: 'Empty', country: 'MY', currency: 'MYR', taxRegime: 'SST', timeZone: 'Asia/Kuala_Lumpur' });
  });

  it.each<[HomeWidget, unknown]>([
    ['orders','0.00'], ['quotations','0.00'], ['payables','0.00'], ['cash','0.00'],
    ['receivables',{ totals:{ total:'0.00',overdue:'0.00' }, overdue:[] }],
    ['valuation',{ inventoryValue:'0',glValue:'0',difference:'0.00',warehouses:[] }],
    ['replenishment',{ count:0,rows:[] }],
    ['revenue',{ selected:'0.00',previous:'0.00',trend:expect.arrayContaining([{month:'2030-01',value:'0.00'}]) }],
    ['customers',[]], ['products',[]], ['salesApprovals',[]], ['purchaseApprovals',[]],
    ['stockApprovals',[]], ['matching',[]], ['journals',{glIssues:0,firstGlIssue:null}],
  ])('verifies empty company facts for %s', async (key,data) => {
    expect(await read(key,empty)).toMatchObject({currency:'MYR',asOf:'2030-02-02',data});
  });

  it('validates period shape and rejects non-month window inputs', () => {
    expect(parseHomePeriod('2030-01','3')).toEqual({month:'2030-01',months:3});
    expect(parseHomePeriod('2030-13','1')).toBeNull();
    expect(parseHomePeriod(['2030-01'],'1')).toBeNull();
    expect(parseHomePeriod('2030-01','12')).toBeNull();
  });

  it('reconciles seeded company cash KPIs to trial balance cash asset lines', async () => {
    const companies = await db.select({
      masterFn: company.masterFn, companyFn: company.companyFn, currency: company.currency,
    }).from(company).where(eq(company.masterFn, sg.masterFn));
    expect(companies).toHaveLength(2);
    // Both sample companies use UTC+08. Compare through the same January close.
    const close = new Date('2030-01-31T16:00:00Z');
    for (const scope of companies) {
      const balances = await db.select({
        code: account.code, type: account.type,
        debit: sql<string>`sum(${glEntry.debit})`, credit: sql<string>`sum(${glEntry.credit})`,
      }).from(glEntry).innerJoin(account, and(tenant(account, scope), eq(account.id, glEntry.accountId)))
        .where(and(tenant(glEntry, scope), lt(glEntry.postedAt, close)))
        .groupBy(account.code, account.type);
      const cash = balances.filter(({ code, type }) => code === '1000' && type === 'asset')
        .reduce((total, line) => total.plus(line.debit).minus(line.credit), new Decimal(0));
      expect(await read('cash', scope)).toMatchObject({ currency: scope.currency, data: cash.toFixed(2) });
      expect.soft(cash.toNumber(), scope.companyFn).toBeGreaterThanOrEqual(0);
    }
  });

  it('uses company-local half-open GL periods for sales and cash', async () => {
    await db.insert(account).values([
      {...my,code:'1000',name:'Cash and Bank',type:'asset'},
      {...my,code:'4000',name:'Revenue',type:'revenue'},
    ]).onConflictDoNothing();
    const accountRows = await db.select().from(account).where(eq(account.masterFn,sg.masterFn));
    const accountId = (scope: Scope, code: string) => accountRows.find(row=>row.companyFn===scope.companyFn&&row.code===code)!.id;
    const ledger = (scope:Scope, code:string, postedAt:string, debit:string, credit:string) =>
      ({...scope, accountId:accountId(scope,code), journalRef:'HOME-LEDGER',postedAt:new Date(postedAt),debit,credit});
    const before = await read('cash');
    await db.insert(glEntry).values([
      ledger(sg,'4000','2029-12-31T15:59:59Z','0','10'),
      ledger(sg,'4000','2029-12-31T16:00:00Z','0','25'),
      ledger(sg,'4000','2030-01-31T15:59:59Z','3','0'),
      ledger(sg,'4000','2030-01-31T16:00:00Z','0','100'),
      ledger(sg,'1000','2030-01-31T15:59:59Z','4','0'),
      ledger(sg,'1000','2030-01-31T16:00:00Z','50','0'),
      ledger(my,'1000','2030-01-01T12:00:00Z','1000','0'),
      ledger(my,'4000','2030-01-01T12:00:00Z','0','999'),
    ]);
    const revenue = await read('revenue');
    expect(revenue).toMatchObject({currency:'SGD',data:{selected:'22.00',previous:'10.00',trend:expect.arrayContaining([
      {month:'2029-02',value:'0.00'},{month:'2030-01',value:'22.00'},
    ])}});
    expect(await read('revenue',sg,new Date('2030-01-05T00:00:00Z'))).toMatchObject({data:{selected:'25.00'}});
    expect(await read('revenue',my)).toMatchObject({currency:'MYR',data:{selected:'999.00'}});
    expect(Number((await read('cash')).data)-Number(before.data)).toBe(4);
    expect(await read('journals')).toMatchObject({data:{firstGlIssue:'HOME-LEDGER'}});
  });

  it('excludes liability accounts even when their code matches the cash control', async () => {
    const [overdraft, clearing] = await db.insert(account).values([
      { ...empty, code: '1000', name: 'Bank overdraft', type: 'liability' },
      { ...empty, code: '9900', name: 'Clearing', type: 'equity' },
    ]).returning();
    const posting = { ...empty, journalRef: 'HOME-OVERDRAFT', postedAt: new Date('2030-01-01T00:00:00Z') };
    await db.insert(glEntry).values([
      { ...posting, accountId: overdraft.id, credit: '150.00' },
      { ...posting, accountId: clearing.id, debit: '150.00' },
    ]);
    expect(await read('cash', empty)).toMatchObject({ data: '0.00' });
  });

  it('values only live open pipeline records in functional currency', async () => {
    const before = await read('orders');
    const [owner] = await db.select().from(appUser).where(and(eq(appUser.masterFn,sg.masterFn),eq(appUser.username,'admin')));
    const insertOrder = (docNo:string, status:string, currency:string, orderDate:string, totalAmount:string) =>
      ({...sg, docNo,status,currency,orderDate,totalAmount,customerId:sgCustomer.id});
    await db.insert(salesOrder).values([
      {...insertOrder('HOME-ORDER-OPEN','pending_approval','SGD','2030-02-02','38.25'),salespersonUserId:owner.userId},
      insertOrder('HOME-ORDER-FX','draft','USD','2030-02-01','100'),
      insertOrder('HOME-ORDER-FUTURE','draft','SGD','2030-02-03','200'),
      insertOrder('HOME-ORDER-DONE','confirmed','SGD','2030-02-01','300'),
      { ...insertOrder('HOME-ORDER-MY','draft','MYR','2030-02-01','400'),...my,customerId:myCustomer.id },
    ]);
    const newQuote = (docNo:string,status:string,validUntil:string,currency:string) =>
      ({...sg,docNo,status,currency,validUntil,customerId:sgCustomer.id,quoteDate:'2030-01-31',totalAmount:'27.00'});
    await db.insert(salesQuotation).values([
      newQuote('HOME-Q-OPEN','accepted','2030-02-02','SGD'),
      newQuote('HOME-Q-EXPIRED','sent','2030-02-01','SGD'),
      newQuote('HOME-Q-CONVERTED','converted','2030-03-02','SGD'),
      newQuote('HOME-Q-FX','sent','2030-03-02','USD'),
      {...newQuote('HOME-Q-MY','sent','2030-03-02','MYR'),...my,customerId:myCustomer.id,totalAmount:'600.00'},
    ]);
    expect(Number((await read('orders')).data)-Number(before.data)).toBeCloseTo(38.25,2);
    expect(await readHomeWidgetWithin(db,sg,owner.userId,'orders',period,now,[owner.userId]))
      .toMatchObject({data:'38.25'});
    expect(await readHomeWidgetWithin(db,sg,owner.userId,'orders',period,now,[]))
      .toMatchObject({data:'0.00'});
    expect((await read('quotations')).data).toBe('27.00');
    expect(await read('quotations',my)).toMatchObject({currency:'MYR',data:'600.00'});
  });

  it('reuses exact aging buckets and excludes paid or future invoices', async () => {
    const asOf = new Date('2029-06-01T16:00:00Z');
    const [order] = await db.insert(salesOrder).values({
      ...sg, docNo:'HOME-AR-ORDER',customerId:sgCustomer.id,orderDate:'2029-04-01',currency:'SGD',
    }).returning();
    const prior = await read('receivables',sg,asOf);
    const base = {...sg,orderId:order.id,customerId:sgCustomer.id,currency:'SGD',netAmount:'50',taxAmount:'0',totalAmount:'50'};
    await db.insert(invoice).values([
      {...base,docNo:'HOME-AR-DUE',invoiceDate:'2029-05-03',status:'unpaid'},
      {...base,docNo:'HOME-AR-LATE',invoiceDate:'2029-05-02',status:'partially_paid',appliedAmount:'20'},
      {...base,docNo:'HOME-AR-PAID',invoiceDate:'2029-05-02',status:'paid',appliedAmount:'50'},
      {...base,docNo:'HOME-AR-FUTURE',invoiceDate:'2029-06-03',status:'unpaid'},
    ]);
    const report = await read('receivables',sg,asOf);
    const amount = (result:typeof report,bucket:'notDue'|'days1To30') =>
      Number((result.data as {totals:Record<string,string>}).totals[bucket]);
    expect(report.asOf).toBe('2029-06-02');
    expect(amount(report,'notDue')-amount(prior,'notDue')).toBe(50);
    expect(amount(report,'days1To30')-amount(prior,'days1To30')).toBe(30);
    await db.insert(invoice).values({...base,docNo:'HOME-AR-FX',invoiceDate:'2029-05-21',status:'unpaid',currency:'USD'});
    await expect(read('receivables',sg,asOf)).rejects.toMatchObject({code:'UNSUPPORTED_RECEIVABLE_CURRENCY'});
    await db.delete(invoice).where(and(eq(invoice.companyFn,sg.companyFn),eq(invoice.masterFn,sg.masterFn),eq(invoice.docNo,'HOME-AR-FX')));
  });

  it('returns due unpaid supplier invoices net of posted adjustments in the active currency', async () => {
    const asOf = new Date('2030-01-31T16:00:00Z');
    const [vendor] = await db.select().from(supplier).where(and(eq(supplier.masterFn,sg.masterFn),eq(supplier.companyFn,sg.companyFn)));
    const [po] = await db.insert(purchaseOrder).values({
      ...sg,docNo:'HOME-AP-PO',supplierId:vendor.id,orderDate:'2030-01-10',currency:'SGD',status:'received',
    }).returning();
    const before = await read('payables',sg,asOf);
    const invoiceFields = {...sg,orderId:po.id,supplierId:vendor.id,currency:'SGD',netAmount:'100',taxAmount:'0',totalAmount:'100'};
    const [bill] = await db.insert(supplierInvoice).values([
      {...invoiceFields,docNo:'HOME-AP-DUE',invoiceDate:'2030-02-01',status:'unpaid'},
      {...invoiceFields,docNo:'HOME-AP-FUTURE',invoiceDate:'2030-02-02',status:'unpaid'},
      {...invoiceFields,docNo:'HOME-AP-PAID',invoiceDate:'2030-01-01',status:'paid'},
      {...invoiceFields,docNo:'HOME-AP-FX',invoiceDate:'2030-01-01',status:'unpaid',currency:'USD'},
    ]).returning();
    const adjustment = {
      ...sg,supplierInvoiceId:bill.id,supplierId:vendor.id,currency:'SGD',netAmount:'17',taxAmount:'0',
      totalAmount:'17',taxCode:'ZR',taxRate:'0',reason:'Fixture for payable adjustment',
    };
    await db.insert(supplierDebitNote).values([
      {...adjustment,docNo:'HOME-AP-DEBIT',noteDate:'2030-01-30',status:'posted'},
      {...adjustment,docNo:'HOME-AP-DEBIT-FUTURE',noteDate:'2030-02-03',status:'posted'},
      {...adjustment,docNo:'HOME-AP-DEBIT-DRAFT',noteDate:'2030-01-30',status:'draft'},
    ]);
    expect(Number((await read('payables',sg,asOf)).data)-Number(before.data)).toBe(83);
  });

  it('ranks period net customer and product facts using traceable adjustments', async () => {
    const [item] = await db.select().from(product).where(and(eq(product.masterFn,sg.masterFn),eq(product.companyFn,sg.companyFn)));
    const [order] = await db.insert(salesOrder).values({
      ...sg,docNo:'HOME-RANK-ORDER',customerId:sgCustomer.id,orderDate:'2030-01-01',currency:'SGD',status:'confirmed',
    }).returning();
    const [line] = await db.insert(salesOrderLine).values({
      ...sg,orderId:order.id,productId:item.id,lineNo:1,description:item.name,qty:'1',unitPrice:'75',netAmount:'75',
      taxCode:'ZR',taxRate:'0',taxAmount:'0',
    }).returning();
    const [bill] = await db.insert(invoice).values({
      ...sg,docNo:'HOME-RANK-INVOICE',customerId:sgCustomer.id,orderId:order.id,invoiceDate:'2030-01-01',
      currency:'SGD',netAmount:'75',taxAmount:'0',totalAmount:'75',
    }).returning();
    const [note] = await db.insert(salesCreditNote).values({
      ...sg,docNo:'HOME-RANK-CREDIT',invoiceId:bill.id,noteDate:'2030-01-31',currency:'SGD',netAmount:'10',taxAmount:'0',totalAmount:'10',
    }).returning();
    await db.insert(salesCreditNoteLine).values({
      ...sg,creditNoteId:note.id,orderLineId:line.id,productId:item.id,lineNo:1,description:item.name,
      qty:'1',netAmount:'10',taxAmount:'0',
    });
    await db.insert(salesDebitNote).values({
      ...sg,docNo:'HOME-RANK-DEBIT',invoiceId:bill.id,noteDate:'2030-02-01',currency:'SGD',
      netAmount:'7',taxCode:'ZR',taxRate:'0',taxAmount:'0',totalAmount:'7',reason:'February correction',status:'posted',
    });
    expect((await read('customers')).data).toEqual([{id:sgCustomer.id,name:sgCustomer.name,value:'65.00'}]);
    expect((await read('products')).data).toEqual([{id:item.id,name:item.name,value:'65.00'}]);
    expect((await read('products',my)).data).toEqual([]);
  });

  it('reconciles warehouse cents and uses actual reorder positions with incoming stock', async () => {
    const [item] = await db.select().from(product).where(and(eq(product.masterFn,sg.masterFn),eq(product.companyFn,sg.companyFn)));
    const [vendor] = await db.select().from(supplier).where(and(eq(supplier.masterFn,sg.masterFn),eq(supplier.companyFn,sg.companyFn)));
    const [location] = await db.insert(warehouse).values({...sg,code:'WH-HOME',name:'Dashboard warehouse'}).returning();
    await db.insert(stockLevel).values({...sg,productId:item.id,warehouseId:location.id,qty:'2'});
    await saveReorderRuleWithin(db,sg,{
      productId:item.id,warehouseId:location.id,supplierId:vendor.id,minQty:'3',maxQty:'5',multipleQty:'2',unitCost:'1',
    });
    expect(await read('replenishment')).toMatchObject({data:{rows:expect.arrayContaining([
      expect.objectContaining({code:location.code,quantity:'4.0000'}),
    ])}});
    const [incoming] = await db.insert(purchaseOrder).values({
      ...sg,docNo:'HOME-REORDER-INBOUND',supplierId:vendor.id,warehouseId:location.id,
      orderDate:'2030-02-01',currency:'SGD',status:'draft',
    }).returning();
    await db.insert(purchaseOrderLine).values({
      ...sg,orderId:incoming.id,productId:item.id,lineNo:1,qty:'1',unitCost:'1',
      netAmount:'1',taxCode:'ZR',taxRate:'0',taxAmount:'0',
    });
    expect(await read('replenishment')).not.toMatchObject({
      data:{rows:expect.arrayContaining([expect.objectContaining({code:location.code})])},
    });
    expect(await read('replenishment',my)).not.toMatchObject({data:{rows:expect.arrayContaining([expect.objectContaining({code:location.code})])}});
    const summary = (await listStockValuationSummaryWithin(db,sg,{cursor:0})).data[0];
    const {data} = await read('valuation');
    expect(data).toMatchObject({
      inventoryValue:summary.inventoryValue,difference:summary.difference,
      warehouses:expect.arrayContaining([expect.objectContaining({name:location.code})]),
    });
    const warehouseRows = (data as {warehouses: Array<{value:string}>}).warehouses;
    expect(warehouseRows.reduce((total,row)=>total+Math.round(Number(row.value)*100),0))
      .toBe(Math.round(Number(summary.inventoryValue)*100));
  });

  it('returns scoped actionable approvals and receipt match failures', async () => {
    const [order] = await db.insert(salesOrder).values({
      ...sg,docNo:'HOME-APPROVAL-SO',customerId:sgCustomer.id,status:'pending_approval',currency:'SGD',orderDate:'2030-02-01',
    }).returning();
    await db.insert(salesOrderApproval).values({...sg,orderId:order.id,reason:'Report fixture'});
    const [vendor] = await db.select().from(supplier).where(and(eq(supplier.masterFn,sg.masterFn),eq(supplier.companyFn,sg.companyFn)));
    const [pending, blocked] = await db.insert(purchaseOrder).values([
      {...sg,docNo:'HOME-APPROVAL-PO',supplierId:vendor.id,orderDate:'2030-02-01',currency:'SGD',status:'pending_approval'},
      {...sg,docNo:'HOME-MATCH-BLOCK',supplierId:vendor.id,orderDate:'2030-02-01',currency:'SGD',status:'received'},
    ]).returning();
    const [location] = await db.select().from(warehouse).where(and(eq(warehouse.masterFn,sg.masterFn),eq(warehouse.companyFn,sg.companyFn)));
    const [count] = await db.insert(inventoryAdjustment).values({
      ...sg,docNo:'HOME-COUNT',warehouseId:location.id,adjustmentDate:'2030-02-01',kind:'count',status:'pending_approval',reason:'Count fixture',
    }).returning();
    expect((await read('salesApprovals')).data).toContainEqual({id:order.id,number:order.docNo});
    expect((await read('purchaseApprovals')).data).toContainEqual({id:pending.id,number:pending.docNo});
    expect((await read('stockApprovals')).data).toContainEqual({id:count.id,number:count.docNo});
    expect((await read('matching')).data).toContainEqual({id:blocked.id,number:blocked.docNo});
    for(const key of ['salesApprovals','purchaseApprovals','stockApprovals','matching'] as const){
      expect((await read(key,my)).data).not.toEqual(expect.arrayContaining([expect.objectContaining({number:expect.stringMatching(/^HOME-/)})]));
    }
  });
});
