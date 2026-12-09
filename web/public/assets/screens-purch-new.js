/* ============================================================
   ARIA ERP — New Purchase Order wizard (create flow)
   3 steps: Supplier & details → Order lines → Review & confirm.
   Reached from Quick create, the command palette and the
   Purchase Orders list. Confirms to the PO list.
   Mirrors the Sales Order wizard; buys at item cost, suggests
   reorder quantities, and submits every new PO into the canonical
   maker-checker approval workflow.
   ============================================================ */
SCREENS['new-purchase-order'] = async function(root, params){
  await Promise.all([prepareCanonicalPurchasingData(), prepareCanonicalProjectData()]);
  const TODAY=typeof workingPeriodEndDate==='function'?workingPeriodEndDate():new Date().toISOString().slice(0,10);
  const poSuffix=typeof crypto!=='undefined'&&crypto.randomUUID
    ?crypto.randomUUID().replaceAll('-','').slice(0,8).toUpperCase()
    :String(Date.now()).slice(-8);
  const poDocNo=`PO-${TODAY.replaceAll('-','')}-${poSuffix}`;

  const S={ step:0, reached:0,
    supplier:(params&&params.supplier)||'', orderDate:TODAY,
    requisitionId:(params&&params.requisitionId)?Number(params.requisitionId):null,
    projectId:null, warehouseId:DB.purchasingDefaultWarehouseId, taxRule:null, submitting:false,
    lines:[] /* {sku,name,uom,qty,price} */ };
  const sourceReq=S.requisitionId?(DB.purchaseReqs||[]).find(r=>r.id===S.requisitionId):null;

  const sup=()=>DB.suppliers.find(s=>s.code===S.supplier);
  // suggest the items this supplier is most likely to replenish: those at/under reorder
  const lowItems=()=>DB.items.filter(it=>it.onHand-it.alloc<=it.reorder);
  function totals(){
    return window.ErpReportRuntime.estimatePurchaseOrder(S.lines,S.taxRule?.rate??null);
  }

  /* ---------------- STEP 1 — supplier & details ---------------- */
  function step1(){
    const s=sup();
    const lows=lowItems().length;
    const sidebar=s?indicator({tone:'ok',icon:'shield',label:t('purchase.supplierAccount'),
        value:money0(s.balance),sub:ts(s.status)})
      :`<div style="color:var(--muted);font-size:13px;padding:6px 2px">${esc(t('purchase.chooseSupplier'))}</div>`;
    const repl=lows?`<div class="sumcard" style="margin-top:12px"><div class="sectitle" style="margin-top:0;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700;margin-bottom:10px">${esc(t('purchase.replenishment'))}</div>${indicator({tone:'warn',icon:'box',label:t('purchase.belowReorder'),value:String(lows),sub:t('purchase.replenishmentHint')})}</div>`:'';
    const reqPanel=sourceReq?`<div class="sumcard" style="margin-top:12px"><div class="sectitle" style="margin-top:0;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700;margin-bottom:10px">${esc(t('purchase.fromRequisition'))}</div>${indicator({tone:'accent',icon:'list',label:sourceReq.no,value:money0(sourceReq.value),sub:`${esc(sourceReq.requestedBy)} · ${esc(sourceReq.dept)} · ${esc(formatDate(sourceReq.need))}`})}</div>`:'';
    return `<div class="doclayout"><div class="docmain">
      <div class="panel">
        <div class="panel-h">${ic('truck')}<h3>${esc(t('purchase.supplier'))}</h3></div>
        <div class="panel-body">
          <div class="fld"><span>${esc(t('purchase.supplier'))} <span class="req">*</span></span>
            <input type="search" id="wSupSearch" class="select-filter" autocomplete="off" placeholder="${esc(t('quickCreate.searchSuppliers'))}" aria-label="${esc(t('quickCreate.searchSuppliers'))}">
            <select id="wSup"><option value="">${esc(t('purchase.chooseSupplier'))}</option>
              ${DB.suppliers.map(s=>`<option value="${s.code}" ${s.code===S.supplier?'selected':''}>${esc(s.name)} · ${esc(s.code)}</option>`).join('')}</select></div>
          ${s?`<div class="fld" style="margin-top:12px"><span>${esc(t('col.status'))}</span><input value="${esc(ts(s.status))}" readonly></div>`:''}
        </div>
      </div>
      <div class="panel">
        <div class="panel-h">${ic('receipt')}<h3>${esc(t('purchase.orderDetails'))}</h3></div>
        <div class="panel-body">
          <div class="fldrow c3">
            <div class="fld"><span>${esc(t('purchase.orderDate'))}</span><input type="date" id="wDate" value="${S.orderDate}"></div>
            <div class="fld"><span>${esc(t('common.currency'))}</span><input value="${esc(DB.company.currency)}" readonly></div>
            <div class="fld"><span>${esc(t('purchase.orderNumber'))}</span><input value="${esc(poDocNo)}" readonly></div>
          </div>
          <div class="fld" style="margin-top:12px"><span>${esc(t('purchase.project'))}</span>
            <select id="wProject"><option value="">${esc(t('purchase.noProject'))}</option>
              ${DB.projects.map(p=>`<option value="${p.id}" ${p.id===S.projectId?'selected':''}>${esc(p.no)} · ${esc(p.name)}</option>`).join('')}</select></div>
          <label class="fld" style="margin-top:12px"><span>${esc(t('common.warehouse'))}</span>
            <select id="wWarehouse">${warehouseOptionsHtml(DB.purchasingWarehouses||[],S.warehouseId)}</select></label>
        </div>
      </div>
    </div>
    <aside class="summary"><div class="sumcard"><div class="sectitle" style="margin-top:0;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700;margin-bottom:10px">${esc(t('purchase.supplierAccount'))}</div>${sidebar}</div>${repl}${reqPanel}</aside></div>`;
  }
  function wire1(){
    const su=$('#wSup'); su.addEventListener('change',()=>{ S.supplier=su.value; render(); });
    bindSelectFilter($('#wSupSearch'),su,t('quickCreate.noMatches'));
    $('#wDate').addEventListener('change',event=>{
      S.orderDate=event.target.value;
      S.taxRule=null;
      S.reached=0;
      render();
    });
    const warehouse=$('#wWarehouse');
    warehouse.addEventListener('change',()=>{ S.warehouseId=Number(warehouse.value)||null; });
    const pr=$('#wProject'); pr&&pr.addEventListener('change',()=>{ S.projectId=pr.value?Number(pr.value):null; });
  }

  /* ---------------- STEP 2 — order lines ---------------- */
  function suggestQty(it){ return it.roq || Math.max(it.reorder - (it.onHand-it.alloc), 1); }
  function lineRows(){
    if(!S.lines.length) return `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:26px">${esc(t('purchase.noLines'))}</td></tr>`;
    return S.lines.map((l,i)=>{
      const ext=l.qty*l.price;
      const it=DB.items.find(x=>x.sku===l.sku); const cover=it?it.onHand-it.alloc:0;
      return `<tr data-i="${i}">
        <td class="lineno">${i+1}</td>
        <td class="l li-name"><b>${esc(l.name)}</b><small>${esc(l.sku)} · ${esc(t('inv.col.onhand'))} ${num(Math.max(0,cover))} ${esc(l.uom)} · ${esc(t('inv.col.reorder'))} ${num(it?it.reorder:0)}</small></td>
        <td><input class="lineinput wQty" type="number" min="1" value="${l.qty}" style="width:72px"></td>
        <td><input class="lineinput wPrice" type="number" min="0" step="0.01" value="${l.price}" style="width:88px"></td>
        <td class="tnum"><b>${money(ext)}</b></td>
        <td style="text-align:center"><button class="iconbtn wDel" aria-label="${esc(t('purchase.removeLine'))}" style="width:28px;height:28px">${ic('trash')}</button></td></tr>`;
    }).join('');
  }
  function step2(){
    return `<div class="doclayout"><div class="docmain">
      <div class="panel">
        <div class="panel-h">${ic('box')}<h3>${esc(t('purchase.addItem'))}</h3>
          <button class="btn soft sm" id="wAddLow" style="margin-left:auto">${ic('plus')}<span>${esc(t('purchase.addLow'))}</span></button></div>
        <div class="panel-body">
          <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
            <div class="fld" style="flex:1;min-width:240px"><span>${esc(t('inv.col.item'))}</span>
              <select id="wPick">${DB.items.map(it=>`<option value="${it.sku}">${esc(it.sku)} · ${esc(it.name)} — ${money(it.cost)}/${esc(it.uom)}</option>`).join('')}</select></div>
            <div class="fld" style="width:104px"><span>${esc(t('inv.movements.quantity'))}</span><input type="number" id="wAddQty" min="1" value="1"></div>
            ${btn(t('purchase.addLine'),{icon:'plus',cls:'primary',attrs:'id="wAdd"'})}
          </div>
        </div>
      </div>
      <div class="panel">
        <div class="panel-h">${ic('receipt')}<h3>${esc(t('purchase.orderLines'))}</h3><span style="margin-left:auto;font-size:12px;color:var(--muted)" id="wLineCount">${esc(t('purchase.lineCount',{count:S.lines.length}))}</span></div>
        <table class="lines"><thead><tr><th class="lineno">#</th><th class="l">${esc(t('inv.col.item'))}</th><th>${esc(t('inv.movements.quantity'))}</th><th>${esc(t('inv.col.unitcost'))}</th><th>${esc(t('purchase.amount'))}</th><th></th></tr></thead>
          <tbody id="wLines">${lineRows()}</tbody></table>
      </div>
    </div>
    <aside class="summary"><div class="sumcard" id="wTotals">${totalsCard()}</div></aside></div>`;
  }
  function totalsCard(){
    const summary=totals();
    const rule=S.taxRule;
    const taxLabel=rule?`${t('purchase.tax')} (${Number(rule.rate)}% ${rule.regime}, ${rule.code})`:t('purchase.tax');
    return `<div class="sectitle" style="margin-top:0;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700;margin-bottom:6px">${esc(t('purchase.orderSummary'))}</div>
      <div class="sumrow"><span class="sk2">${esc(t('purchase.goodsSubtotal'))}</span><span class="sv tnum">${money(summary.sub)}</span></div>
      <div class="sumrow"><span class="sk2">${esc(taxLabel)}</span><span class="sv tnum">${money(summary.tax)}</span></div>
      <div class="sumrow total"><span class="sk2">${esc(t('purchase.orderTotal'))}</span><span class="sv tnum">${money(summary.total)}</span></div>
      ${rule?'':`<p role="status" class="muted">${esc(t('purchase.taxUnavailable'))}</p>`}`;
  }
  function addItem(sku,qty){
    const it=DB.items.find(x=>x.sku===sku); if(!it) return;
    const ex=S.lines.find(l=>l.sku===sku);
    if(ex){ ex.qty+=qty; } else S.lines.push({productId:it.id,sku:it.sku,name:it.name,uom:it.uom,qty,price:it.cost});
  }
  function wire2(){
    $('#wAdd').addEventListener('click',()=>{
      addItem($('#wPick').value, Math.max(1,+$('#wAddQty').value||1)); refreshLines();
    });
    $('#wAddLow').addEventListener('click',()=>{
      lowItems().forEach(it=>{ if(!S.lines.find(l=>l.sku===it.sku)) addItem(it.sku, suggestQty(it)); });
      refreshLines();
    });
    bindLineInputs();
  }
  function refreshLines(){
    $('#wLines').innerHTML=lineRows();
    $('#wLineCount').textContent=t('purchase.lineCount',{count:S.lines.length});
    $('#wTotals').innerHTML=totalsCard();
    bindLineInputs(); updateFooter();
  }
  function bindLineInputs(){
    $$('#wLines tr[data-i]').forEach(tr=>{
      const i=+tr.dataset.i, l=S.lines[i];
      const q=tr.querySelector('.wQty'), p=tr.querySelector('.wPrice');
      const upd=()=>{ l.qty=Math.max(1,+q.value||1); l.price=Math.max(0,+p.value||0);
        tr.querySelector('td.tnum b').textContent=money(l.qty*l.price); $('#wTotals').innerHTML=totalsCard(); };
      [q,p].forEach(el=>el.addEventListener('input',upd));
      tr.querySelector('.wDel').addEventListener('click',()=>{ S.lines.splice(i,1); refreshLines(); });
    });
  }

  /* ---------------- STEP 3 — review & confirm ---------------- */
  function step3(){
    const s=sup(), summary=totals();
    const warehouse=(DB.purchasingWarehouses||[]).find(row=>row.id===S.warehouseId);
    const rows=S.lines.map((l,i)=>`<tr><td class="lineno">${i+1}</td>
      <td class="l li-name"><b>${esc(l.name)}</b><small>${esc(l.sku)}</small></td>
      <td class="tnum">${num(l.qty)} ${esc(l.uom)}</td><td class="tnum">${money(l.price)}</td>
      <td class="tnum"><b>${money(l.qty*l.price)}</b></td></tr>`).join('');
    return `<div class="docmeta" style="margin-bottom:16px">
      <div class="dm"><small>${esc(t('purchase.supplier'))}</small><div class="partner">${profileAvatar({name:s.name,src:s.imageUrl||s.photoUrl||s.avatarUrl,cls:'pav',size:26})}<b>${esc(s.name)}</b></div></div>
        <div class="dm"><small>${esc(t('purchase.orderDate'))}</small><b>${esc(S.orderDate)}</b></div>
        <div class="dm"><small>${esc(t('common.currency'))}</small><b>${esc(DB.company.currency)}</b></div>
        <div class="dm"><small>${esc(t('common.warehouse'))}</small><b>${esc(warehouse?.name||'—')}</b></div>
        <div class="dm"><small>${esc(t('purchase.orderNumber'))}</small><b>${esc(poDocNo)}</b></div>
      </div>
      <div class="doclayout"><div class="docmain">
        <div class="panel"><div class="panel-h">${ic('receipt')}<h3>${esc(t('purchase.orderLines'))}</h3><span style="margin-left:auto;font-size:12px;color:var(--muted)">${esc(t('purchase.lineCount',{count:S.lines.length}))}</span></div>
          <table class="lines"><thead><tr><th class="lineno">#</th><th class="l">${esc(t('inv.col.item'))}</th><th>${esc(t('inv.movements.quantity'))}</th><th>${esc(t('inv.col.unitcost'))}</th><th>${esc(t('purchase.amount'))}</th></tr></thead><tbody>${rows}</tbody></table></div>
      </div>
      <aside class="summary">
        <div class="sumcard">${totalsCard()}</div>
        <div class="sumcard"><div class="sectitle" style="margin-top:0;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700;margin-bottom:10px">${esc(t('purchase.approvalRequired'))}</div>
          ${indicator({tone:'accent',icon:'flow',label:t('purchase.approvalRequired'),value:summary.total===null?'—':money0(summary.total),sub:t('purchase.approvalHint')})}
        </div>
      </aside></div>`;
  }

  /* ---------------- shell / render ---------------- */
  const steps=[[t('purchase.supplier'),'truck'],[t('purchase.orderLines'),'box'],[t('common.review'),'checkc']];
  function stepper(){ return wizardStepper(steps, S.step, S.reached); }
  function canAdvance(){ if(S.step===0) return Boolean(S.supplier&&S.orderDate); if(S.step===1) return S.lines.length>0; return true; }
  function footer(){
    const adv=canAdvance();
    const right=S.step<2
      ? btn(t('common.continue'),{icon:'arrowR',cls:'primary',sm:false,attrs:`id="wNext" ${adv?'':'disabled style="opacity:.5;pointer-events:none"'}`})
      : btn(t('purchase.create'),{icon:'check',cls:'primary',sm:false,attrs:`id="wCreate" ${S.taxRule?'':'disabled'}`});
    const left=S.step>0?btn(t('common.back'),{icon:'chevL',cls:'soft',attrs:'id="wBack"'}):btn(t('common.cancel'),{cls:'soft',attrs:'id="wCancel"'});
    return `      <span id="wSubmitStatus" role="status"></span><div class="grow"></div>${left}${right}`;
  }
  function body(){ return S.step===0?step1():S.step===1?step2():step3(); }

  function render(){
    root.innerHTML=`<div class="content full"><section class="master" data-workflow-controls data-screen-label="${esc(t('route.new-purchase-order'))}">
      <div class="docwrap"><div class="docpage">
        ${crumbs([DB.company.name,t('nav.purchasing'),t('po.title'),{cur:t('quickCreate.new')}])}
        ${typeof purNav==='function'?'<div style="padding:0 0 4px">'+purNav('purchase-orders')+'</div>':''}
        <div class="dochead">
          <div class="dh-row1">
            <div><h1 class="dt">${ic('cart')}${esc(t('route.new-purchase-order'))}</h1>
              <div style="color:var(--muted);font-size:13px;margin-top:4px">${esc(ts('Draft'))} · ${esc(DB.company.name)} · ${esc(DB.company.branch)}</div></div>
            <div class="dactions">${statusBadge('Draft')}</div>
          </div>
          ${stepper()}
        </div>
        <div id="wizBody">${body()}</div>
        <div style="height:8px"></div>
      </div></div>
      <div class="set-savebar" id="wizFoot">${footer()}</div>
    </section></div>`;
    wireShell();
    if(S.step===0)wire1(); else if(S.step===1)wire2();
  }
  function updateFooter(){ const f=$('#wizFoot'); if(f){ f.innerHTML=footer(); wireShell(); } }
  function wireShell(){
    $$('#viewRoot .step[data-step]').forEach(b=>b.addEventListener('click',()=>{ if(!S.submitting){S.step=+b.dataset.step; render();} }));
    const next=$('#wNext');
    next?.addEventListener('click',async()=>{
      if(!canAdvance())return;
      if(S.step===0){
        setActionBusy(next,true);
        const taxRule=await window.ErpSystemData.getPurchaseOrderTax(S.orderDate)
          .then(response=>response.data,()=>null);
        if(!next.isConnected)return;
        setActionBusy(next,false);
        S.taxRule=taxRule;
      }
      S.step++;
      S.reached=Math.max(S.reached,S.step);
      render();
    });
    const back=$('#wBack'); back&&back.addEventListener('click',()=>{ S.step--; render(); });
    const cancel=$('#wCancel'); cancel&&cancel.addEventListener('click',()=>S.requisitionId?navigate('purchase-request',{requisitionId:S.requisitionId}):navigate('purchase-orders'));
    const create=$('#wCreate'); create&&create.addEventListener('click',async()=>{
      if(S.submitting||!S.taxRule)return;
      const adapter=window.ErpSystemData;
      if(!adapter||typeof adapter.create!=='function'){ toast('ERP data adapter not loaded','warn'); return; }
      const s=sup();
      const status=root.querySelector('#wSubmitStatus');
      const label=create.querySelector('span');
      const body=root.querySelector('#wizBody');
      S.submitting=true;
      create.disabled=true;
      back.disabled=true;
      label.textContent=t('purchase.creating');
      status.textContent=t('purchase.submitting');
      body.setAttribute('aria-busy','true');
      try{
        const response=await adapter.create('purchasing/purchase-orders',{
          docNo:poDocNo,
          supplierId:s.id,
          warehouseId:S.warehouseId,
          orderDate:S.orderDate,
          currency:DB.company.currency,
          requisitionId:S.requisitionId,
          projectId:S.projectId,
          lines:S.lines.map(l=>({
            productId:l.productId,
            qty:l.qty,
            unitCost:l.price,
            taxCode:S.taxRule.code,
          })),
        });
        const res=response.data;
        if(create.isConnected)await navigate('purchase-orders');
        toast(t('purchase.submitted',{number:poDocNo,supplier:s.name,total:money(res.total)}),'ok');
      }catch(error){
        S.submitting=false;
        create.disabled=false;
        back.disabled=false;
        label.textContent=t('purchase.create');
        status.textContent='';
        body.removeAttribute('aria-busy');
        toast(error?.message||t('purchase.createFailed'),'danger');
      }
    });
  }
  render();
};
