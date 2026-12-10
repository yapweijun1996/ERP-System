#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { PDFDocument } from 'pdf-lib';
import { chromium } from 'playwright';

const port=process.env.PASS11_E2E_PORT||'4399';
const base=`http://127.0.0.1:${port}`;
const web=new URL('../../web/',import.meta.url);
const screenshots=new URL('../../docs/screenshots/pass11/',import.meta.url);
const preview=spawn(process.execPath,[new URL('node_modules/vite/bin/vite.js',web).pathname,
  'preview','--host','127.0.0.1','--port',port,'--strictPort'],{cwd:web,stdio:'ignore'});

async function waitForPreview(){
  for(let attempt=0;attempt<80;attempt++){
    if(preview.exitCode!==null)throw new Error('Vite preview exited before startup');
    if((await fetch(base).catch(()=>null))?.ok)return;
    await delay(250);
  }
  throw new Error('Vite preview did not start');
}

async function capture(page,name,width){
  if(process.env.ERP_CAPTURE_PASS11!=='1')return;
  await mkdir(screenshots,{recursive:true});
  await page.locator('#toaster .toast').first().waitFor({state:'detached'});
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:new URL(`${name}-${width}.jpg`,screenshots).pathname,
    type:'jpeg',quality:90,animations:'disabled'});
}

async function assertTouchTarget(locator){
  const box=await locator.boundingBox();
  assert(box&&box.width>=44&&box.height>=44,`Touch target ${JSON.stringify(box)}`);
}

async function assertFits(page,stage){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`Horizontal overflow at ${stage}`);
}

async function assertPdf(page,button,filename){
  const downloaded=page.waitForEvent('download');
  await button.click();
  const file=await downloaded;
  assert.match(file.suggestedFilename(),filename);
  const pdf=await PDFDocument.load(await readFile(await file.path()));
  assert(pdf.getPageCount()>0);
}

async function run(page,width){
  const loc=selector=>page.locator(selector);
  const root=loc('#viewRoot');
  const salesInvoice=root.locator('[data-sales-invoice]');
  const go=(route,params)=>page.evaluate(([name,options])=>window.navigate(name,options),[route,params]);
  const quoteNo='Q-PASS11';
  const reviseNo='Q-PASS11-R2';
  const pendingErrors=[];
  page.on('pageerror',error=>pendingErrors.push(error.message));
  page.on('console',message=>{
    if(message.type()==='error'||message.text().startsWith('Missing i18n key'))pendingErrors.push(message.text());
  });
  await page.addInitScript(()=>{
    localStorage.setItem('aria-lang','zh');
    localStorage.setItem('aria-setup-wizard-complete','1');
    localStorage.setItem('aria-active-company-fn','C-SG');
    localStorage.setItem('aria-active-user-email','admin@acme.co');
    localStorage.setItem('aria-demo-auth',JSON.stringify({
      signedIn:true,email:'admin@acme.co',at:new Date(0).toISOString(),
    }));
  });
  await page.goto(base+'/#new-quotation',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.ErpSystemData?.databaseReady===true);
  const fixture=await page.evaluate(async()=>{
    const a=window.ErpSystemData;
    const [buyers,products,warehouses,prices]=await Promise.all([
      a.list('sales/customers'),a.list('inventory/products'),a.list('inventory/warehouses'),a.list('sales/price-lists'),
    ]);
    return {
      buyer:buyers.data.find(row=>row.code==='CUST1').id,
      product:products.data.find(row=>row.sku==='SG-WIDGET').id,
      warehouse:warehouses.data.find(row=>row.code==='WH-SALES').id,
      priceList:prices.data.find(row=>row.code==='PL-DEMO').id,
    };
  });
  await loc('#newQuoteNo').fill(quoteNo);
  await loc('#newQuoteCustomer').selectOption(String(fixture.buyer));
  await loc('#newQuoteWarehouse').selectOption(String(fixture.warehouse));
  await loc('#newQuotePriceList').selectOption(String(fixture.priceList));
  await loc('[data-line-product]').selectOption(String(fixture.product));
  await loc('[data-line-qty]').fill('2');
  await loc('[data-line-price]').fill('50');
  await loc('[data-create-quote]').click();
  await root.locator('h1 .dnum').getByText(quoteNo,{exact:true}).waitFor();
  await loc('[data-revise-quote]').click();
  await loc('#newQuoteNo').fill(reviseNo);
  assert.equal(Number(await loc('[data-line-qty]').inputValue()),2);
  assert.equal(Number(await loc('#newQuotePriceList').inputValue()),fixture.priceList);
  await loc('[data-create-quote]').click();
  await root.locator('h1 .dnum').getByText(reviseNo,{exact:true}).waitFor();
  await loc('[data-quote-previous]').click();
  await root.getByText('已被替代',{exact:true}).waitFor();
  await loc('[data-quote-newer]').click();
  await loc('[data-quote-action="issue"]').click();
  await loc('[data-quote-action="accept"]').click();
  await loc('[data-quote-action="convert-to-order"]').waitFor();
  await assertFits(page,'quotation');
  if(width===375)await assertTouchTarget(loc('[data-quote-action="convert-to-order"]'));
  await capture(page,'quotation',width);
  await assertPdf(page,loc('[data-quote-pdf]'),/^Q-PASS11-R2\.pdf$/);
  await loc('[data-quote-action="convert-to-order"]').click();
  await loc('[data-so-review]').waitFor();
  const order=await root.locator('h1 .dnum').innerText();
  const lockedQuote=await page.evaluate(async docNo=>(await window.ErpSystemData.list('sales/orders',{docNo,limit:1})).data[0],order.trim());
  assert.equal(lockedQuote.warehouseId,fixture.warehouse);
  assert.equal(lockedQuote.priceListId,fixture.priceList);
  await loc('[data-so-review]').click();
  await loc('#modalEl').getByText('已接受的报价单 Q-PASS11-R2 需要订单审批。',{exact:false}).waitFor();
  assert.doesNotMatch(await loc('#modalEl').innerText(),/pending_approval|Accepted quotation/);
  await loc('[data-sales-review-approve]').click();
  await loc('#salesApprovalNote').fill('核准此报价转换单');
  await loc('[data-sales-decision-confirm]').click();
  await loc('[data-act="confirm-order"]').click();
  await loc('[data-so-delivery]').click();
  await loc('[data-view-delivery-invoice]').click();
  await salesInvoice.waitFor();
  const invoiceNo=(await salesInvoice.locator('h1 .dnum').innerText()).trim();
  assert.equal(invoiceNo,'INV-'+order.trim());
  const record=loc('[data-record-receipt]');
  if(width===375)await assertTouchTarget(record);
  await record.click();
  const dialog=page.getByRole('dialog',{name:'收款核销'});
  await dialog.waitFor();
  await dialog.locator('[name=reference]').fill('首期到账');
  await dialog.locator('[name=amount]').fill('40.00');
  await dialog.locator('[name^=invoice-]').first().fill('40.00');
  if(width===375){
    await assertTouchTarget(dialog.locator('[data-settlement-submit]'));
    await assertTouchTarget(dialog.locator('[name^=invoice-]').first());
  }
  await assertFits(page,'payment allocation');
  await capture(page,'payment-allocation',width);
  await dialog.locator('[data-settlement-submit]').click();
  await salesInvoice.locator('.dactions').getByText('部分已收款',{exact:true}).waitFor();
  const invoiceId=await page.evaluate(async no=>{
    const {data}=await window.ErpSystemData.list('sales/invoices',{docNo:no,limit:1});
    if(data[0].status!=='partially_paid'||data[0].appliedAmount!=='40.00')throw new Error(JSON.stringify(data[0]));
    return data[0].id;
  },invoiceNo);
  await record.click();
  await dialog.locator('[name=reference]').fill('尾款及预收款');
  await dialog.locator('[name=amount]').fill('75.00');
  await dialog.locator('[name^=invoice-]').first().fill('69.00');
  await dialog.locator('[data-settlement-submit]').click();
  await salesInvoice.locator('.dactions').getByText('已付款',{exact:true}).waitFor();
  assert.equal(await record.count(),0);
  assert.equal(await page.evaluate(async id=>(await window.ErpSystemData.get('sales/invoices',id)).data.status,invoiceId),'paid');

  await loc('[data-new-invoice-credit]').click();
  const creditDialog=page.getByRole('dialog',{name:'开具贷项通知单'});
  await creditDialog.locator('[name=reason]').fill('发票金额更正');
  await creditDialog.locator('[name^=line-]').first().fill('1');
  await creditDialog.locator('[data-settlement-submit]').click();
  await root.locator('[data-credit-document]').waitFor();
  if(width===375)await assertTouchTarget(loc('[data-credit-apply]'));
  await assertFits(page,'credit note');
  await capture(page,'credit-note',width);

  await loc('[data-credit-apply]').click();
  const allocation=page.getByRole('dialog',{name:'核销贷项'});
  await allocation.locator('[name^=invoice-]').first().fill('10.00');
  await allocation.locator('[data-settlement-submit]').click();
  await root.locator('.sales-settlement-entry').filter({hasText:'10.00'}).waitFor();
  await loc('[data-credit-refund]').click();
  const refund=page.getByRole('dialog',{name:'贷项退款'});
  assert.equal(await refund.locator('[name=amount]').inputValue(),'44.50');
  await refund.locator('[name=reference]').fill('退款到账');
  await refund.locator('[data-settlement-submit]').click();
  await root.getByText('已退款 · 银行转账',{exact:true}).waitFor();
  await loc('[data-credit-source]').click();
  await loc('[data-invoice-delivery]').click();
  await loc('[data-delivery-new-return]').click();
  await loc('#returnReason').fill('客户退回一件商品');
  await loc('[data-return-create]').click();
  await loc('[data-return-action="receive-and-credit"]').click();
  await root.locator('[data-credit-document]').waitFor();
  await loc('[data-credit-delivery]').waitFor();

  await go('ar-aging');
  await root.getByRole('heading',{name:'应收账龄',exact:true}).waitFor();
  await root.locator('[data-ar-statement]').first().waitFor();
  await assertFits(page,'AR aging');
  await capture(page,'ar-aging',width);
  await root.locator(`[data-ar-statement="${fixture.buyer}"]`).first().click();
  const statement=page.getByRole('dialog',{name:'客户对账单'});
  await statement.waitFor();
  assert.match(await statement.innerText(),/未核销贷项/);
  await assertPdf(page,statement.locator('[data-statement-pdf]'),/^statement-CUST1-.*\.pdf$/);
  await statement.getByRole('button',{name:'关闭',exact:true}).last().click();
  if(width===1440){
    for(const [lang,title] of [['ms','Penyata pelanggan'],['ja','顧客残高明細'],['vi','Bảng đối chiếu công nợ'],
      ['en','Customer statement'],['zh','客户对账单']]){
      assert(await page.evaluate(language=>window.setLang(language),lang));
      const customer=root.locator(`[data-ar-statement="${fixture.buyer}"]`).first();
      await customer.getByText('Beta Pte Ltd',{exact:true}).waitFor();
      await customer.click();
      const localized=page.getByRole('dialog',{name:title,exact:true});
      await localized.waitFor();
      await localized.locator('.modal-head .iconbtn').click();
      await localized.waitFor({state:'detached'});
    }
  }
  assert.deepEqual(pendingErrors,[],`Console errors at ${width}px`);
  console.log(`PASS ${width}px: quote revision, approval, delivery, partial and full payment, credit note, AR statement and 0 console errors`);
}

let browser;
try{
  await waitForPreview();
  browser=await chromium.launch();
  for(const [width,height] of [[1440,900],[375,812]]){
    const context=await browser.newContext({viewport:{width,height},hasTouch:width===375,
      isMobile:width===375,serviceWorkers:'block'});
    try{
      const page=await context.newPage();
      page.setDefaultTimeout(20000);
      await run(page,width);
    }finally{await context.close();}
  }
}finally{
  await browser?.close();
  if(preview.exitCode===null){preview.kill();await once(preview,'exit');}
}
