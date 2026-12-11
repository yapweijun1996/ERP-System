#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = process.env.PASS12_E2E_PORT || '4396';
const base = `http://127.0.0.1:${port}`;
const web = new URL('../../web/',import.meta.url);
const output = new URL('../../docs/screenshots/pass12/',import.meta.url);
const cashCapture = new URL('../../docs/screenshots/pass13/',import.meta.url);
const preview = spawn(process.execPath,[new URL('node_modules/vite/bin/vite.js',web).pathname,
  'preview','--host','127.0.0.1','--port',port,'--strictPort'],{cwd:web,stdio:'ignore'});
const locales = new Map([
  ['en','Business overview'], ['ms','Ringkasan perniagaan'], ['zh','经营总览'],
  ['ja','経営ダッシュボード'], ['vi','Tổng quan kinh doanh'],
]);
const englishLabels = ['Key figures','Net sales','Open sales orders','Receivables aging','Top customers',
  'Top products','Inventory by warehouse','Needs attention','Reorder suggestions','Reporting period','Could not load this report.'];

async function waitForPreview(){
  for(let attempt=0;attempt<80;attempt++){
    if(preview.exitCode!==null) throw new Error('Vite preview exited before startup');
    if((await fetch(base).catch(()=>null))?.ok) return;
    await delay(250);
  }
  throw new Error('Vite preview did not start');
}

async function waitForWidgets(page){
  await page.locator('[data-home-dashboard]').waitFor({timeout:45000});
  await page.waitForFunction(()=>!document.querySelector('[data-home-panel][data-state="loading"]'));
  const errors = await page.locator('[data-home-panel][data-state="error"]').allTextContents();
  assert.deepEqual(errors,[]);
}

async function fits(page){
  assert(await page.evaluate(()=>{
    const home=document.querySelector('[data-home-dashboard]');
    return document.documentElement.scrollWidth<=innerWidth+1 &&
      home.scrollWidth<=home.clientWidth+1 &&
      [...home.querySelectorAll('.home-panel')].every(node=>node.scrollWidth<=node.clientWidth+1);
  }), 'Dashboard and cards fit the viewport');
}

async function touchTargets(page){
  const undersized = await page.locator('[data-home-dashboard] :is(button,a,select):visible').evaluateAll(nodes=>
    nodes.filter(node=>node.getBoundingClientRect().height<44||node.getBoundingClientRect().width<44)
      .map(node=>node.textContent.trim()||node.getAttribute('aria-label')));
  assert.deepEqual(undersized,[]);
}

async function assertContrast(page){
  const results = await page.evaluate(()=>{
    const styles=getComputedStyle(document.documentElement);
    function rgb(key){
      return styles.getPropertyValue(key).trim().slice(1).match(/../g).map(value=>parseInt(value,16)/255);
    }
    function luminance(key){
      return rgb(key).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4)
        .reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
    }
    return ['--fg','--muted','--accent','--violet','--teal'].map(key=>{
      const values=[luminance(key),luminance('--surface')].sort((a,b)=>b-a);
      return (values[0]+.05)/(values[1]+.05);
    });
  });
  assert(results.slice(0,2).every(ratio=>ratio>=4.5),`Text contrast ${results}`);
  assert(results.slice(2).every(ratio=>ratio>=3),`Chart contrast ${results}`);
}

async function navigate(page,route,params={}){
  await page.evaluate(([name,args])=>window.navigate(name,args),[route,params]);
}

async function verifySeededCash(page,currency,amount){
  const cash=await page.evaluate(async()=>{
    const adapter=window.ErpSystemData;
    const {data:accounts}=await adapter.list('finance/accounts',{limit:100});
    const bank=accounts.find(row=>row.code==='1000'&&row.type==='asset');
    const {data:legs}=await adapter.list('finance/gl-entries',{accountId:bank.id,limit:100});
    const [month,months]=document.querySelector('[data-home-period]').value.split('|');
    const {data}=await adapter.dashboardWidget('cash',{month,months:Number(months)});
    return {amount:data,ledger:legs.reduce((balance,leg)=>balance+Number(leg.debit)-Number(leg.credit),0)};
  });
  assert.deepEqual(cash,{amount:amount.toFixed(2),ledger:amount});
  assert.match(await page.locator('[data-home-widget="cash"]').innerText(),new RegExp(currency));
}

async function capture(page,width,theme,directory=output){
  if(directory===output&&process.env.ERP_CAPTURE_PASS12!=='1') return;
  await mkdir(directory,{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  const contentHeight=await page.locator('[data-home-dashboard]').evaluate(node=>Math.ceil(node.getBoundingClientRect().height));
  const viewport=page.viewportSize();
  await page.setViewportSize({width,height:Math.max(viewport.height,contentHeight+(width===375?110:80))});
  await page.screenshot({path:new URL(`dashboard-zh-${width}-${theme}.jpg`,directory).pathname,
    type:'jpeg',quality:89,animations:'disabled'});
  await page.setViewportSize(viewport);
}

async function run(browser,width){
  const context=await browser.newContext({
    viewport:{width,height:width===375?812:1000},serviceWorkers:'block',
    hasTouch:width===375,isMobile:width===375,
  });
  try{
    const page=await context.newPage();
    const consoleErrors=[];
    page.on('pageerror',error=>consoleErrors.push(error.message));
    page.on('console',message=>{
      if(message.type()==='error'||message.text().startsWith('Missing i18n key')) consoleErrors.push(message.text());
    });
    await page.addInitScript(()=>{
      localStorage.setItem('aria-lang','zh');
      localStorage.setItem('aria-theme','light');
      localStorage.setItem('aria-setup-wizard-complete','1');
      localStorage.setItem('aria-active-company-fn','C-SG');
      if(!localStorage.getItem('aria-active-user-email')) localStorage.setItem('aria-active-user-email','admin@acme.co');
      if(!localStorage.getItem('aria-demo-auth')) localStorage.setItem('aria-demo-auth',JSON.stringify({
        signedIn:true,email:'admin@acme.co',at:new Date(0).toISOString(),
      }));
      window.homeEvidence={};
      const observe = new MutationObserver(()=>{
        const root=document.querySelector('[data-home-dashboard]');
        if(!root || !root.getClientRects().length) return;
        if(!window.homeEvidence.mounted){
          window.homeEvidence.mounted=performance.now();
          window.homeEvidence.positions=['.home-kpi-grid','.home-chart-grid','.home-attention']
            .map(selector=>root.querySelector(selector)?.getBoundingClientRect().top);
          window.homeEvidence.skeletons=root.querySelectorAll('[data-state="loading"]').length;
        }
        if(root.querySelector('[data-state="loading"]')) return;
        window.homeEvidence.ready=performance.now();
        window.homeEvidence.finalPositions=['.home-kpi-grid','.home-chart-grid','.home-attention']
          .map(selector=>root.querySelector(selector)?.getBoundingClientRect().top);
        observe.disconnect();
      });
      observe.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['data-state']});
    });
    await page.goto(base+'/',{waitUntil:'domcontentloaded'});
    await waitForWidgets(page);
    const evidence = await page.evaluate(()=>window.homeEvidence);
    assert(evidence.skeletons>=13,evidence.skeletons);
    for(const [index,position] of evidence.positions.entries()){
      assert(Math.abs(position-evidence.finalPositions[index])<2,JSON.stringify(evidence));
    }
    const seedTime=Math.round(evidence.ready-evidence.mounted);
    assert(seedTime<1500,`Dashboard seed reporting took ${seedTime}ms`);
    assert.equal(new URL(page.url()).hash,'#dashboard');
    assert.equal(await page.locator('.home-kpi-grid .home-metric-link').count(),8);
    await fits(page);
    await touchTargets(page);
    await assertContrast(page);
    await verifySeededCash(page,'SGD',29120);
    if(width===1440&&process.env.ERP_CAPTURE_PASS13==='1') await capture(page,width,'light',cashCapture);

    const trend = page.locator('[data-home-widget="trend"]');
    assert.equal(await trend.locator('[data-chart-point]').count(),12);
    const tip = trend.locator('[data-chart-tip]');
    const tipBefore = await tip.innerText();
    const plot = trend.locator('[data-chart-plot]');
    if(width===375) await plot.tap({position:{x:40,y:40}});
    else await plot.hover({position:{x:40,y:40}});
    assert.notEqual(await tip.innerText(),tipBefore);
    await trend.locator('[data-chart-step="1"]').focus();
    await page.keyboard.press('Enter');
    assert.notEqual(await tip.innerText(),tipBefore);

    const age = page.locator('[data-home-widget="aging"] [data-chart-bar]').last();
    await age.click();
    assert.equal(await age.getAttribute('aria-pressed'),'true');
    await age.locator('[aria-hidden="true"].home-bar-tip').waitFor({state:'visible'});

    const periods = await page.evaluate(async()=>{
      const data=await window.ErpSystemData.list('sales/invoices',{limit:100});
      const months=[...new Set(data.data.map(row=>new Date(row.invoiceDate).toISOString().slice(0,7)))].sort().reverse();
      for(const month of months){
        const [customers,products]=await Promise.all(['customers','products'].map(widget=>
          window.ErpSystemData.dashboardWidget(widget,{month,months:1})));
        if(customers.data.length&&products.data.length) return month;
      }
      return null;
    });
    assert(periods,'Expected an actual seeded period with sales rankings');
    await page.locator('[data-home-period]').selectOption(periods+'|1');
    await waitForWidgets(page);
    assert(await page.locator('[data-home-widget="products"] [data-chart-bar]').count()>0);
    assert(await page.locator('[data-home-widget="customers"] [data-chart-bar]').count()>0);
    const rankedBar=page.locator('[data-home-widget="products"] [data-chart-bar]').first();
    await rankedBar.click();
    assert.equal(await rankedBar.getAttribute('aria-pressed'),'true');
    assert(await rankedBar.locator('.home-bar-tip').evaluate(node=>
      node.getBoundingClientRect().top<node.closest('.home-bars').getBoundingClientRect().bottom));
    await rankedBar.click();
    await page.locator('[data-home-widget="warehouses"] [data-chart-bar]').first().waitFor();
    const currentPeriod = await page.evaluate(async()=>{
      const adapter=window.ErpSystemData;
      const [buyers,products,warehouses]=await Promise.all([
        adapter.list('sales/customers'),adapter.list('inventory/products'),adapter.list('inventory/warehouses'),
      ]);
      const product=products.data.find(row=>row.sku==='SG-WIDGET');
      const warehouseId=warehouses.data.find(row=>row.code==='WH-SALES').id;
      const customerId=buyers.data.find(row=>row.code==='CUST1').id;
      const orderDate=new Intl.DateTimeFormat('en-CA',{
        timeZone:DB.company.timeZone,year:'numeric',month:'2-digit',day:'2-digit',
      }).format(new Date());
      const scope={month:orderDate.slice(0,7),months:1};
      const before=(await adapter.dashboardWidget('revenue',scope)).data.selected;
      const order=await adapter.create('sales/orders',{
        docNo:'SO-PASS12',customerId,warehouseId,orderDate,currency:'SGD',
        lines:[{productId:product.id,qty:'2',unitPrice:'100',taxCode:'SR'}],
      },crypto.randomUUID());
      await adapter.action('sales/orders',order.data.id,'approve',{note:'Approved for dashboard verification'},crypto.randomUUID());
      const posted=await adapter.action('sales/orders',order.data.id,'confirm',{warehouseId},crypto.randomUUID());
      const after=(await adapter.dashboardWidget('revenue',scope)).data.selected;
      return {month:scope.month,change:Number(after)-Number(before),net:posted.data.net};
    });
    assert.equal(currentPeriod.change,currentPeriod.net);
    assert.equal(currentPeriod.net,200);
    await navigate(page,'dashboard');
    await waitForWidgets(page);
    await page.locator('[data-home-period]').selectOption(currentPeriod.month+'|1');
    await waitForWidgets(page);
    await age.click();
    await age.evaluate(node=>node.blur());
    if(width!==375) await page.mouse.move(8,8);
    await capture(page,width,'light');
    await page.evaluate(()=>{document.documentElement.dataset.theme='dark'; document.documentElement.style.colorScheme='dark';});
    await assertContrast(page);
    await capture(page,width,'dark');

    for(const [locale,heading] of locales){
      assert(await page.evaluate(code=>window.setLang(code),locale));
      await page.getByRole('heading',{name:heading,exact:true}).waitFor();
      await waitForWidgets(page);
      await fits(page);
      assert.equal(await page.locator('[data-home-period]').inputValue(),currentPeriod.month+'|1');
      const text = await page.locator('[data-home-dashboard]').innerText();
      assert(!text.includes('homeDashboard.'));
      if(locale!=='en') for(const label of englishLabels) assert(!text.includes(label),`${locale} left English text ${label}`);
    }

    assert(await page.evaluate(()=>window.setLang('en')));
    await waitForWidgets(page);
    await page.evaluate(()=>{
      const adapter=window.ErpSystemData;
      const read=adapter.dashboardWidget;
      let first=true;
      adapter.dashboardWidget=(key,period)=>{
        if(key==='cash'&&first){ first=false; return Promise.reject(new Error('Test widget failure')); }
        return read(key,period);
      };
    });
    await navigate(page,'dashboard');
    const cash = page.locator('.home-metric-panel[data-home-widget="cash"]');
    await cash.and(page.locator('[data-state="error"]')).waitFor();
    await page.locator('[data-home-widget="revenue"][data-state="ready"]').waitFor();
    await cash.getByRole('button',{name:'Retry'}).click();
    await cash.locator('a').waitFor();
    await waitForWidgets(page);
    await cash.locator('a').click();
    await page.locator('#viewRoot[data-screen-route="account-ledger"] .ledger-detail').waitFor();
    assert.equal(await page.evaluate(()=>DB.acctLedgerDocs['1000'].close),29120);
    await navigate(page,'gl');
    const cashTotal=page.locator('#viewRoot[data-screen-route="gl"] .so-kpi').first();
    assert.match(await cashTotal.innerText(),/29,120/);
    await navigate(page,'bank-rec');
    await page.locator('[data-bank-empty-import]').waitFor();

    const start=await page.evaluate(()=>performance.now());
    await navigate(page,'dashboard');
    await waitForWidgets(page);
    const warmTime=Math.round(await page.evaluate(start=>performance.now()-start,start));
    assert(warmTime<1500,`Warm dashboard navigation took ${warmTime}ms`);
    const overdue = page.locator('[data-home-widget="overdue"] [data-home-route]').first();
    await overdue.click();
    await page.locator('#viewRoot[data-screen-route="sales-invoice"] [data-sales-invoice]').waitFor();
    await navigate(page,'dashboard');
    await waitForWidgets(page);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('.topbar').isVisible(),false);
    assert(await page.locator('[data-home-widget="revenue"]').isVisible());
    await page.emulateMedia({media:'screen'});

    await page.evaluate(()=>window.ErpSystemData.switchCompany('C-MY'));
    await navigate(page,'dashboard');
    await waitForWidgets(page);
    assert.equal(await page.locator('.home-company').innerText(),'Acme Malaysia');
    await verifySeededCash(page,'MYR',41658);
    await page.evaluate(()=>window.ErpSystemData.switchCompany('C-SG'));

    await page.evaluate(()=>window.ErpSystemDemo.switchUser('sales@acme.co'));
    await page.reload({waitUntil:'domcontentloaded'});
    await waitForWidgets(page);
    assert.equal(await page.locator('.home-metric-link').count(),1);
    assert.equal(await page.locator('[data-home-widget="cash"]').count(),0);
    assert.equal(await page.locator('[data-home-widget="valuation"]').count(),0);
    assert.equal(await page.evaluate(async()=>{
      try{ await window.ErpSystemData.dashboardWidget('cash',{month:'2026-06',months:1}); return null; }
      catch(error){ return error.status; }
    }),403);
    assert.deepEqual(consoleErrors,[]);
    console.log(`PASS ${width}px · 5 locales, both themes · seeded shell ${seedTime}ms, warm navigation ${warmTime}ms · 0 console errors`);
  }finally{ await context.close(); }
}

let browser;
try{
  await waitForPreview();
  browser=await chromium.launch();
  for(const width of [1440,375]) await run(browser,width);
}finally{
  await browser?.close();
  preview.kill();
  if(preview.exitCode===null) await once(preview,'exit');
}
