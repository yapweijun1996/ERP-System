/* ============================================================
   ARIA ERP — canonical RMA / customer credit chain
   ============================================================ */
(function canonicalSalesReturnScreens(){
  function copy(){

    const packs={
      en:{returns:'Sales returns / RMA',returnDoc:'Sales return',creditNotes:'Credit notes',creditNote:'Credit note',
        newReturn:'New return',customer:'Customer',against:'Against invoice',delivery:'Delivery',
        reason:'Reason',date:'Date',status:'Status',items:'Returned items',product:'Product',warehouse:'Warehouse',
        qty:'Quantity',unitPrice:'Unit price',net:'Net',tax:'Tax',total:'Total',requested:'Requested',
        credited:'Credited',rejected:'Rejected',posted:'Posted',cancelled:'Cancelled',all:'All',
        receiveCredit:'Receive & issue credit',reject:'Reject return',created:'Return requested',
        creditedDone:'Return received and credited',rejectedDone:'Return rejected',create:'Create',cancel:'Cancel',
        empty:'No canonical returns yet.',emptyCredit:'No canonical credit notes yet.',
        help:'Returns are quantity-checked against delivered lines before inventory and AR are reversed.',
        creditHelp:'Posted customer credits generated from accepted returns.',creditNo:'Credit note number',
        returnNo:'Return number',movement:'Inventory restored',gl:'AR / revenue / tax reversed',
        limit:'Showing the first 100 canonical records.'},
      ms:{
  "returns": "Pulangan jualan / RMA",
  "returnDoc": "Pulangan jualan",
  "creditNotes": "Nota kredit",
  "creditNote": "Nota kredit",
  "newReturn": "Pulangan baharu",
  "customer": "Pelanggan",
  "against": "Terhadap invois",
  "delivery": "Penghantaran",
  "reason": "Sebab",
  "date": "Tarikh",
  "status": "Status",
  "items": "Item dipulangkan",
  "product": "Produk",
  "warehouse": "Gudang",
  "qty": "Kuantiti",
  "unitPrice": "Harga unit",
  "net": "Bersih",
  "tax": "Cukai",
  "total": "Jumlah",
  "requested": "Diminta",
  "credited": "Dikreditkan",
  "rejected": "Ditolak",
  "posted": "Diposting",
  "cancelled": "Dibatalkan",
  "all": "Semua",
  "receiveCredit": "Terima & keluarkan kredit",
  "reject": "Tolak pulangan",
  "created": "Pulangan diminta",
  "creditedDone": "Pulangan diterima dan dikreditkan",
  "rejectedDone": "Pulangan ditolak",
  "create": "Cipta",
  "cancel": "Batal",
  "empty": "Belum ada pulangan kanonik.",
  "emptyCredit": "Belum ada nota kredit kanonik.",
  "help": "Kuantiti pulangan disemak terhadap baris penghantaran sebelum stok dan AR diterbalikkan.",
  "creditHelp": "Kredit pelanggan diposting daripada pulangan yang diterima.",
  "creditNo": "Nombor nota kredit",
  "returnNo": "Nombor pulangan",
  "movement": "Stok dipulihkan",
  "gl": "AR / hasil / cukai diterbalikkan",
  "limit": "Memaparkan 100 rekod kanonik pertama."
},
      zh:{returns:'销售退货 / RMA',returnDoc:'销售退货',creditNotes:'贷项通知单',creditNote:'贷项通知单',
        newReturn:'新建退货',customer:'客户',against:'原销售发票',delivery:'原交货单',
        reason:'退货原因',date:'日期',status:'状态',items:'退货项目',product:'产品',warehouse:'退货仓库',
        qty:'数量',unitPrice:'单价',net:'未税金额',tax:'税额',total:'总额',requested:'已申请',
        credited:'已贷记',rejected:'已拒绝',posted:'已过账',cancelled:'已取消',all:'全部',
        receiveCredit:'接收入库并开立贷项',reject:'拒绝退货',created:'退货申请已创建',
        creditedDone:'退货已入库并贷记',rejectedDone:'退货已拒绝',create:'创建',cancel:'取消',
        empty:'目前没有标准退货。',emptyCredit:'目前没有标准贷项通知单。',
        help:'系统先按原交货行核对累计退货数量，再回补库存并冲销应收。',
        creditHelp:'由已接受退货生成并过账的客户贷项。',creditNo:'贷项通知单编号',
        returnNo:'退货编号',movement:'库存已回补',gl:'应收 / 收入 / 税额已冲销',
        limit:'显示前 100 条标准记录。'},
      ja:{returns:'返品 / RMA',returnDoc:'売上返品',creditNotes:'クレジットノート',creditNote:'クレジットノート',
        newReturn:'返品を作成',customer:'顧客',against:'対象請求書',delivery:'出荷',
        reason:'理由',date:'日付',status:'ステータス',items:'返品明細',product:'製品',warehouse:'倉庫',
        qty:'数量',unitPrice:'単価',net:'税抜',tax:'税額',total:'合計',requested:'申請済',
        credited:'クレジット済',rejected:'却下',posted:'転記済',cancelled:'キャンセル',all:'すべて',
        receiveCredit:'受入・クレジット発行',reject:'返品を却下',created:'返品を申請しました',
        creditedDone:'返品受入とクレジットを完了しました',rejectedDone:'返品を却下しました',create:'作成',cancel:'キャンセル',
        empty:'標準返品はありません。',emptyCredit:'標準クレジットノートはありません。',
        help:'出荷数量を超えないことを確認してから在庫と売掛金を戻します。',
        creditHelp:'承認済返品から転記された顧客クレジットです。',creditNo:'クレジット番号',
        returnNo:'返品番号',movement:'在庫を戻しました',gl:'売掛金・売上・税を取り消しました',
        limit:'最初の100件の標準レコードを表示しています。'},
      vi:{returns:'Hàng bán trả lại / RMA',returnDoc:'Hàng bán trả lại',creditNotes:'Phiếu ghi có',creditNote:'Phiếu ghi có',
        newReturn:'Tạo trả hàng',customer:'Khách hàng',against:'Theo hóa đơn',delivery:'Giao hàng',
        reason:'Lý do',date:'Ngày',status:'Trạng thái',items:'Hàng trả lại',product:'Sản phẩm',warehouse:'Kho',
        qty:'Số lượng',unitPrice:'Đơn giá',net:'Trước thuế',tax:'Thuế',total:'Tổng cộng',requested:'Đã yêu cầu',
        credited:'Đã ghi có',rejected:'Từ chối',posted:'Đã ghi sổ',cancelled:'Đã hủy',all:'Tất cả',
        receiveCredit:'Nhận hàng & lập phiếu ghi có',reject:'Từ chối trả hàng',created:'Đã tạo yêu cầu trả hàng',
        creditedDone:'Đã nhận hàng và ghi có',rejectedDone:'Đã từ chối trả hàng',create:'Tạo',cancel:'Hủy',
        empty:'Chưa có trả hàng chuẩn.',emptyCredit:'Chưa có phiếu ghi có chuẩn.',
        help:'Số lượng trả được kiểm tra theo dòng giao hàng trước khi hoàn kho và đảo công nợ.',
        creditHelp:'Khoản ghi có khách hàng đã ghi sổ từ hàng trả được chấp nhận.',creditNo:'Số phiếu ghi có',
        returnNo:'Số trả hàng',movement:'Đã hoàn kho',gl:'Đã đảo công nợ / doanh thu / thuế',
        limit:'Hiển thị 100 bản ghi chuẩn đầu tiên.'},
    };
    const pack=i18nLegacy(packs);
    return key=>pack[key]||packs.en[key]||key;
  }
  function adapter(){ if(!window.ErpSystemData) throw new Error('ERP data adapter is unavailable.'); return window.ErpSystemData; }
  function byId(rows){ return new Map((rows||[]).map(row=>[Number(row.id),row])); }
  function today(){ return pass11Date(); }
  function seq(prefix){ return `${prefix}-${Date.now().toString().slice(-7)}`; }
  function money(value,currency){
    try{return new Intl.NumberFormat(undefined,{style:'currency',currency:currency||DB.company.currency||'SGD'}).format(Number(value||0));}
    catch{return Number(value||0).toFixed(2);}
  }
  function tone(status){return status==='credited'||status==='posted'?'ok':status==='rejected'||status==='cancelled'?'danger':'info';}
  function openReturn(id){window.ACTIVE_SALES_RETURN_ID=Number(id);navigate('sales-return',{id:Number(id)});}
  function openCredit(id){window.ACTIVE_SALES_CREDIT_ID=Number(id);navigate('credit-note',{id:Number(id)});}
  async function load(){
    const a=adapter(),pages=await Promise.all([
      a.list('sales/returns',{limit:100}),a.list('sales/return-lines',{limit:100}),
      a.list('sales/credit-notes',{limit:100}),a.list('sales/credit-note-lines',{limit:100}),
      a.list('sales/deliveries',{limit:100}),a.list('sales/delivery-lines',{limit:100}),
      a.list('sales/invoices',{limit:100}),a.list('sales/orders',{limit:100}),
      a.list('sales/customers',{limit:100}),a.list('inventory/products',{limit:100}),
      a.list('inventory/warehouses',{limit:100}),
    ]);
    const k=['returns','returnLines','credits','creditLines','deliveries','deliveryLines','invoices','orders','customers','products','warehouses'];
    return Object.fromEntries(k.map((key,index)=>[key,pages[index].data||[]]));
  }
  function customerFor(data,delivery){
    const order=byId(data.orders).get(Number(delivery?.orderId))||{};
    return byId(data.customers).get(Number(order.customerId))||{};
  }
  function returnTotal(data,row){
    return data.returnLines.filter(line=>Number(line.returnId)===Number(row.id))
      .reduce((sum,line)=>sum+Number(line.netAmount)+Number(line.taxAmount),0);
  }
  function newReturnModal(data,onDone){
    const s=copy(),products=byId(data.products),deliveries=byId(data.deliveries),invoices=byId(data.invoices);
    const options=data.deliveryLines.map(line=>{
      const delivery=deliveries.get(Number(line.deliveryId))||{};
      const invoice=invoices.get(Number(delivery.invoiceId))||{};
      const product=products.get(Number(line.productId))||{};
      return `<option value="${line.id}" data-delivery="${delivery.id}" data-invoice="${delivery.invoiceId}" data-warehouse="${line.warehouseId}">
        ${esc(delivery.docNo||'')} · ${esc(invoice.docNo||'')} · ${esc(product.sku||'')} · ${esc(product.name||'')}</option>`;
    }).join('');
    appModal({icon:'refresh',title:s('newReturn'),width:620,mobileMode:'sheet',className:'sales-settlement-modal',body:
      `<div class="fldrow c2"><div class="fld"><span>${esc(s('returnNo'))}</span><input id="returnNo" value="${esc(seq('RMA'))}"></div>
      <div class="fld"><span>${esc(s('date'))}</span><input id="returnDate" type="date" value="${today()}"></div></div>
      <div class="fld"><span>${esc(s('items'))}</span><select id="returnSourceLine">${options}</select></div>
      <div class="fldrow c2"><div class="fld"><span>${esc(s('qty'))}</span><input id="returnQty" type="number" min="0.0001" step="0.0001" value="1"></div>
      <div class="fld"><span>${esc(s('reason'))}</span><input id="returnReason" maxlength="200" required></div></div>`,
      actions:btn(s('cancel'),{cls:'soft',attrs:'data-return-cancel'})+btn(s('create'),{icon:'plus',cls:'primary',attrs:'data-return-create'})});
    document.querySelector('[data-return-cancel]')?.addEventListener('click',closeModal);
    document.querySelector('[data-return-create]')?.addEventListener('click',async event=>{
      const button=event.currentTarget,select=document.querySelector('#returnSourceLine'),option=select.selectedOptions[0];
      if(!option||!document.querySelector('#returnReason').reportValidity()||!document.querySelector('#returnQty').reportValidity()) return;
      setActionBusy(button,true);
      try{
        const result=await adapter().create('sales/returns',{
          docNo:document.querySelector('#returnNo').value.trim(),deliveryId:Number(option.dataset.delivery),
          invoiceId:Number(option.dataset.invoice),warehouseId:Number(option.dataset.warehouse),
          returnDate:document.querySelector('#returnDate').value,
          reason:document.querySelector('#returnReason').value.trim(),
          lines:[{deliveryLineId:Number(select.value),qty:document.querySelector('#returnQty').value}],
        });
        closeModal();toast(s('created'),'ok');onDone(result.data.id);
      }catch(error){setActionBusy(button,false);toast(translateApiError(error,t('common.operationFailed')),'danger');}
    });
  }

  window.openReturnForDelivery=async function(delivery){
    const a=adapter();
    const [lines,invoice,products]=await Promise.all([
      listAllPages('sales/delivery-lines',{deliveryId:delivery.id}),
      a.get('sales/invoices',delivery.invoiceId).then(result=>result.data),
      listPage('inventory/products'),
    ]);
    newReturnModal({deliveries:[delivery],deliveryLines:lines.data,invoices:[invoice],products:products.data},openReturn);
  };

  SCREENS['sales-returns']=async function(root){
    const s=copy(),data=await load(),deliveries=byId(data.deliveries),invoices=byId(data.invoices);
    transactionListPage(root,{
      module:'sales',route:'sales-returns',title:s('returns'),description:s('help'),
      rows:data.returns,rowId:row=>row.id,note:s('limit'),
      primaryAction:{label:s('newReturn'),icon:'plus',onClick:()=>newReturnModal(data,id=>openReturn(id))},
      columns:[
        {label:s('returnDoc'),render:row=>`<div class="cellsub"><b class="docnum">${esc(row.docNo)}</b><small>${esc(dateValue(row.returnDate))}</small></div>`},
        {label:s('customer'),render:row=>esc(customerFor(data,deliveries.get(Number(row.deliveryId))).name||'—')},
        {label:s('against'),render:row=>`<span class="mono">${esc((invoices.get(Number(row.invoiceId))||{}).docNo||'—')}</span>`},
        {label:s('reason'),render:row=>esc(row.reason)},
        {label:s('total'),align:'r',render:row=>`<b>${esc(money(returnTotal(data,row),(invoices.get(Number(row.invoiceId))||{}).currency))}</b>`},
        {label:s('status'),render:row=>cap(s(row.status),tone(row.status))},
      ],
      rowAction:{
        label:row=>`${t('common.open')} ${row.docNo}`,
        run:row=>openReturn(row.id),
      },
      empty:{icon:'refresh',title:s('empty'),description:s('help')},
    });
  };

  SCREENS['sales-return']=async function(root,params){
    const s=copy(),data=await load(),id=Number(params?.id||window.ACTIVE_SALES_RETURN_ID)||Number(data.returns[0]?.id);
    const row=id?data.returns.find(item=>Number(item.id)===id)||(await adapter().get('sales/returns',id)).data:data.returns[0];
    const crumb=[DB.company.name,{label:t('nav.sales'),route:'sales-home'},{label:s('returns'),route:'sales-returns'}];
    if(!row){
      caseDetailPage(root,{
        module:'sales',route:'sales-return',active:'sales-returns',title:s('returnDoc'),
        description:s('help'),crumb,
        empty:{icon:'refresh',title:s('empty'),description:s('help')},
      });
      return;
    }
    window.ACTIVE_SALES_RETURN_ID=Number(row.id);
    const deliveries=byId(data.deliveries),invoices=byId(data.invoices),products=byId(data.products),warehouses=byId(data.warehouses);
    const [delivery,inv,{data:lines}]=await Promise.all([
      deliveries.get(Number(row.deliveryId))||adapter().get('sales/deliveries',row.deliveryId).then(result=>result.data),
      invoices.get(Number(row.invoiceId))||adapter().get('sales/invoices',row.invoiceId).then(result=>result.data),
      listAllPages('sales/return-lines',{returnId:row.id}),
    ]);
    const cust=await readVisibleSalesCustomer(inv.customerId);
    const credit=data.credits.find(note=>note.returnId===row.id)||
      (row.status==='credited'?(await listAllPages('sales/credit-notes',{invoiceId:row.invoiceId})).data.find(note=>note.returnId===row.id):null);
    const rows=lines.map((line,index)=>`<tr><td class="lineno">${index+1}</td><td class="l li-name"><b>${esc((products.get(Number(line.productId))||{}).name||'#'+line.productId)}</b></td>
      <td class="tnum">${num(Number(line.qty))}</td><td class="tnum">${esc(money(line.unitPrice,inv.currency))}</td>
      <td class="tnum">${esc(money(line.netAmount,inv.currency))}</td><td class="tnum">${esc(money(line.taxAmount,inv.currency))}</td></tr>`).join('');
    const netTotal=lines.reduce((sum,line)=>sum+Number(line.netAmount||0),0);
    const taxTotal=lines.reduce((sum,line)=>sum+Number(line.taxAmount||0),0);
    const lifecycleSteps=row.status==='rejected'
      ?[{key:'requested',label:s('requested')},{key:'rejected',label:s('rejected')}]
      :[{key:'requested',label:s('requested')},{key:'credited',label:s('credited')}];
    const actions=row.status==='requested'
      ?btn(s('reject'),{icon:'x',cls:'danger',attrs:'data-return-action="reject"'})
        +btn(s('receiveCredit'),{icon:'coins',cls:'primary',attrs:'data-return-action="receive-and-credit"'})
      :credit?btn(pass11Copy('credit')+' · '+credit.docNo,{icon:'coins',cls:'primary',attrs:'data-return-credit'}):'';
    caseDetailPage(root,{
      module:'sales',route:'sales-return',active:'sales-returns',title:s('returnDoc'),
      description:s('help'),crumb:[...crumb,{cur:row.docNo}],
      identity:{title:cust?.name||'—',code:row.docNo,meta:row.reason},
      statuses:[{label:s(row.status),tone:tone(row.status)}],
      lifecycle:{label:s('status'),current:row.status,steps:lifecycleSteps},
      facts:[
        {label:s('against'),value:inv.docNo||'—'},
        {label:s('delivery'),value:delivery.docNo||'—'},
        {label:s('warehouse'),value:(warehouses.get(Number(row.warehouseId))||{}).name||'—'},
        {label:s('date'),value:dateValue(row.returnDate)},
      ],
      main:`<div class="panel"><div class="panel-h"><h3>${esc(s('items'))}</h3></div>
        <div class="tablewrap" tabindex="0" role="region" aria-label="${esc(s('items'))}"><table class="lines"><thead><tr><th class="lineno">#</th><th class="l">${esc(s('product'))}</th><th>${esc(s('qty'))}</th><th>${esc(s('unitPrice'))}</th><th>${esc(s('net'))}</th><th>${esc(s('tax'))}</th></tr></thead><tbody>${rows}</tbody></table></div></div>`,
      context:{title:s('total'),body:`<div class="sumcard"><div class="sumrow"><span class="sk2">${esc(s('net'))}</span><span class="sv tnum">${esc(money(netTotal,inv.currency))}</span></div><div class="sumrow"><span class="sk2">${esc(s('tax'))}</span><span class="sv tnum">${esc(money(taxTotal,inv.currency))}</span></div><div class="sumrow total"><span class="sk2">${esc(s('total'))}</span><span class="sv tnum">${esc(money(netTotal+taxTotal,inv.currency))}</span></div></div><div class="callout info">${ic('info')}<span>${esc(s('help'))}</span></div>`},
      actions,
    });
    root.querySelector('[data-return-credit]')?.addEventListener('click',()=>openCredit(credit.id));
    root.querySelectorAll('[data-return-action]').forEach(button=>button.addEventListener('click',async()=>{
      const action=button.dataset.returnAction;root.querySelectorAll('[data-return-action]').forEach(node=>setActionBusy(node,true));
      try{
        const payload=action==='receive-and-credit'?{creditDocNo:seq('CN'),noteDate:today()}:{};
        const result=await adapter().action('sales/returns',row.id,action,payload,`sales-return-${row.id}-${action}`);
        toast(action==='reject'?s('rejectedDone'):s('creditedDone'),'ok');
        if(action==='receive-and-credit'){openCredit(result.data.creditNoteId);return;}navigate('sales-return');
      }catch(error){root.querySelectorAll('[data-return-action]').forEach(node=>setActionBusy(node,false));toast(translateApiError(error,t('common.operationFailed')),'danger');}
    }));
  };

  SCREENS['credit-notes']=async function(root){
    const s=copy(),data=await load(),invoices=byId(data.invoices);
    transactionListPage(root,{
      module:'sales',route:'credit-notes',title:s('creditNotes'),description:s('creditHelp'),
      rows:data.credits,rowId:row=>row.id,note:s('limit'),
      columns:[
        {label:s('creditNote'),render:row=>`<div class="cellsub"><b class="docnum">${esc(row.docNo)}</b><small>${esc(dateValue(row.noteDate))}</small></div>`},
        {label:s('against'),render:row=>`<span class="mono">${esc((invoices.get(Number(row.invoiceId))||{}).docNo||'—')}</span>`},
        {label:s('net'),align:'r',render:row=>esc(money(row.netAmount,row.currency))},
        {label:s('tax'),align:'r',render:row=>esc(money(row.taxAmount,row.currency))},
        {label:s('total'),align:'r',render:row=>`<b>${esc(money(row.totalAmount,row.currency))}</b>`},
        {label:s('status'),render:row=>cap(s(row.status),tone(row.status))},
      ],
      rowAction:{
        label:row=>`${t('common.open')} ${row.docNo}`,
        run:row=>openCredit(row.id),
      },
      empty:{icon:'coins',title:s('emptyCredit'),description:s('creditHelp')},
    });
  };

  SCREENS['credit-note']=async function(root,params){
    const s=copy(),p=pass11Copy,a=adapter(),id=Number(params?.id||window.ACTIVE_SALES_CREDIT_ID);
    const credit=id?(await a.get('sales/credit-notes',id)).data:
      (await a.list('sales/credit-notes',{limit:1})).data[0];
    if(!credit){
      root.innerHTML=modulePage({module:'sales',route:'credit-note',title:s('creditNotes'),
        body:statePanel({icon:'coins',title:s('emptyCredit')})});
      return;
    }
    const [inv,ret,{data:creditLines},{data:products},settlements]=await Promise.all([
      a.get('sales/invoices',credit.invoiceId).then(result=>result.data),
      credit.returnId?a.get('sales/returns',credit.returnId).then(result=>result.data):null,
      listAllPages('sales/credit-note-lines',{creditNoteId:credit.id}),
      listPage('inventory/products'),
      pass11CanRead()?listAllPages('finance/receivable-settlements',{creditNoteId:credit.id}).then(result=>result.data):[],
    ]);
    const buyer=await readVisibleSalesCustomer(inv.customerId);
    const destination=new Map();
    await Promise.all([...new Set(settlements.map(row=>row.invoiceId).filter(Boolean))].map(async id=>{
      destination.set(id,(await a.get('sales/invoices',id)).data);
    }));
    const reload=()=>navigate('credit-note',{id:credit.id});
    const available=Number(credit.totalAmount)-Number(credit.settledAmount);
    const canSettle=credit.status==='posted'&&available>0&&pass11CanPost();
    const value=amount=>esc(pass11Money(amount,credit.currency));
    const items=byId(products);
    const rows=creditLines.map((line,index)=>`<tr><td class="lineno">${index+1}</td>
      <td class="l" data-business-text>${esc(line.description||items.get(Number(line.productId))?.name||'—')}</td>
      <td class="tnum">${num(Number(line.qty))}</td><td class="tnum">${value(line.netAmount)}</td><td class="tnum">${value(line.taxAmount)}</td></tr>`).join('');
    root.innerHTML=`<div class="content full"><section class="master" data-credit-document><div class="pagehead">
      ${crumbs([DB.company.name,{label:t('nav.sales'),route:'sales-home'},{label:s('creditNotes'),route:'credit-notes'},{cur:credit.docNo}])}${salesNav('credit-notes')}</div>
      <div class="docwrap"><div class="docpage"><div class="dochead"><div class="dh-row1"><div>
      <h1 class="dt">${ic('coins')}${esc(s('creditNote'))} <span class="dnum">${esc(credit.docNo)}</span></h1>
      <div class="h1sub" data-business-text>${esc(buyer?.name||'—')}${credit.reason?' · '+esc(credit.reason):''}</div></div>${cap(s(credit.status),tone(credit.status))}</div>
      <div class="docmeta"><div class="dm"><small>${esc(s('date'))}</small><b>${esc(dateValue(credit.noteDate))}</b></div>
      <div class="dm"><small>${esc(s('net'))}</small><b>${value(credit.netAmount)}</b></div>
      <div class="dm"><small>${esc(s('tax'))}</small><b>${value(credit.taxAmount)}</b></div>
      <div class="dm"><small>${esc(s('total'))}</small><b>${value(credit.totalAmount)}</b></div></div></div>
      <div class="doclayout"><div class="docmain">
        <div class="panel"><div class="panel-h"><h3>${esc(t('appr.col.item'))}</h3></div><div class="tablewrap">
          <table class="lines"><thead><tr><th class="lineno">#</th><th class="l">${esc(s('product'))}</th>
          <th>${esc(s('qty'))}</th><th>${esc(s('net'))}</th><th>${esc(s('tax'))}</th></tr></thead><tbody>${rows}</tbody></table>
        </div></div>
        <div class="panel"><div class="panel-h"><h3>${esc(p('allocated'))}</h3></div><div class="panel-body">
          ${settlements.length?settlements.map(row=>`<div class="sales-settlement-entry"><div>
            ${row.invoiceId?btn(destination.get(row.invoiceId).docNo,{attrs:`data-credit-invoice="${row.invoiceId}"`}):
              `<strong>${esc(p('refunded'))} · ${esc(p(row.refundMethod))}</strong>`}
            <small>${esc(dateValue(row.settlementDate))}${row.refundReference?' · '+esc(row.refundReference):''}</small></div><b>${value(row.amount)}</b></div>`).join(''):
            `<span class="muted">${esc(t('common.noRecords'))}</span>`}
        </div></div>
      </div><aside class="summary">
        <div class="sumcard"><div class="sumrow"><span>${esc(p('allocated'))}</span><b>${value(credit.settledAmount)}</b></div>
          <div class="sumrow total"><span>${esc(p('unapplied'))}</span><b>${value(available)}</b></div></div>
        <div class="sumcard"><h3>${esc(t('doc.tab.related'))}</h3><div class="sales-linked-documents">
          ${btn(inv.docNo,{icon:'receipt',attrs:'data-credit-source'})}
          ${ret?btn(ret.docNo,{icon:'refresh',attrs:'data-credit-return'}):''}
          ${ret?btn(s('delivery'),{icon:'truck',attrs:'data-credit-delivery'}):''}
        </div></div>
      </aside></div></div></div>
      ${canSettle?`<div class="set-savebar"><div class="grow"></div>
        ${btn(p('refund'),{icon:'coins',attrs:'data-credit-refund'})}
        ${btn(p('applyCredit'),{icon:'check',cls:'primary',attrs:'data-credit-apply'})}</div>`:''}
    </section></div>`;
    root.querySelector('[data-credit-source]').addEventListener('click',()=>pass11OpenInvoice(inv.docNo));
    root.querySelector('[data-credit-return]')?.addEventListener('click',()=>openReturn(ret.id));
    root.querySelector('[data-credit-delivery]')?.addEventListener('click',()=>navigate('delivery-order',{id:ret.deliveryId}));
    root.querySelectorAll('[data-credit-invoice]').forEach(button=>button.addEventListener('click',()=>{
      pass11OpenInvoice(destination.get(Number(button.dataset.creditInvoice)).docNo);
    }));
    root.querySelector('[data-credit-apply]')?.addEventListener('click',event=>{
      if(buyer)pass11Run(event.currentTarget,()=>pass11Allocation({buyer,invoiceRecord:inv,note:credit,onDone:reload}));
    });
    root.querySelector('[data-credit-refund]')?.addEventListener('click',()=>pass11Refund(credit,reload));
  };

  SCREENS['debit-notes']=async function(root){

    const packs={
      en:{title:'Debit notes',newNote:'New debit note',help:'Additional customer charges are drafted, then posted with balanced AR, revenue and output-tax legs.',invoice:'Invoice',reason:'Reason',date:'Date',net:'Net amount',tax:'Tax',total:'Total',status:'Status',post:'Post',create:'Create',cancel:'Cancel',empty:'No canonical debit notes yet.',created:'Debit note drafted',posted:'Debit note posted',number:'Debit note number'},
      ms:{
  "title": "Nota debit",
  "newNote": "Nota debit baharu",
  "help": "Caj tambahan pelanggan didraf, kemudian diposting dengan kaki AR, hasil dan cukai output yang seimbang.",
  "invoice": "Invois",
  "reason": "Sebab",
  "date": "Tarikh",
  "net": "Amaun bersih",
  "tax": "Cukai",
  "total": "Jumlah",
  "status": "Status",
  "post": "Posting",
  "create": "Cipta",
  "cancel": "Batal",
  "empty": "Belum ada nota debit kanonik.",
  "created": "Nota debit didraf",
  "posted": "Nota debit diposting",
  "number": "Nombor nota debit"
},
      zh:{title:'借项通知单',newNote:'新建借项通知单',help:'客户附加收费先保存为草稿，再以平衡的应收、收入和销项税分录过账。',invoice:'原销售发票',reason:'原因',date:'日期',net:'未税金额',tax:'税额',total:'总额',status:'状态',post:'过账',create:'创建',cancel:'取消',empty:'目前没有标准借项通知单。',created:'借项通知单草稿已创建',posted:'借项通知单已过账',number:'借项通知单编号'},
      ja:{title:'デビットノート',newNote:'デビットノートを作成',help:'顧客への追加請求をドラフトし、売掛金・売上・税の均衡仕訳で転記します。',invoice:'請求書',reason:'理由',date:'日付',net:'税抜金額',tax:'税額',total:'合計',status:'ステータス',post:'転記',create:'作成',cancel:'キャンセル',empty:'標準デビットノートはありません。',created:'デビットノートを作成しました',posted:'デビットノートを転記しました',number:'デビット番号'},
      vi:{title:'Phiếu ghi nợ',newNote:'Tạo phiếu ghi nợ',help:'Khoản thu thêm được lưu nháp rồi ghi sổ với công nợ, doanh thu và thuế đầu ra cân bằng.',invoice:'Hóa đơn',reason:'Lý do',date:'Ngày',net:'Trước thuế',tax:'Thuế',total:'Tổng cộng',status:'Trạng thái',post:'Ghi sổ',create:'Tạo',cancel:'Hủy',empty:'Chưa có phiếu ghi nợ chuẩn.',created:'Đã tạo phiếu ghi nợ nháp',posted:'Đã ghi sổ phiếu ghi nợ',number:'Số phiếu ghi nợ'},
    };
    const d=i18nLegacy(packs),a=adapter();
    const pages=await Promise.all([
      a.list('sales/debit-notes',{limit:100}),a.list('sales/invoices',{limit:100}),
    ]);
    const notes=pages[0].data||[],invoices=byId(pages[1].data||[]);
    function openCreate(){
      const opts=(pages[1].data||[]).map(inv=>`<option value="${inv.id}">${esc(inv.docNo)} · ${esc(money(inv.totalAmount,inv.currency))}</option>`).join('');
      appModal({icon:'coins',title:d.newNote,width:560,mobileMode:'sheet',body:`<div class="fldrow c2"><div class="fld"><span>${esc(d.number)}</span><input id="debitNo" value="${esc(seq('DN'))}"></div>
        <div class="fld"><span>${esc(d.date)}</span><input id="debitDate" type="date" value="${today()}"></div></div>
        <div class="fld"><span>${esc(d.invoice)}</span><select id="debitInvoice">${opts}</select></div>
        <div class="fldrow c2"><div class="fld"><span>${esc(d.net)}</span><input id="debitNet" type="number" min="0.01" step="0.01" value="10"></div>
        <div class="fld"><span>${esc(d.reason)}</span><input id="debitReason" value="Fictional handling charge"></div></div>`,
        actions:btn(d.cancel,{cls:'soft',attrs:'data-debit-cancel'})+btn(d.create,{icon:'plus',cls:'primary',attrs:'data-debit-create'})});
      document.querySelector('[data-debit-cancel]')?.addEventListener('click',closeModal);
      document.querySelector('[data-debit-create]')?.addEventListener('click',async event=>{
        const button=event.currentTarget;setActionBusy(button,true);
        try{await a.create('sales/debit-notes',{docNo:document.querySelector('#debitNo').value.trim(),invoiceId:Number(document.querySelector('#debitInvoice').value),
          noteDate:document.querySelector('#debitDate').value,reason:document.querySelector('#debitReason').value.trim(),netAmount:document.querySelector('#debitNet').value,taxCode:'SR'});
          closeModal();toast(d.created,'ok');navigate('debit-notes');}catch(error){setActionBusy(button,false);toast(translateApiError(error,t('common.operationFailed')),'danger');}
      });
    }
    transactionListPage(root,{
      module:'sales',route:'debit-notes',title:d.title,description:d.help,
      rows:notes,rowId:row=>row.id,
      rowAction:null,
      primaryAction:{label:d.newNote,icon:'plus',onClick:openCreate},
      columns:[
        {label:d.title,render:row=>`<div class="cellsub"><b class="docnum">${esc(row.docNo)}</b><small>${esc(dateValue(row.noteDate))}</small></div>`},
        {label:d.invoice,render:row=>`<span class="mono">${esc((invoices.get(Number(row.invoiceId))||{}).docNo||'—')}</span>`},
        {label:d.reason,render:row=>esc(row.reason)},
        {label:d.net,align:'r',render:row=>esc(money(row.netAmount,row.currency))},
        {label:d.tax,align:'r',render:row=>esc(money(row.taxAmount,row.currency))},
        {label:d.total,align:'r',render:row=>`<b>${esc(money(row.totalAmount,row.currency))}</b>`},
        {label:d.status,render:row=>cap(row.status,row.status==='posted'?'ok':'neutral')},
        {label:'',align:'r',render:row=>row.status==='draft'?`<span class="rowact">${btn(d.post,{icon:'check',cls:'primary',attrs:`data-post-debit="${row.id}"`})}</span>`:''},
      ],
      empty:{icon:'coins',title:d.empty,description:d.help},
      afterRender:({root:pageRoot})=>{
        pageRoot.querySelectorAll('[data-post-debit]').forEach(button=>button.addEventListener('click',async event=>{
          event.stopPropagation();setActionBusy(button,true);
          try{await a.action('sales/debit-notes',Number(button.dataset.postDebit),'post',{},`post-sales-debit-${button.dataset.postDebit}`);
            toast(d.posted,'ok');navigate('debit-notes');}catch(error){setActionBusy(button,false);toast(translateApiError(error,t('common.operationFailed')),'danger');}
        }));
      },
    });
  };
})();
