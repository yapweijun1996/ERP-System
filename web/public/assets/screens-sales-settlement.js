/* Order-to-cash controls shared by Sales documents and receivables reports. */
const PASS11_COPY={
  unit:['unit','unit','件','個','đơn vị'],
  date:['Date','Tarikh','日期','日付','Ngày'],
  type:['Document type','Jenis dokumen','单据类型','伝票種別','Loại chứng từ'],
  number:['Document number','Nombor dokumen','单据编号','伝票番号','Số chứng từ'],
  receipt:['Customer receipt','Resit pelanggan','客户收款','入金伝票','Phiếu thu khách hàng'],
  record:['Record receipt','Rekod resit','登记收款','入金を記録','Ghi nhận khoản thu'],
  method:['Payment method','Kaedah bayaran','付款方式','支払方法','Phương thức thanh toán'],
  bank:['Bank transfer','Pindahan bank','银行转账','銀行振込','Chuyển khoản'],
  cash:['Cash','Tunai','现金','現金','Tiền mặt'],
  reference:['Payment reference','Rujukan bayaran','付款参考号','支払参照番号','Tham chiếu thanh toán'],
  allocate:['Allocate','Peruntukkan','核销','消込','Phân bổ'],
  allocation:['Payment allocation','Peruntukan bayaran','收款核销','入金消込','Phân bổ khoản thu'],
  allocated:['Applied','Diperuntukkan','已核销','消込済','Đã phân bổ'],
  unapplied:['Unapplied credit','Kredit belum diperuntukkan','未核销贷项','未消込残高','Khoản có chưa phân bổ'],
  receiptHelp:['Set the amount to apply to each invoice. Any remainder stays on the customer account.','Tetapkan amaun bagi setiap invois. Baki kekal dalam akaun pelanggan.','填写各发票的核销金额。余款保留在客户账户。','請求書ごとの消込額を入力します。残額は顧客口座に残ります。','Nhập số tiền phân bổ cho từng hóa đơn. Phần dư được giữ trên tài khoản khách hàng.'],
  reversal:['Reverse receipt','Balikkan resit','冲销收款','入金を取消','Đảo phiếu thu'],
  reversed:['Reversed','Dibalikkan','已冲销','取消済','Đã đảo'],
  reverseHelp:['Reverse the cash entry and reopen the amounts applied to invoices.','Balikkan catatan tunai dan buka semula baki invois yang diperuntukkan.','冲回收款分录并恢复发票的应收余额。','入金仕訳を取り消し、請求書の残高を戻します。','Đảo bút toán thu và khôi phục số dư hóa đơn đã phân bổ.'],
  credit:['Credit note','Nota kredit','贷项通知单','クレジットノート','Phiếu ghi có'],
  newCredit:['Issue credit note','Keluarkan nota kredit','开具贷项通知单','クレジットノートを発行','Phát hành phiếu ghi có'],
  creditHelp:['Select the quantities to credit using the original invoice prices and tax.','Pilih kuantiti untuk dikreditkan pada harga dan cukai invois asal.','按原发票价格和税额，填写要贷记的数量。','元の請求書の単価と税額で減額する数量を入力します。','Chọn số lượng ghi có theo giá và thuế của hóa đơn gốc.'],
  applyCredit:['Apply credit','Gunakan kredit','核销贷项','クレジットを充当','Áp dụng khoản có'],
  refund:['Refund credit','Bayar balik kredit','贷项退款','返金する','Hoàn tiền khoản có'],
  refunded:['Refunded','Dibayar balik','已退款','返金済','Đã hoàn tiền'],
  creditLimitPolicy:['Sales credit limit','Had kredit jualan','销售信用额度','販売与信限度額','Hạn mức tín dụng bán hàng'],
  creditLimitWarning:['Credit limit exceeded','Had kredit dilebihi','已超出信用额度','与信限度額超過','Đã vượt hạn mức tín dụng'],
  statement:['Customer statement','Penyata pelanggan','客户对账单','顧客残高明細','Bảng đối chiếu công nợ'],
  statementHelp:['Open invoices and unapplied credit as of the report date.','Invois terbuka dan kredit belum diperuntukkan pada tarikh laporan.','截至报告日期的未结发票和未核销贷项。','基準日現在の未決済請求書と未消込クレジットです。','Hóa đơn còn mở và khoản có chưa phân bổ tại ngày báo cáo.'],
  netBalance:['Net amount due','Amaun bersih perlu dibayar','应收净额','差引請求残高','Số tiền ròng phải thu'],
  openInvoices:['Open invoices','Invois terbuka','未结发票','未決済請求書','Hóa đơn còn mở'],
  saved:['Saved','Disimpan','已保存','保存しました','Đã lưu'],
  reason:['Reason','Sebab','原因','理由','Lý do'],
  allocationError:['Check the amounts, open invoice balances and posting date.','Semak amaun, baki invois terbuka dan tarikh pengeposan.','请检查金额、未结发票余额和过账日期。','金額、請求残高、計上日を確認してください。','Kiểm tra số tiền, số dư hóa đơn còn mở và ngày ghi sổ.'],
  quoteApproval:['Accepted quotation {quote} requires order approval.','Sebut harga {quote} yang diterima memerlukan kelulusan pesanan.','已接受的报价单 {quote} 需要订单审批。','受諾済みの見積 {quote} から作成した受注には承認が必要です。','Báo giá {quote} đã được chấp nhận và cần phê duyệt đơn hàng.'],
  priceList:['Price list','Senarai harga','价目表','価格表','Bảng giá'],
  revision:['Revision','Semakan','修订版','改訂版','Bản sửa đổi'],
  revise:['Revise quotation','Semak sebut harga','修订报价','見積を改訂','Sửa báo giá'],
  superseded:['Superseded','Digantikan','已被替代','差替済','Đã thay thế'],
  previousRevision:['Previous revision','Semakan terdahulu','上一版','前の版','Bản trước'],
  nextRevision:['Newer revision','Semakan baharu','新版','新しい版','Bản mới hơn'],
  expiryError:['The quote is expired or has changed. Open the current revision.','Sebut harga tamat tempoh atau berubah. Buka semakan semasa.','报价已过期或已变更。请打开当前版本。','見積の期限切れ、または変更済みです。最新版を開いてください。','Báo giá đã hết hạn hoặc đã thay đổi. Hãy mở bản hiện tại.'],
  noPriceList:['No price list','Tiada senarai harga','未选价目表','価格表なし','Không có bảng giá'],
  selectCustomer:['Select a customer','Pilih pelanggan','选择客户','顧客を選択','Chọn khách hàng'],
};

function pass11Copy(key){
  const index=['en','ms','zh','ja','vi'].indexOf(getLang());
  return PASS11_COPY[key][Math.max(0,index)];
}

function pass11Date(){
  const zone=DB.company?.timeZone||(DB.company?.country==='MY'?'Asia/Kuala_Lumpur':'Asia/Singapore');
  return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}

function pass11Number(prefix){return `${prefix}-${crypto.randomUUID().slice(0,8).toUpperCase()}`;}
function pass11Key(){return 'sales-ar-'+crypto.randomUUID();}
function pass11OpenInvoice(docNo){navigate('sales-invoice',{no:docNo});}
function pass11CanRead(){return routeAllowed('ar-aging');}
function pass11CanPost(){return pass11CanRead()&&userHasAnyPermission(['finance.write','finance.customer_receipts.create']);}
function pass11Field(label,html){return `<label class="fld"><span>${esc(label)}</span>${html}</label>`;}
function pass11Money(value,currency){return formatCurrency(Number(value||0),currency);}
function pass11Uom(unit){return unit==='unit'?pass11Copy('unit'):unit;}
function pass11OpenBalance(row){return ['unpaid','partially_paid','posted'].includes(row.status)
  ?Math.max(0,Number((Number(row.totalAmount)-Number(row.appliedAmount||0)).toFixed(2))):0;}
function pass11Method(){
  return pass11Field(pass11Copy('method'),`<select name="method"><option value="bank">${esc(pass11Copy('bank'))}</option><option value="cash">${esc(pass11Copy('cash'))}</option></select>`);
}

function pass11Form({title,body,submit,action=t('platform.action.save'),icon='receipt'}){
  const p=pass11Copy;
  appModal({title,icon,width:640,mobileMode:'sheet',className:'sales-settlement-modal',
    body:`<form id="salesSettlementForm" class="sales-settlement-form">${body}<p data-settlement-error role="alert" hidden></p></form>`,
    actions:btn(t('common.cancel'),{attrs:'type="button" onclick="closeModal()"'})
      +btn(action,{icon:'check',cls:'primary',attrs:'type="submit" form="salesSettlementForm" data-settlement-submit'})});
  const dialog=document.querySelector('#modalEl');
  const form=dialog.querySelector('form');
  const button=dialog.querySelector('[data-settlement-submit]');
  let previous='',key;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(button.disabled) return;
    const values=new FormData(form);
    const signature=JSON.stringify([...values]);
    if(signature!==previous){previous=signature;key=pass11Key();}
    const note=form.querySelector('[data-settlement-error]');
    note.hidden=true;
    setActionBusy(button,true);
    try{await submit(values,key);}
    catch(error){
      if(!dialog.isConnected) return;
      note.textContent=getLang()==='en'&&error?.message?error.message:p('allocationError');
      note.hidden=false;
    }finally{setActionBusy(button,false);}
  });
  return form;
}

async function pass11Allocation({buyer,invoiceRecord,receipt,note,onDone}){
  const a=window.ErpSystemData,p=pass11Copy;
  const customerId=buyer.id;
  const isNew=!receipt&&!note;
  const currency=invoiceRecord?.currency||receipt?.currency||note?.currency||DB.company.currency;
  const date=pass11Date();
  const available=receipt?Number(receipt.amount)-Number(receipt.allocatedAmount):
    note?Number(note.totalAmount)-Number(note.settledAmount):0;
  let offset=null;
  const display=[];
  do{
    const page=await a.financeReports.customerStatement({customerId,offset:offset??undefined});
    if(page.data.currency!==currency)break;
    display.push(...page.data.items.filter(row=>row.type==='invoice').map(row=>({
      id:row.id,docNo:row.number,outstanding:Number(row.outstanding),
    })));
    offset=page.meta.nextOffset;
  }while(offset!=null);
  if(invoiceRecord?.id){
    display.sort((a,b)=>Number(b.id===invoiceRecord.id)-Number(a.id===invoiceRecord.id));
  }
  const initial=invoiceRecord?Math.min(isNew?Infinity:available,pass11OpenBalance(invoiceRecord)):0;
  const inputRows=display.map(row=>{
    const balance=row.outstanding;
    return `<label class="sales-allocation-row"><span><strong>${esc(row.docNo)}</strong>
      <small>${esc(t('sales.invoice.balance'))} · ${esc(pass11Money(balance,currency))}</small></span>
      <input type="number" inputmode="decimal" min="0" max="${balance}" step="0.01" name="invoice-${row.id}"
        aria-label="${esc(t('appr.col.amount')+' '+row.docNo)}" value="${row.id===invoiceRecord?.id&&initial>0?initial.toFixed(2):''}"></label>`;
  }).join('');
  const body=`<div class="sales-settlement-identity"><strong data-business-text>${esc(buyer.name)}</strong><span>${esc(currency)}</span></div>
    ${isNew?`<div class="fldrow c2">${pass11Method()}${pass11Field(p('reference'),'<input name="reference" maxlength="200" required>')}</div>`:''}
    <div class="fldrow c2">${pass11Field(pass11Copy('date'),`<input name="date" type="date" value="${date}" max="${date}" required>`)}
    ${isNew?pass11Field(t('appr.col.amount'),`<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" value="${initial>0?initial.toFixed(2):''}" required>`):''}</div>
    <section class="sales-allocation-list"><h4>${esc(p('openInvoices'))}</h4>
    ${inputRows||`<p class="muted">${esc(t('common.noRecords'))}</p>`}</section>
    <div class="sales-settlement-totals"><div><span>${esc(p('allocated'))}</span><strong data-allocated></strong></div>
    <div><span>${esc(p('unapplied'))}</span><strong data-unapplied></strong></div></div>
    <p class="sales-settlement-help">${esc(p('receiptHelp'))}</p>`;
  const docNo=pass11Number('RC');
  const form=pass11Form({title:isNew?p('allocation'):note?p('applyCredit'):p('allocate'),
    body,action:isNew?p('record'):p('allocate'),submit:async(values,key)=>{
      const allocations=display.flatMap(row=>{
        const amount=values.get('invoice-'+row.id);
        return Number(amount)>0?[{invoiceId:row.id,amount}]:[];
      });
      if(isNew){
        await a.create('finance/customer-receipts',{docNo,customerId,receivedDate:values.get('date'),
          amount:values.get('amount'),reference:values.get('reference'),method:values.get('method'),allocations},key);
      }else{
        const resource=note?'sales/credit-notes':'finance/customer-receipts';
        await a.action(resource,(note||receipt).id,note?'apply':'allocate',{
          version:(note||receipt).version,settlementDate:values.get('date'),allocations,
        },key);
      }
      closeModal();toast(p('saved'),'ok');await onDone?.();
    },
  });
  const refresh=()=>{
    const cents=value=>Math.round((Number(value)||0)*100);
    const amount=isNew?cents(form.elements.amount.value):cents(available);
    const applied=[...form.querySelectorAll('[name^="invoice-"]')].reduce((sum,field)=>sum+cents(field.value),0);
    form.querySelector('[data-allocated]').textContent=pass11Money(applied/100,currency);
    form.querySelector('[data-unapplied]').textContent=pass11Money((amount-applied)/100,currency);
  };
  form.addEventListener('input',refresh);
  refresh();
}

async function pass11ViewReceipt(id,onDone){
  const a=window.ErpSystemData,p=pass11Copy;
  const [{data:receipt},{data:rows}]=await Promise.all([
    a.get('finance/customer-receipts',id),listAllPages('finance/receivable-settlements',{receiptId:id}),
  ]);
  const [buyer,invoices]=await Promise.all([
    readVisibleSalesCustomer(receipt.customerId),Promise.all(rows.map(row=>a.get('sales/invoices',row.invoiceId).then(result=>result.data))),
  ]);
  const open=receipt.status==='posted',balance=Number(receipt.amount)-Number(receipt.allocatedAmount);
  const value=amount=>esc(pass11Money(amount,receipt.currency));
  appModal({title:p('receipt')+' '+receipt.docNo,icon:'receipt',width:570,mobileMode:'sheet',className:'sales-settlement-modal',
    body:`<div class="sales-settlement-identity"><strong data-business-text>${esc(buyer?.name||'—')}</strong>
      ${cap(open?ts('Posted'):p('reversed'),open?'ok':'warn')}</div>
      <dl class="sales-receipt-facts"><dt>${esc(pass11Copy('date'))}</dt><dd>${esc(dateValue(receipt.receivedDate))}</dd>
      <dt>${esc(p('method'))}</dt><dd>${esc(p(receipt.method))}</dd><dt>${esc(p('reference'))}</dt><dd>${esc(receipt.reference)}</dd>
      <dt>${esc(t('appr.col.amount'))}</dt><dd>${value(receipt.amount)}</dd>
      <dt>${esc(p('unapplied'))}</dt><dd>${value(open?balance:0)}</dd>
      ${open?'':`<dt>${esc(p('reason'))}</dt><dd>${esc(receipt.reversalReason)}</dd>`}</dl>
      ${rows.map((row,index)=>`<div class="sales-settlement-entry"><button class="btn soft" data-receipt-invoice="${index}">${esc(invoices[index].docNo)}</button><b>${value(row.amount)}</b></div>`).join('')}`,
    actions:btn(t('common.close'),{attrs:'onclick="closeModal()"'})
      +(open&&pass11CanPost()?btn(p('reversal'),{cls:'danger',attrs:'data-reverse-receipt'})
        +(balance>0&&buyer?btn(p('allocate'),{cls:'primary',attrs:'data-allocate-receipt'}):''):''),
  });
  const dialog=document.querySelector('#modalEl');
  dialog.querySelectorAll('[data-receipt-invoice]').forEach(button=>button.addEventListener('click',()=>{
    closeModal();pass11OpenInvoice(invoices[Number(button.dataset.receiptInvoice)].docNo);
  }));
  dialog.querySelector('[data-allocate-receipt]')?.addEventListener('click',event=>{
    pass11Run(event.currentTarget,()=>pass11Allocation({buyer,receipt,onDone}));
  });
  dialog.querySelector('[data-reverse-receipt]')?.addEventListener('click',()=>{
    const day=pass11Date();
    pass11Form({title:p('reversal'),action:p('reversal'),icon:'refresh',body:`
      <p class="sales-settlement-help">${esc(p('reverseHelp'))}</p><div class="fldrow c2">
      ${pass11Field(pass11Copy('date'),`<input name="date" type="date" value="${day}" max="${day}" required>`)}
      ${pass11Field(p('reason'),'<input name="reason" maxlength="200" required>')}</div>`,
      submit:async(values,key)=>{
        await a.action('finance/customer-receipts',id,'reverse',{
          version:receipt.version,reversalDate:values.get('date'),reason:values.get('reason'),
        },key);
        closeModal();toast(p('saved'),'ok');await onDone?.();
      },
    });
  });
}

async function pass11Run(button,action){
  setActionBusy(button,true);
  try{await action();}
  catch(error){toast(getLang()==='en'&&error?.message?error.message:t('common.operationFailed'),'danger');}
  finally{setActionBusy(button,false);}
}

async function pass11NewCredit(record){
  const p=pass11Copy,a=window.ErpSystemData,docNo=pass11Number('CN'),day=pass11Date();
  const {data:lines}=await listAllPages('sales/order-lines',{orderId:record.orderId});
  pass11Form({title:p('newCredit'),action:p('newCredit'),icon:'coins',body:`
    <div class="sales-settlement-identity"><strong>${esc(record.docNo)}</strong><span>${esc(record.currency)}</span></div>
    <div class="fldrow c2">${pass11Field(pass11Copy('date'),`<input name="date" type="date" value="${day}" max="${day}" required>`)}
    ${pass11Field(p('reason'),'<input name="reason" maxlength="200" required>')}</div>
    <p class="sales-settlement-help">${esc(p('creditHelp'))}</p>
    ${lines.map(line=>`<label class="sales-allocation-row"><span><strong data-business-text>${esc(line.description)}</strong>
      <small>${esc(pass11Money(line.unitPrice,record.currency))} · ${num(Number(line.qty))}</small></span>
      <input type="number" inputmode="decimal" min="0" max="${Number(line.qty)}" step="0.0001" name="line-${line.id}"
        aria-label="${esc(t('appr.col.qty')+' '+line.description)}"></label>`).join('')}`,
    submit:async(values,key)=>{
      const result=await a.create('sales/credit-notes',{docNo,invoiceId:record.id,noteDate:values.get('date'),reason:values.get('reason'),
        lines:lines.flatMap(line=>Number(values.get('line-'+line.id))>0?[{orderLineId:line.id,qty:values.get('line-'+line.id)}]:[])},key);
      closeModal();toast(p('saved'),'ok');navigate('credit-note',{id:result.data.id});
    },
  });
}

function pass11Refund(note,onDone){
  const p=pass11Copy,day=pass11Date(),balance=(Number(note.totalAmount)-Number(note.settledAmount)).toFixed(2);
  pass11Form({title:p('refund'),action:p('refund'),icon:'coins',body:`
    <div class="sales-settlement-identity"><strong>${esc(note.docNo)}</strong><span>${esc(note.currency)}</span></div>
    <div class="fldrow c2">${pass11Method()}${pass11Field(p('reference'),'<input name="reference" maxlength="200" required>')}</div>
    <div class="fldrow c2">${pass11Field(pass11Copy('date'),`<input name="date" type="date" value="${day}" max="${day}" required>`)}
    ${pass11Field(t('appr.col.amount'),`<input name="amount" type="number" min="0.01" max="${balance}" value="${balance}" step="0.01" inputmode="decimal" required>`)}</div>`,
    submit:async(values,key)=>{
      await window.ErpSystemData.action('sales/credit-notes',note.id,'refund',{
        version:note.version,settlementDate:values.get('date'),amount:values.get('amount'),
        method:values.get('method'),reference:values.get('reference'),
      },key);
      closeModal();toast(p('saved'),'ok');await onDone?.();
    },
  });
}

async function pass11Statement(customerId,trigger){
  const p=pass11Copy,report=window.ErpSystemData.financeReports;
  const first=await report.customerStatement({customerId});
  if(trigger&&!trigger.isConnected) return;
  const data=first.data, type=row=>row.type==='invoice'?t('route.sales-invoice'):p(row.type);
  const value=amount=>pass11Money(amount,data.currency);
  const columns=[pass11Copy('date'),p('type'),p('number'),t('common.dueDate'),t('appr.col.amount'),p('netBalance')];
  const totals=[[p('openInvoices'),value(data.invoices)],[p('unapplied'),value(data.credits)],[p('netBalance'),value(data.balance)]];
  const details=[DB.company.name,`${data.customer.code} · ${data.customer.name}`,t('ar.asOf')+' '+dateValue(data.asOf),p('statementHelp')];
  const title=p('statement');
  appModal({title,icon:'receipt',width:740,mobileMode:'sheet',className:'sales-settlement-modal',
    body:`<div class="sales-settlement-identity"><strong data-business-text>${esc(data.customer.name)}</strong><span>${esc(dateValue(data.asOf))}</span></div>
    <p class="sales-settlement-help">${esc(p('statementHelp'))}</p>
    <div data-statement-items class="sales-allocation-list"></div>
    <div class="sales-settlement-totals">${totals.map(([label,total])=>`<div><span>${esc(label)}</span><strong>${esc(total)}</strong></div>`).join('')}</div>`,
    actions:btn(t('common.close'),{attrs:'onclick="closeModal()"'})
      +(pass11CanPost()?btn(p('record'),{icon:'receipt',cls:'soft',attrs:'data-statement-receipt'}):'')
      +btn(t('pnl.exportPdf'),{icon:'filepdf',cls:'primary',attrs:'data-statement-pdf'}),
  });
  const dialog=document.querySelector('#modalEl'),items=dialog.querySelector('[data-statement-items]');
  const show=page=>{
    if(!dialog.isConnected) return;
    if(!page.data.items.length&&!items.children.length){
      items.innerHTML=`<p class="muted">${esc(t('common.noRecords'))}</p>`;
    }
    for(const row of page.data.items){
      const entry=document.createElement('div');entry.className='sales-settlement-entry';
      entry.innerHTML=`<div><button class="btn soft">${esc(row.number)}</button>
        <small>${esc(type(row))} · ${esc(dateValue(row.date))}</small></div><b>${esc(value(row.outstanding))}</b>`;
      entry.querySelector('button').addEventListener('click',event=>{
        if(row.type==='receipt'){
          pass11Run(event.currentTarget,()=>pass11ViewReceipt(row.id,()=>pass11Statement(customerId)));return;
        }
        closeModal();
        if(row.type==='invoice') pass11OpenInvoice(row.number);else navigate('credit-note',{id:row.id});
      });
      items.append(entry);
    }
    if(page.meta.nextOffset==null) return;
    const next=document.createElement('button');next.className='btn soft';
    next.textContent=t('ar.next');
    next.addEventListener('click',()=>pass11Run(next,async()=>{
      const following=await report.customerStatement({customerId,offset:page.meta.nextOffset});
      next.remove();show(following);
    }));
    items.append(next);
  };
  show(first);
  dialog.querySelector('[data-statement-receipt]')?.addEventListener('click',event=>{
    pass11Run(event.currentTarget,()=>pass11Allocation({buyer:data.customer,onDone:()=>pass11Statement(customerId)}));
  });
  dialog.querySelector('[data-statement-pdf]').addEventListener('click',event=>{
    const button=event.currentTarget;
    pass11Run(button,async()=>{
      const items=first.data.items.slice();
      let offset=first.meta.nextOffset;
      while(offset!=null){
        const page=await report.customerStatement({customerId,offset});
        items.push(...page.data.items);offset=page.meta.nextOffset;
      }
      const rows=items.map(row=>[dateValue(row.date),type(row),row.number,row.dueDate?dateValue(row.dueDate):'—',value(row.original),value(row.outstanding)]);
      await downloadSalesDocument({title,details,columns,rows,totals},`statement-${data.customer.code}-${data.asOf}`,button);
    });
  });
}
