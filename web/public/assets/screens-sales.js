/* ============================================================
   ARIA ERP — screens: Sales order-to-cash chain
   (Quotation → Delivery Order → Sales Invoice)
   ============================================================ */

function lineExt(l){ return l.qty*l.price*(1-(l.disc||0)/100); }
function salesTone(s){ return {Draft:'neutral',Sent:'info',Accepted:'accent',Converted:'accent','In transit':'info',Delivered:'ok',Posted:'teal','Partially Paid':'info',Paid:'ok',Overdue:'danger'}[s]||'neutral'; }
function docLineRows(lines,currency){
  const lineMoney=value=>currency?formatCurrency(value,currency):money(value);
  return lines.map((l,i)=>`<tr><td class="lineno">${i+1}</td>
    <td class="l li-name"><b>${esc(l.name)}</b><small>${esc(l.item)}</small></td>
    <td class="tnum">${num(l.qty)} ${esc(pass11Uom(l.uom))}</td>
    <td class="tnum">${lineMoney(l.price)}</td>
    <td class="tnum">${l.disc?`<span style="color:var(--warn)">${l.disc}%</span>`:'—'}</td>
    <td class="tnum"><b>${lineMoney(lineExt(l))}</b></td></tr>`).join('');
}
function docTotals(d){
  const sub=d.lines.reduce((s,l)=>s+lineExt(l),0);
  const discGiven=d.lines.reduce((s,l)=>s+l.qty*l.price*((l.disc||0)/100),0);
  const tax=sub*(d.taxRate||0), total=sub+(d.shipping||0)+tax;
  return {sub,discGiven,tax,total};
}

function bindSalesDocumentOutput(button, resource, id, title, download){
  button?.addEventListener('click',()=>salesDocumentOutput(button,resource,id,title,download));
}

async function salesDocumentOutput(button, resource, id, title, download){
    if(button.disabled) return;
    setActionBusy(button,true);
    try{
      const adapter=window.ErpSystemData;
      const companyName=DB.company.name;
      const {data:record}=await adapter.get(resource,id);
      const isQuote=resource==='sales/quotations';
      const [customer,{data:lines}]=await Promise.all([
        readVisibleSalesCustomer(record.customerId),
        isQuote?listAllPages('sales/quotation-lines',{quotationId:id}):listAllPages('sales/order-lines',{orderId:record.orderId??id}),
      ]);
      if(!button.isConnected)return;
      const quantity=new Intl.NumberFormat(document.documentElement.lang,{maximumFractionDigits:4});
      const amount=new Intl.NumberFormat(document.documentElement.lang,{
        style:'currency',currency:record.currency,currencyDisplay:'code',
      });
      const output={
        title:`${title} ${record.docNo}`,
        details:[companyName,customer?.name||`#${record.customerId}`,dateValue(record.invoiceDate||record.orderDate||record.quoteDate),
          ...(isQuote?[pass11Copy('revision')+' '+record.revision, dateValue(record.quoteDate)+' → '+dateValue(record.validUntil)]:[])],
        columns:[t('appr.col.item'),t('appr.col.qty'),t('appr.col.unitprice'),t('appr.col.amount')],
        rows:lines.sort((a,b)=>a.lineNo-b.lineNo).map(line=>[
          line.description,`${quantity.format(Number(line.qty))} ${pass11Uom(line.uom)}`,
          amount.format(Number(line.unitPrice)),amount.format(Number(line.netAmount)),
        ]),
        totals:[
          [t('doc.sub.afterdisc'),amount.format(Number(record.netAmount))],
          [t('purchase.tax'),amount.format(Number(record.taxAmount))],
          [t('col.total'),amount.format(Number(record.totalAmount))],
        ],
      };
      if(download) await downloadSalesDocument(output,record.docNo,button);
      else printSalesDocument(output);
    }catch{
      if(button.isConnected)toast(t('pnl.exportFailed'),'danger');
    }finally{
      setActionBusy(button,false);
    }
}

function printSalesDocument(output){
  const article=document.createElement('article');
  article.className='sales-print-document';
  article.innerHTML=`<h1>${esc(output.title)}</h1>
    ${output.details.map(detail=>`<div>${esc(detail)}</div>`).join('')}
    <table><thead><tr>${output.columns.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
    <tbody>${output.rows.map(row=>`<tr>${row.map(value=>`<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <dl>${output.totals.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  document.body.append(article);
  window.addEventListener('afterprint',()=>article.remove(),{once:true});
  window.print();
}

async function downloadSalesDocument(output,docNo,button){
  const bytes=await window.ErpReportRuntime.salesDocumentPdf(output);
  if(!button.isConnected)return;
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=`${docNo.replace(/[^a-z0-9._-]/gi,'_')}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/* ---------------- QUOTATION (document) ---------------- */
SCREENS['quotation'] = function(root){
  const d=DB.quote0188; const {sub,discGiven,tax,total}=docTotals(d);
  root.innerHTML=`<div class="content full"><section class="master"><div class="pagehead">${crumbs([DB.company.name,{label:'Sales',route:'sales-home'},{label:'Quotations',route:'quotations'},{cur:d.no}])}${typeof salesNav==='function'?salesNav('quotations'):''}</div><div class="docwrap"><div class="docpage" style="padding-top:4px">
    <div class="dochead">
      <div class="dh-row1">
        <div><h1 class="dt">${ic('receipt')}Quotation <span class="dnum">${esc(d.no)}</span></h1>
          <div style="color:var(--muted);font-size:13px;margin-top:4px">${esc(d.cust)} · owner ${esc(d.owner)} · valid until ${esc(d.valid)}</div></div>
        <div class="dactions">${cap(d.status,salesTone(d.status))}${btn('Download PDF',{icon:'filepdf',cls:'soft'})}${btn('Duplicate',{icon:'copy',cls:'soft'})}</div>
      </div>
      <div class="stepper">
        <div class="step done"><span class="sdot">${ic('check')}</span>Draft</div><span class="stepline done"></span>
        <div class="step done"><span class="sdot">${ic('check')}</span>Sent</div><span class="stepline done"></span>
        <div class="step done"><span class="sdot">${ic('check')}</span>Accepted</div><span class="stepline done"></span>
        <div class="step current"><span class="sdot">${ic('check')}</span>Converted</div>
      </div>
      <div class="docmeta">
        <div class="dm"><small>Customer</small><div class="partner">${profileAvatar({name:d.cust,cls:'pav',size:26})}<b>${esc(d.cust)}</b></div></div>
        <div class="dm"><small>Quote date</small><b>${esc(d.date)}</b></div>
        <div class="dm"><small>Valid until</small><b>${esc(d.valid)}</b></div>
        <div class="dm"><small>Terms</small><b>${esc(d.terms)} · ${esc(d.currency)}</b></div>
        <div class="dm"><small>Converted to</small><b>SO-26-0418</b></div>
      </div>
    </div>
    <div class="doclayout">
      <div class="docmain">
        <div class="panel">
          <div class="panel-h"><h3>Quoted items</h3><span style="margin-left:auto;font-size:12px;color:var(--muted)">${d.lines.length} lines</span></div>
          <table class="lines"><thead><tr><th class="lineno">#</th><th class="l">Item</th><th>Qty</th><th>Unit price</th><th>Disc</th><th>Amount</th></tr></thead><tbody>${docLineRows(d.lines)}</tbody></table>
        </div>
        <div class="panel"><div class="panel-h"><h3>Activity</h3></div><div class="panel-body">${auditTrail([
          {kind:'current',when:'Jun 3 · 09:40',what:'Accepted &amp; converted to <b>SO-26-0418</b>',who:'J. Okafor'},
          {kind:'sys',when:'Jun 1 · 14:10',what:'Customer requested 12% on pumps & cylinders',who:'E. Marsh',change:{field:'Line discount',old:'8%',new:'12%',reason:'Q3 volume commitment'}},
          {kind:'add',when:'May 28 · 10:05',what:'Quotation sent to customer',who:'J. Okafor'},
        ])}</div></div>
      </div>
      <aside class="summary">
        <div class="sumcard">
          <div class="sumrow"><span class="sk2">Subtotal</span><span class="sv tnum">${money(sub+discGiven)}</span></div>
          <div class="sumrow disc"><span class="sk2">Discount given</span><span class="sv tnum">−${money(discGiven)}</span></div>
          <div class="sumrow"><span class="sk2">Shipping</span><span class="sv tnum">${money(d.shipping)}</span></div>
          <div class="sumrow"><span class="sk2">Tax (${Math.round(d.taxRate*100)}% ${(DB.company&&DB.company.taxRegime)||'GST'})</span><span class="sv tnum">${money(tax)}</span></div>
          <div class="sumrow total"><span class="sk2">Quote total</span><span class="sv tnum">${money(total)}</span></div>
        </div>
        <div class="sumcard"><div class="sectitle" style="margin-top:0">Validity</div>
          ${indicator({tone:'accent',icon:'checkc',label:'Won & converted',value:'SO-26-0418',sub:'Accepted within validity window · Jun 3.'})}
        </div>
        <div class="sumcard"><div class="sectitle" style="margin-top:0">Primary contact</div>
          <div class="field"><span class="k">Name</span><span class="v">${esc(d.contact.name)}</span></div>
          <div class="field"><span class="k">Role</span><span class="v">${esc(d.contact.role)}</span></div>
          <div class="field"><span class="k">Email</span><span class="v">${esc(d.contact.email)}</span></div>
        </div>
        <div class="sumcard"><div class="sectitle" style="margin-top:0">Related</div>
          ${relatedDocs([
            {no:'SO-26-0418',label:'Sales order (from quote)',meta:'converted Jun 3',status:'Pending Approval'},
            {no:d.code,label:esc(d.cust),meta:'Customer 360',status:'Active'},
          ])}
        </div>
      </aside>
    </div>
    <div style="position:sticky;bottom:0;background:var(--surface);border-top:1px solid var(--hairline);padding:12px 24px;display:flex;gap:10px;align-items:center;flex:none">
      <div style="font-size:12.5px;color:var(--muted)" class="hideonsmall">This quote has been <b style="color:var(--fg)">converted</b> to sales order SO-26-0418.</div>
      <div class="grow"></div>
      ${btn('Edit quotation',{icon:'edit',cls:'soft',attrs:'onclick="navigate(\'new-quotation\',{edit:\'Q-26-0188\'})"'})}
      ${btn('Email to customer',{icon:'send',cls:'soft',attrs:'onclick="toast(\'Quotation emailed to '+d.contact.email+'\',\'ok\')"'})}
      ${btn('View sales order',{icon:'bag',cls:'primary',sm:false,attrs:'onclick="navigate(\'sales-order\')"'})}
    </div>
  </div></div></section></div>`;
};

/* ---------------- DELIVERY ORDER (document) ---------------- */
SCREENS['delivery-order'] = function(root){
  const d=DB.delivery0204;
  const back=d.lines.filter(l=>l.delivered<l.ordered);
  const fullyShipped=d.lines.length-back.length;
  const lineRows=d.lines.map((l,i)=>{
    const bo=l.ordered-l.delivered;
    return `<tr><td class="lineno">${i+1}</td>
      <td class="l li-name"><b>${esc(l.name)}</b><small>${esc(l.item)}</small></td>
      <td class="tnum">${num(l.ordered)} ${esc(l.uom)}</td>
      <td class="tnum"><b>${num(l.delivered)}</b></td>
      <td class="tnum" style="color:${bo?'var(--danger)':'var(--muted)'}">${bo?num(bo):'—'}</td>
      <td class="l">${bo?cap('Backorder','danger'):cap('Shipped','ok')}</td></tr>`;
  }).join('');
  root.innerHTML=`<div class="content full"><section class="master"><div class="docwrap"><div class="docpage">
    ${crumbs([DB.company.name,{label:'Sales',route:'sales-home'},{label:'Deliveries',route:'delivery-orders'},{cur:d.no}])}
    <div class="dochead">
      <div class="dh-row1">
        <div><h1 class="dt">${ic('truck')}Delivery Order <span class="dnum">${esc(d.no)}</span></h1>
          <div style="color:var(--muted);font-size:13px;margin-top:4px">${esc(d.cust)} · from ${esc(d.so)} · ${esc(d.carrier)}</div></div>
        <div class="dactions">${cap(d.status,salesTone(d.status))}${btn('Print packing list',{icon:'print',cls:'soft'})}</div>
      </div>
      <div class="stepper">
        <div class="step done"><span class="sdot">${ic('check')}</span>Picked</div><span class="stepline done"></span>
        <div class="step done"><span class="sdot">${ic('check')}</span>Packed</div><span class="stepline done"></span>
        <div class="step current"><span class="sdot">${ic('truck')}</span>Dispatched</div><span class="stepline"></span>
        <div class="step"><span class="sdot"></span>Delivered</div>
      </div>
      <div class="docmeta">
        <div class="dm"><small>Customer</small><div class="partner">${profileAvatar({name:d.cust,cls:'pav',size:26})}<b>${esc(d.cust)}</b></div></div>
        <div class="dm"><small>Ship date</small><b>${esc(d.date)}</b></div>
        <div class="dm"><small>Warehouse</small><b>${esc(d.warehouse)}</b></div>
        <div class="dm"><small>Carrier</small><b>${esc(d.carrier)}</b></div>
        <div class="dm"><small>ETA</small><b>${esc(d.eta)}</b></div>
      </div>
    </div>
    ${back.length?`<div class="alert warn" style="margin:0 0 14px"><svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3Z" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round"/><path d="M12 10v5M12 18h.01" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
      <span class="grow"><b>Partial shipment — ${back.length} line${back.length>1?'s':''} on backorder.</b> ${esc(back[0].name)} short ${num(back[0].ordered-back[0].delivered)} ea; a follow-on delivery is created on receipt of inbound PO-26-0291.</span>
      ${btn('Inbound PO',{icon:'flow',cls:'soft',attrs:'onclick="navigate(\'po-approval\')"'})}</div>`:''}
    <div class="doclayout">
      <div class="docmain">
        <div class="panel">
          <div class="panel-h"><h3>Shipment lines</h3><span style="margin-left:auto;font-size:12px;color:var(--muted)">${fullyShipped} of ${d.lines.length} complete</span></div>
          <table class="lines"><thead><tr><th class="lineno">#</th><th class="l">Item</th><th>Ordered</th><th>Delivered</th><th>Backorder</th><th class="l">Status</th></tr></thead><tbody>${lineRows}</tbody></table>
        </div>
        <div class="panel"><div class="panel-h"><h3>Carrier &amp; tracking</h3></div><div class="panel-body">
          <div class="fldrow c3">
            <div class="fld"><span>Carrier</span><input value="${esc(d.carrier)}" readonly></div>
            <div class="fld"><span>Tracking no.</span><input value="${esc(d.tracking)}" readonly></div>
            <div class="fld"><span>Picked & packed by</span><input value="${esc(d.picker)}" readonly></div>
          </div>
        </div></div>
      </div>
      <aside class="summary">
        <div class="sumcard"><div class="sectitle" style="margin-top:0">Shipment</div>
          <div class="sumrow"><span class="sk2">Packages</span><span class="sv tnum">${d.packages}</span></div>
          <div class="sumrow"><span class="sk2">Gross weight</span><span class="sv tnum">${esc(d.weight)}</span></div>
          <div class="sumrow"><span class="sk2">Tracking</span><span class="sv mono" style="font-size:12px">${esc(d.tracking)}</span></div>
        </div>
        <div class="sumcard"><div class="sectitle" style="margin-top:0">Fulfilment</div>
          ${indicator({tone:back.length?'warn':'ok',icon:'truck',label:`${fullyShipped}/${d.lines.length} lines shipped`,value:Math.round(fullyShipped/d.lines.length*100)+'%',sub:back.length?`${back.length} line${back.length>1?'s':''} on backorder — ${esc(back.map(l=>l.name).join(', '))}.`:'All lines shipped in full.',pct:Math.round(fullyShipped/d.lines.length*100)})}
        </div>
        <div class="sumcard"><div class="sectitle" style="margin-top:0">Related</div>
          ${relatedDocs([
            {no:d.so,label:'Sales order',meta:'Meridian Robotics',status:'Pending Approval'},
            {no:'INV-26-0331',label:'Sales invoice (from delivery)',meta:'partially paid',status:'Partially Paid'},
          ])}
        </div>
      </aside>
    </div>
    <div style="position:sticky;bottom:0;background:var(--surface);border-top:1px solid var(--hairline);padding:12px 24px;display:flex;gap:10px;align-items:center;flex:none">
      <div style="font-size:12.5px;color:var(--muted)" class="hideonsmall">${esc(d.status)} · ETA ${esc(d.eta)} via ${esc(d.carrier)}.</div>
      <div class="grow"></div>
      ${btn('Track shipment',{icon:'location',cls:'soft',attrs:'onclick="toast(\'Tracking '+d.tracking+' — out for delivery\',\'info\')"'})}
      ${btn('Mark delivered',{icon:'check',cls:'soft',attrs:'onclick="toast(\'Delivery confirmed — POD captured\',\'ok\')"'})}
      ${btn('Create invoice',{icon:'receipt',cls:'primary',sm:false,attrs:'onclick="navigate(\'sales-invoice\')"'})}
    </div>
  </div></div></section></div>`;
};

/* ---------------- SALES INVOICE (document) ---------------- */
SCREENS['sales-invoice'] = async function(root, params){
  await prepareCanonicalSalesData({invoiceNo:params?.no});
  const record=params?.no?DB.salesInvoiceDocs?.[params.no]:DB.invoice0331;
  if(!record){
    root.innerHTML=modulePage({module:'sales',route:'sales-invoice',title:t('route.sales-invoice'),
      body:statePanel({icon:'receipt',title:t('sales.invoice.empty'),action:btn(t('route.sales-invoices'),{
        icon:'chevL',cls:'soft',attrs:'onclick="navigate(\'sales-invoices\')"',
      })})});
    return;
  }
  const adapter=window.ErpSystemData;
  const [customer,delivery,credits,settlements]=await Promise.all([
    record.customerId&&record.code==='—'&&adapter.mode!=='fallback'
      ?readVisibleSalesCustomer(record.customerId):null,
    record.orderId&&adapter.mode!=='fallback'
      ?listPage('sales/deliveries',{orderId:record.orderId,status:'delivered',limit:1})
        .then(result=>result.data.find(row=>Number(row.invoiceId)===Number(record.id)))
      :null,
    adapter.mode!=='fallback'?listAllPages('sales/credit-notes',{invoiceId:record.id}).then(result=>result.data):[],
    adapter.mode!=='fallback'&&pass11CanRead()
      ?listAllPages('finance/receivable-settlements',{invoiceId:record.id}).then(result=>result.data):[],
  ]);
  const d={...record,cust:customer?.name||record.cust};
  const p=pass11Copy;
  const receipts=new Map();
  await Promise.all([...new Set(settlements.map(row=>row.receiptId).filter(Boolean))].map(async id=>{
    receipts.set(id,(await adapter.get('finance/customer-receipts',id)).data);
  }));
  const creditById=new Map(credits.map(note=>[note.id,note]));
  await Promise.all([...new Set(settlements.map(row=>row.creditNoteId).filter(id=>id&&!creditById.has(id)))].map(async id=>{
    creditById.set(id,(await adapter.get('sales/credit-notes',id)).data);
  }));
  const reload=()=>navigate('sales-invoice',{no:d.no});
  const {sub,discGiven,tax,total}=docTotals(d);
  const balance=d.balance??Math.max(0,total-d.paid), paidPct=total?Math.round(d.paid/total*100):0;
  const hasPayment=d.paid>0;
  root.innerHTML=`<div class="content full"><section class="master" data-sales-invoice><div class="docwrap"><div class="docpage">
    ${crumbs([DB.company.name,{label:t('nav.sales'),route:'sales-home'},{label:t('route.sales-invoices'),route:'sales-invoices'},{cur:d.no}])}
    <div class="dochead">
      <div class="dh-row1">
        <div><h1 class="dt">${ic('receipt')}${esc(t('route.sales-invoice'))} <span class="dnum">${esc(d.no)}</span></h1>
          <div style="color:var(--muted);font-size:13px;margin-top:4px"><span data-business-text>${esc(d.cust)}</span> · ${esc(t('common.dueDate'))} ${esc(formatDate(d.due))}</div></div>
        <div class="dactions">${statusBadge(d.status)}${window.ErpSystemData.mode==='fallback'?'':btn(t('pnl.exportPdf'),{icon:'filepdf',cls:'soft',attrs:'data-invoice-pdf'})}</div>
      </div>
      <div class="stepper">
        <div class="step done"><span class="sdot">${ic('check')}</span>${esc(ts('Draft'))}</div><span class="stepline done"></span>
        <div class="step done"><span class="sdot">${ic('check')}</span>${esc(ts('Posted'))}</div><span class="stepline ${hasPayment?'done':''}"></span>
        <div class="step ${hasPayment?(balance>0?'current':'done'):''}"><span class="sdot">${hasPayment?(balance>0?ic('clock'):ic('check')):''}</span>${esc(ts('Partially Paid'))}</div><span class="stepline ${balance<=0?'done':''}"></span>
        <div class="step ${balance<=0?'done':''}"><span class="sdot">${balance<=0?ic('check'):''}</span>${esc(ts('Paid'))}</div>
      </div>
      <div class="docmeta">
        <div class="dm"><small>${esc(t('so.col.customer'))}</small><div class="partner">${profileAvatar({name:d.cust,cls:'pav',size:26})}<b data-business-text>${esc(d.cust)}</b></div></div>
        <div class="dm"><small>${esc(t('sales.invoice.date'))}</small><b>${esc(formatDate(d.date))}</b></div>
        <div class="dm"><small>${esc(t('common.dueDate'))}</small><b>${esc(formatDate(d.due))}</b></div>
        <div class="dm"><small>${esc(t('doc.terms'))}</small><b>${esc(d.terms)} · ${esc(d.currency)}</b></div>
        <div class="dm"><small>${esc(t('sales.invoice.delivery'))}</small><b>${delivery
          ?(routeAllowed('delivery-order')
            ?`<a href="#delivery-order" data-invoice-delivery>${esc(delivery.docNo)}</a>`
            :esc(delivery.docNo))
          :`<span data-invoice-no-delivery>${esc(t('sales.invoice.noDelivery'))}</span>`}</b></div>
      </div>
    </div>
    <div class="doclayout">
      <div class="docmain">
        <div class="panel">
          <div class="panel-h"><h3>${esc(t('sales.invoice.lines'))}</h3><span class="tnum">${num(d.lines.length)}</span></div>
          ${d.lines.length?`<div class="tablewrap"><table class="lines"><thead><tr><th class="lineno">#</th><th class="l">${esc(t('appr.col.item'))}</th><th>${esc(t('appr.col.qty'))}</th><th>${esc(t('appr.col.unitprice'))}</th><th>${esc(t('doc.discgiven'))}</th><th>${esc(t('appr.col.amount'))}</th></tr></thead><tbody>${docLineRows(d.lines,d.currency)}</tbody></table></div>`:
            statePanel({icon:'receipt',title:t('common.noRecords')})}
        </div>
        <div class="panel"><div class="panel-h"><h3>${esc(t('col.payment'))}</h3></div>
          <div class="panel-body">${settlements.length?settlements.map(row=>{
            const source=row.receiptId?receipts.get(row.receiptId):creditById.get(row.creditNoteId);
            const label=row.receiptId?p('receipt'):p('credit');
            return `<div class="sales-settlement-entry"><div><button class="btn soft"
              ${row.receiptId?'data-invoice-receipt':'data-invoice-credit'}="${source.id}">${esc(source.docNo)}</button>
              <small>${esc(label)} · ${esc(dateValue(row.settlementDate))}${source.status==='reversed'?' · '+esc(p('reversed')):''}</small></div>
              <b>${esc(pass11Money(row.amount,d.currency))}</b></div>`;
          }).join(''):`<span class="muted">${esc(hasPayment?t('sales.invoice.recordedPayment'):t('sales.invoice.noPayment'))}</span>`}</div>
        </div>
        <div class="panel"><div class="panel-h"><h3>${esc(t('doc.tab.audit'))}</h3></div><div class="panel-body">${auditTrail([
          {kind:'current',when:formatDate(d.date),what:`<span>${esc(t('col.status'))}</span> · <b>${esc(ts(d.status))}</b>`,who:salesOrderDetailCopy().system},
          {kind:'add',when:formatDate(d.date),what:esc(tf('sales.invoice.created','Created from sales order {order}',{order:d.so})),who:salesOrderDetailCopy().system},
        ])}</div></div>
      </div>
      <aside class="summary">
        <div class="sumcard">
          <div class="sumrow"><span class="sk2">${esc(t('doc.sub.afterdisc'))}</span><span class="sv tnum">${formatCurrency(sub+discGiven,d.currency)}</span></div>
          <div class="sumrow disc"><span class="sk2">${esc(t('doc.discgiven'))}</span><span class="sv tnum">${formatCurrency(discGiven?-discGiven:0,d.currency)}</span></div>
          <div class="sumrow"><span class="sk2">${esc(t('doc.shipping'))}</span><span class="sv tnum">${formatCurrency(d.shipping,d.currency)}</span></div>
          <div class="sumrow"><span class="sk2">${esc(t('purchase.tax'))} (${Math.round(d.taxRate*100)}% ${(DB.company&&DB.company.taxRegime)||'GST'})</span><span class="sv tnum">${formatCurrency(tax,d.currency)}</span></div>
          <div class="sumrow total"><span class="sk2">${esc(t('sales.invoice.total'))}</span><span class="sv tnum">${formatCurrency(total,d.currency)}</span></div>
        </div>
        <div class="sumcard"><div class="sectitle" style="margin-top:0">${esc(t('col.payment'))}</div>
          <div class="sumrow"><span class="sk2">${esc(ts('Paid'))}</span><span class="sv tnum" style="color:var(--ok)">${formatCurrency(d.paid,d.currency)}</span></div>
          <div class="sumrow total"><span class="sk2">${esc(t('sales.invoice.balance'))}</span><span class="sv tnum">${formatCurrency(balance,d.currency)}</span></div>
          ${indicator({tone:balance>0?'warn':'ok',icon:'receipt',label:t('col.payment'),value:esc(`${paidPct}%`),pct:paidPct})}
        </div>
        <div class="sumcard"><div class="sectitle" style="margin-top:0">${esc(t('doc.tab.related'))}</div>
          <div class="sales-linked-documents">
            ${btn(t('doc.so')+' · '+d.so,{icon:'bag',attrs:'data-invoice-order'})}
            ${credits.map(note=>btn(p('credit')+' · '+note.docNo,{icon:'coins',attrs:`data-invoice-credit="${note.id}"`})).join('')}
          </div>
        </div>
      </aside>
    </div>
    <div class="responsive-actionbar" style="position:sticky;bottom:0;background:var(--surface);border-top:1px solid var(--hairline);padding:12px 24px;display:flex;gap:10px;align-items:center;flex:none">
      <div style="font-size:12.5px;color:var(--muted)" class="hideonsmall">${esc(t('sales.invoice.balance'))} <b class="tnum" style="color:var(--fg)">${formatCurrency(balance,d.currency)}</b></div>
      <div class="grow"></div>
      ${pass11CanRead()?btn(p('statement'),{icon:'receipt',cls:'soft',attrs:'data-invoice-statement'}):''}
      ${d.rawStatus!=='cancelled'&&adapter.mode!=='fallback'&&userHasAnyPermission(['sales.write'])
        ?btn(p('newCredit'),{icon:'coins',cls:'soft',attrs:'data-new-invoice-credit'}):''}
      ${balance>0&&d.rawStatus!=='cancelled'&&adapter.mode!=='fallback'&&pass11CanPost()
        ?btn(p('record'),{icon:'receipt',cls:'primary',attrs:'data-record-receipt'}):''}
    </div>
  </div></div></section></div>`;
  root.querySelector('[data-invoice-delivery]')?.addEventListener('click',event=>{
    event.preventDefault();
    navigate('delivery-order',{id:delivery.id});
  });
  root.querySelector('[data-invoice-order]')?.addEventListener('click',()=>navigate('sales-order',{no:d.so}));
  root.querySelectorAll('[data-invoice-receipt]').forEach(button=>button.addEventListener('click',()=>{
    pass11Run(button,()=>pass11ViewReceipt(Number(button.dataset.invoiceReceipt),reload));
  }));
  root.querySelectorAll('[data-invoice-credit]').forEach(button=>button.addEventListener('click',()=>{
    navigate('credit-note',{id:Number(button.dataset.invoiceCredit)});
  }));
  root.querySelector('[data-invoice-statement]')?.addEventListener('click',event=>{
    const button=event.currentTarget;pass11Run(button,()=>pass11Statement(d.customerId,button));
  });
  const invoiceRecord={docNo:d.no,id:d.id,orderId:d.orderId,currency:d.currency,status:d.rawStatus,totalAmount:total,appliedAmount:d.paid};
  root.querySelector('[data-record-receipt]')?.addEventListener('click',event=>{
    pass11Run(event.currentTarget,()=>pass11Allocation({buyer:{id:d.customerId,name:d.cust},invoiceRecord,onDone:reload}));
  });
  root.querySelector('[data-new-invoice-credit]')?.addEventListener('click',event=>{
    pass11Run(event.currentTarget,()=>pass11NewCredit(invoiceRecord));
  });
  bindSalesDocumentOutput(root.querySelector('[data-invoice-pdf]'),'sales/invoices',d.id,t('route.sales-invoice'),true);
};
