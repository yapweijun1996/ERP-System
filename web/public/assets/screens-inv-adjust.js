/* ============================================================
   ARIA ERP — New Stock Adjustment composer (create flow)
   Single-screen cycle-count / adjustment editor: header +
   item lines comparing system qty to counted qty, with live
   variance and inventory value impact. Posts to the stock
   ledger. Reached from Quick create, the command palette and
   the Stock Movement / Stock on Hand screens.
   ============================================================ */
SCREENS['new-stock-adjustment'] = async function(root){
  const TODAY=typeof workingPeriodEndDate==='function'?workingPeriodEndDate():new Date().toISOString().slice(0,10);
  const adapter=window.ErpSystemData;
  if(!adapter) throw new Error('ERP data adapter is unavailable.');
  const [warehousePage,productPage,stockPage]=await Promise.all([
    adapter.list('inventory/warehouses',{limit:100}),
    adapter.list('inventory/products',{limit:100}),
    adapter.list('inventory/stock-levels',{limit:100}),
  ]);
  const WH=warehousePage.data||[];
  const ITEMS=(productPage.data||[]).map(item=>({
    id:Number(item.id),sku:item.sku,name:item.name,uom:item.uom,
    cost:Number(item.standardCost||0),
  }));
  const STOCK=stockPage.data||[];
  if(!WH.length) throw new Error('No warehouse is configured for the active company.');
  const REASONS=[
    ['Cycle count','inv.cyclecount'],['Physical count','inv.adjustment.reason.physical'],
    ['Damage / breakage','inv.adjustment.reason.damage'],['Write-off','inv.adjustment.reason.writeOff'],
    ['Found stock','inv.adjustment.reason.found'],['Revaluation','inv.adjustment.reason.revaluation'],
  ];

  const S={ date:TODAY, warehouseId:WH[0]&&WH[0].id, reason:'Cycle count', reference:'',
    lines:[] /* {sku,name,uom,sys,counted,cost} */ };
  const warehouseName=()=>{ const w=WH.find(x=>x.id===Number(S.warehouseId)); return w?`${w.code} · ${w.name}`:'—'; };
  const systemQty=(productId,warehouseId)=>{
    const row=STOCK.find(x=>
      Number(x.productId)===Number(productId)&&Number(x.warehouseId)===Number(warehouseId));
    return row?Number(row.qty):0;
  };

  // signed currency — money()/money0() strip the sign via Math.abs
  const sd=n=>(n<0?'−':n>0?'+':'')+money(Math.abs(n));

  function totals(){
    let upQty=0,downQty=0,value=0,lines=0;
    S.lines.forEach(l=>{ const v=l.counted-l.sys; if(v>0)upQty+=v; else downQty+=-v; value+=v*l.cost; if(v!==0)lines++; });
    return {upQty,downQty,value,lines,net:upQty-downQty,valid:S.lines.every(l=>!l.invalid)};
  }

  /* ---------------- lines ---------------- */
  function lineRows(){
    if(!S.lines.length) return `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:26px">${esc(t('inv.adjustment.empty'))}</td></tr>`;
    return S.lines.map((l,i)=>{
      const v=l.counted-l.sys, val=v*l.cost;
      const vcol=v>0?'var(--ok)':v<0?'var(--danger)':'var(--muted)';
      return `<tr data-i="${i}">
        <td class="lineno">${i+1}</td>
        <td class="l li-name"><b>${esc(l.name)}</b><small>${esc(l.sku)} · ${esc(l.uom)} @ ${money(l.cost)}</small></td>
        <td class="tnum">${num(l.sys)}</td>
        <td><input class="lineinput wCount" type="number" min="0" value="${l.counted}" style="width:88px;text-align:right"></td>
        <td class="tnum" style="color:${vcol};font-weight:600">${v>0?'+':''}${num(v)}</td>
        <td class="tnum" style="color:${vcol}">${v===0?money(0):sd(val)}</td>
        <td style="text-align:center"><button class="iconbtn wDel" aria-label="${esc(t('purchase.removeLine'))}" style="width:28px;height:28px">${ic('trash')}</button></td></tr>`;
    }).join('');
  }
  function totalsCard(){
    const total=totals();
    if(!total.valid) return statePanel({icon:'warn',title:t('inv.adjustment.countInvalid')});
    return `<div class="sumrow"><span class="sk2">${esc(t('inv.adjustment.lines'))}</span><span class="sv tnum">${total.lines}</span></div>
      <div class="sumrow"><span class="sk2">${esc(t('inv.adjustment.up'))}</span><span class="sv tnum">+${num(total.upQty)}</span></div>
      <div class="sumrow"><span class="sk2">${esc(t('inv.adjustment.down'))}</span><span class="sv tnum">−${num(total.downQty)}</span></div>
      <div class="sumrow total"><span class="sk2">${esc(t('inv.adjustment.estimated'))}</span><span class="sv tnum">${sd(total.value)}</span></div>`;
  }
  function refreshLines(){ $('#wLines').innerHTML=lineRows(); $('#wImpact').innerHTML=totalsCard(); bindLines(); updateBar(); }
  function bindLines(){
    $$('#wLines tr[data-i]').forEach(tr=>{
      const i=+tr.dataset.i, l=S.lines[i];
      const c=tr.querySelector('.wCount');
      c.addEventListener('input',()=>{ const parsed=Number(c.value); l.invalid=!Number.isFinite(parsed)||parsed<0; l.counted=Number.isFinite(parsed)?parsed:0;
        c.setCustomValidity(l.invalid?t('inv.adjustment.countInvalid'):''); c.setAttribute('aria-invalid',l.invalid?'true':'false');
        const v=l.counted-l.sys, val=v*l.cost, vcol=v>0?'var(--ok)':v<0?'var(--danger)':'var(--muted)';
        const cells=tr.querySelectorAll('td');
        cells[4].style.color=vcol; cells[4].textContent=(v>0?'+':'')+num(v);
        cells[5].style.color=vcol; cells[5].textContent=(v===0?money(0):sd(val));
        $('#wImpact').innerHTML=totalsCard(); updateBar(); });
      tr.querySelector('.wDel').addEventListener('click',()=>{ S.lines.splice(i,1); refreshLines(); });
    });
  }

  /* ---------------- bar ---------------- */
  function bar(){
    const total=totals();
    const ok=total.valid&&total.lines>0;
    return `<div class="grow"></div>
      ${btn(t('common.cancel'),{cls:'soft',attrs:'id="wCancel"'})}
      ${btn(t('quickCreate.postAdjustment'),{icon:'check',cls:'primary',sm:false,attrs:`id="wPost" ${ok?'':'disabled style="opacity:.5;pointer-events:none"'}`})}`;
  }
  function updateBar(){ const b=$('#wBar'); if(b){ b.innerHTML=bar(); wireBar(); } }

  /* ---------------- render ---------------- */
  function render(){
    root.innerHTML=`<div class="content full"><section class="master" data-workflow-controls data-screen-label="${esc(t('route.new-stock-adjustment'))}">
      <div class="docwrap"><div class="docpage">
        ${crumbs([DB.company.name,t('nav.inventory'),{label:t('inv.nav.movements'),route:'stock-movement'},{cur:t('quickCreate.new')}])}
        <div class="dochead">
          <div class="dh-row1">
            <div><h1 class="dt">${ic('adjust')}${esc(t('route.new-stock-adjustment'))}</h1>
              <div style="color:var(--muted);font-size:13px;margin-top:4px">${esc(DB.company.name)}</div></div>
            <div class="dactions">${statusBadge('Draft')}</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-h">${ic('receipt')}<h3>${esc(t('inv.adjustment.details'))}</h3></div>
          <div class="panel-body">
            <div class="fldrow c3">
              <div class="fld"><span>${esc(t('quickCreate.warehouse'))}</span><select id="wWh">${WH.map(w=>`<option value="${w.id}" ${w.id===S.warehouseId?'selected':''}>${esc(w.code)} · ${esc(w.name)}</option>`).join('')}</select></div>
              <div class="fld"><span>${esc(t('inv.adjustment.date'))}</span><input type="date" id="wDate" value="${S.date}"></div>
              <div class="fld"><span>${esc(t('quickCreate.reason'))}</span><select id="wReason">${REASONS.map(([reason,key])=>`<option value="${esc(reason)}" ${reason===S.reason?'selected':''}>${esc(t(key))}</option>`).join('')}</select></div>
            </div>
            <div class="fld" style="margin-top:12px"><span>${esc(t('inv.count.note'))}</span><input id="wRef" value="${esc(S.reference)}"></div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-h">${ic('box')}<h3>${esc(t('purchase.addItem'))}</h3></div>
          <div class="panel-body">
            <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
              <div class="fld" style="flex:1;min-width:260px"><span>${esc(t('inv.col.item'))}</span>
                <input type="search" id="wPickSearch" class="select-filter" autocomplete="off" placeholder="${esc(t('quickCreate.searchItems'))}" aria-label="${esc(t('quickCreate.searchItems'))}">
                <select id="wPick">${ITEMS.map(it=>`<option value="${it.sku}">${esc(it.sku)} · ${esc(it.name)} — ${esc(t('inv.count.system'))} ${num(systemQty(it.id,S.warehouseId))} ${esc(it.uom)}</option>`).join('')}</select></div>
              ${btn(t('purchase.addLine'),{icon:'plus',cls:'primary',attrs:'id="wAdd"'})}
            </div>
          </div>
        </div>

        <div class="doclayout"><div class="docmain">
          <div class="panel">
            <div class="panel-h">${ic('list')}<h3>${esc(t('inv.count.quantities'))}</h3><span style="margin-left:auto;font-size:12px;color:var(--muted)" id="wCount2">${S.lines.length}</span></div>
            <table class="lines"><thead><tr><th class="lineno">#</th><th class="l">${esc(t('inv.col.item'))}</th><th>${esc(t('inv.count.system'))}</th><th>${esc(t('inv.count.counted'))}</th><th>${esc(t('inv.count.difference'))}</th><th>${esc(t('inv.col.value'))}</th><th></th></tr></thead>
              <tbody id="wLines">${lineRows()}</tbody></table>
          </div>
        </div>
        <aside class="summary" id="wImpact">${totalsCard()}</aside></div>
        <div style="height:8px"></div>
      </div></div>
      <div class="set-savebar" id="wBar">${bar()}</div>
    </section></div>`;
    bindHeader(); bindLines(); wireBar();
  }
  function bindHeader(){
    const b=(id,key,ev='change')=>{ const el=$('#'+id); el&&el.addEventListener(ev,()=>S[key]=el.value); };
    const wh=$('#wWh'); wh&&wh.addEventListener('change',()=>{
      S.warehouseId=Number(wh.value);
      S.lines.forEach(line=>{
        line.sys=systemQty(line.productId,S.warehouseId);
        line.counted=line.sys;
      });
      refreshLines();
    });
    b('wDate','date'); b('wReason','reason'); b('wRef','reference','input');
    bindSelectFilter($('#wPickSearch'),$('#wPick'),t('quickCreate.noMatches'));
    $('#wAdd').addEventListener('click',()=>{
      const sku=$('#wPick').value, it=ITEMS.find(x=>x.sku===sku); if(!it) return;
      if(S.lines.find(l=>l.sku===sku)){ toast(t('inv.adjustment.duplicate'),'info'); return; }
      const here=systemQty(it.id,S.warehouseId);
      S.lines.push({productId:it.id,sku:it.sku,name:it.name,uom:it.uom,sys:here,counted:here,cost:it.cost,invalid:false});
      $('#wCount2').textContent=`${S.lines.length}`;
      refreshLines();
    });
  }
  function wireBar(){
    const cancel=$('#wCancel'); cancel&&cancel.addEventListener('click',()=>navigate('stock-movement'));
    const post=$('#wPost'); post&&post.addEventListener('click',()=>{
      const total=totals();
      if(!total.valid){ toast(t('inv.adjustment.countInvalid'),'danger'); return; }
      const periodStart=typeof workingPeriodStartDate==='function'?workingPeriodStartDate():S.date;
      const periodEnd=typeof workingPeriodEndDate==='function'?workingPeriodEndDate():S.date;
      if(S.date<periodStart||S.date>periodEnd){
        toast(t('inv.adjustment.period',{start:periodStart,end:periodEnd}),'danger');
        return;
      }
      appModal({
        icon: 'adjust',
        title:t('inv.adjustment.confirm'),
        body:`<p>${esc(t('inv.adjustment.confirmHint',{count:total.lines,warehouse:warehouseName()}))}</p>${totalsCard()}`,
        actions: `${btn(t('common.cancel'),{cls:'soft',attrs:'onclick="closeModal()"'})}${btn(t('inv.count.apply'),{icon:'check',cls:'primary',attrs:'data-post-adjustment'})}`,
      });
      document.querySelector('[data-post-adjustment]').addEventListener('click',async event=>{
        const button=event.currentTarget;
        setActionBusy(button,true);
        const docNo='SA-'+Date.now().toString(36).toUpperCase();
        try{
          const created=await window.ErpSystemData.create('inventory/adjustments',{
            docNo,
            warehouseId:Number(S.warehouseId),
            adjustmentDate:S.date,
            reason:S.reason,
            reference:S.reference||null,
            lines:S.lines.filter(line=>line.counted!==line.sys)
              .map(line=>({productId:line.productId,countedQty:String(line.counted)})),
          });
          await window.ErpSystemData.action(
            'inventory/adjustments',
            created.data.id,
            'post',
            {},
            'stock-adjustment-'+created.data.id,
          );
          closeModal();
          await navigate('stock-movement');
          toast(t('inv.adjustment.posted',{number:docNo}),'ok');
        }catch(error){
          toast(getLang()==='en'&&error?.message||t('common.operationFailed'),'danger');
        }finally{setActionBusy(button,false);}
      });
    });
  }
  render();
};
