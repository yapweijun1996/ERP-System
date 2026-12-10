/* Warehouse cycle count register and counted-quantity entry. */
SCREENS['stock-counts']=async function(root,params={}){
  const route='stock-counts';
  const resource='inventory/adjustments';
  const adapter=window.ErpSystemData;
  const canCount=userHasAnyPermission(['inventory.adjust']);
  const canApprove=userHasAnyPermission(['inventory.approve']);
  const title=t('route.stock-counts');
  const quantity=inventoryQuantityFormatter();
  const amount=value=>formatCurrency(value,DB.company.currency);
  const [{data:warehouses},{data:bins},{data:products}]=await Promise.all([
    listAllPages('inventory/warehouses'),
    listAllPages('inventory/bins'),
    listAllPages('inventory/products'),
  ]);
  const warehouseById=new Map(warehouses.map(row=>[row.id,row]));
  const binById=new Map(bins.map(row=>[row.id,row]));
  const productById=new Map(products.map(row=>[row.id,row]));
  const statusKeys={posted:'inv.count.posted',pending_approval:'inv.count.pending',draft:'inv.count.draft'};
  const status=row=>t(statusKeys[row.status]||'inv.count.draft');
  const statusTone=row=>row.status==='posted'?'ok':row.status==='pending_approval'?'warn':'neutral';
  const binName=bin=>bin?.isSystem?t('inv.count.defaultBin'):(bin?.code||'—');
  const number=value=>quantity.format(Number(value));
  const countError=error=>{
    const code=error?.error?.code||error?.code;
    return code?.startsWith('stock_count_')?t('error.'+code):t('inv.count.failed');
  };

  function showError(node,message){
    node.textContent=message;
    node.hidden=!message;
  }

  async function editPolicy(event){
    const button=event.currentTarget;
    setActionBusy(button,true);
    try{
      const {data:[policy]}=await adapter.list('inventory/valuation-summary');
      if(!button.isConnected) return;
      const editor=MasterDataEditor.open({
        title:t('inv.count.policy'),icon:'settings',description:t('inv.count.policyHelp'),
        fields:[{key:'threshold',label:`${t('inv.count.threshold')} (${DB.company.currency})`,attributes:'inputmode="decimal"'}],
        values:{threshold:policy?.stockCountApprovalThreshold},
        saveLabel:t('platform.action.save'),
        onSave:async values=>{
          try{
            return await adapter.action('inventory/valuation-summary',1,'set-stock-count-threshold',{
              threshold:values.threshold||null,
            },crypto.randomUUID());
          }catch{
            editor.showErrors({},t('inv.count.policyError'));
            return false;
          }
        },
      });
    }catch{
      if(button.isConnected) toast(t('inv.count.policyError'),'danger');
    }finally{
      setActionBusy(button,false);
    }
  }

  function startCount(){
    const firstWarehouse=warehouses[0].id;
    const options=(rows,label)=>rows.map(row=>({value:String(row.id),label:label(row)}));
    const name=row=>`${row.sku||row.code} · ${row.name}`;
    const binOptions=id=>[{value:'',label:t('inv.count.allBins')},...options(
      bins.filter(bin=>bin.warehouseId===id&&bin.isActive),binName)];
    const editor=MasterDataEditor.open({
      title:t('inv.count.new'),icon:'count',description:t('inv.count.scope'),
      saveLabel:t('inv.count.start'),errorMessage:t('inv.count.emptyScope'),
      fields:[
        {key:'warehouseId',label:t('common.warehouse'),type:'select',options:options(warehouses,name),required:true},
        {key:'binId',label:t('inv.count.bin'),type:'select',options:binOptions(firstWarehouse)},
        {key:'productId',label:t('inv.col.item'),type:'select',options:[
          {value:'',label:t('inv.count.allProducts')},...options(products,name),
        ]},
        {key:'trackingId',label:t('inv.count.tracking'),type:'select'},
        {key:'adjustmentDate',label:t('common.date'),type:'date',required:true},
        {key:'reference',label:t('inv.count.note'),span:2,maxLength:250},
      ],
      values:{warehouseId:String(firstWarehouse),adjustmentDate:workingPeriodEndDate()},
      onSave:async values=>{
        try{
          const selected=productById.get(Number(values.productId));
          const identity=Number(values.trackingId)||null;
          return await adapter.create(resource,{
            kind:'count',docNo:`COUNT-${crypto.randomUUID().slice(0,8).toUpperCase()}`,
            warehouseId:Number(values.warehouseId),binId:Number(values.binId)||null,
            productId:Number(values.productId)||null,adjustmentDate:values.adjustmentDate,reference:values.reference,
            lotId:selected?.trackingType==='lot'?identity:null,
            serialId:selected?.trackingType==='serial'?identity:null,
          });
        }catch{
          editor.showErrors({},t('inv.count.emptyScope'));
          return false;
        }
      },
      onSaved:result=>navigate(route,{countId:result.data.id}),
    });
    const warehouse=editor.modal.querySelector('[data-master-editor-input="warehouseId"]');
    const bin=editor.modal.querySelector('[data-master-editor-input="binId"]');
    const item=editor.modal.querySelector('[data-master-editor-input="productId"]');
    const tracking=editor.modal.querySelector('[data-master-editor-input="trackingId"]');
    const trackingField=tracking.closest('[data-master-editor-field]');
    trackingField.hidden=true;
    let request=0;
    item.addEventListener('change',async()=>{
      const current=++request;
      const selected=productById.get(Number(item.value));
      const isSerial=selected?.trackingType==='serial';
      const tracked=isSerial||selected?.trackingType==='lot';
      trackingField.hidden=!tracked;
      tracking.disabled=Boolean(tracked);
      tracking.replaceChildren(new Option(t(tracked?'common.working':'inv.count.allTracking'),''));
      if(!tracked){
        tracking.removeAttribute('aria-busy');
        return;
      }
      tracking.setAttribute('aria-busy','true');
      try{
        const {data:identities}=await listAllPages(isSerial?'inventory/serials':'inventory/lots',{productId:selected.id});
        if(current!==request||!tracking.isConnected) return;
        tracking.replaceChildren(new Option(t('inv.count.allTracking'),''),...identities.map(row=>
          new Option(isSerial?row.serialNo:row.lotNo,String(row.id))));
      }catch{
        if(current===request&&tracking.isConnected){
          tracking.replaceChildren(new Option(t('inv.count.allTracking'),''));
          editor.showErrors({},t('inv.count.failed'));
        }
      }finally{
        if(current===request){
          tracking.disabled=false;
          tracking.removeAttribute('aria-busy');
        }
      }
    });
    warehouse.addEventListener('change',()=>{
      bin.replaceChildren(...binOptions(Number(warehouse.value)).map(row=>new Option(row.label,row.value)));
    });
  }

  if(!params.countId){
    const {data:rows}=await listAllPages(resource,{kind:'count'});
    transactionListPage(root,{
      module:'inventory',route,title,description:t('inv.count.description'),rows:rows.reverse(),
      rowId:row=>row.id,onOpen:row=>navigate(route,{countId:row.id}),
      primaryAction:canCount?{label:t('inv.count.new'),icon:'plus',onClick:startCount,disabled:!warehouses.length}:null,
      toolbarActions:userHasAnyPermission(['settings.manage'])?[{
        label:t('inv.count.policy'),icon:'settings',onClick:editPolicy,
      }]:[],
      filters:[['all',t('common.all')],['draft',t('inv.count.draft')],['pending_approval',t('inv.count.pending')],['posted',t('inv.count.posted')]],
      filterFn:(row,key)=>row.status===key,
      columns:[
        {label:t('inv.count.session'),sticky:true,render:row=>`<b class="docnum">${esc(row.docNo)}</b>`},
        {label:t('common.warehouse'),render:row=>esc(warehouseById.get(row.warehouseId)?.code||'—')},
        {label:t('inv.count.bin'),render:row=>esc(row.binId?binName(binById.get(row.binId)):t('inv.count.allBins'))},
        {label:t('common.date'),render:row=>esc(formatDate(row.adjustmentDate))},
        {label:t('col.status'),render:row=>cap(status(row),statusTone(row))},
      ],
      empty:{icon:'count',title:t('inv.count.empty')},
    });
    return;
  }

  const [{data:session},{data:lines}]=await Promise.all([
    adapter.get(resource,params.countId),
    listAllPages('inventory/adjustment-lines',{adjustmentId:params.countId}),
  ]);
  if(session.kind!=='count') return navigate(route);
  const warehouse=warehouseById.get(session.warehouseId);
  const editing=session.status==='draft'&&canCount;
  const pending=session.status==='pending_approval';
  const isRequester=Number(session.approvalRequestedByUserId)===Number(DB.user?.userId);
  const headings=['inv.col.item','inv.count.bin','inv.count.system','inv.count.counted','inv.count.difference','inv.col.unitcost','inv.col.value'];
  const itemLabel=line=>{
    const item=productById.get(line.productId);
    const tracking=line.trackingCode?`<small>${esc(t(line.serialId?'inv.transfer.serial':'inv.transfer.lot'))} · <span data-business-text>${esc(line.trackingCode)}</span></small>`:'';
    return `<b data-business-text>${esc(item?.name||'—')}</b><small data-business-text>${esc(item?.sku||'—')}</small>${tracking}`;
  };
  const presence=value=>t(Number(value)===1?'inv.count.present':'inv.count.missing');
  const entryField=(line,entry)=>{
    if(!entry) return line.countedQty==null?'—':line.serialId?esc(presence(line.countedQty)):number(line.countedQty);
    const label=esc([t('inv.count.counted'),productById.get(line.productId)?.sku,
      binName(binById.get(line.binId)),line.trackingCode].filter(Boolean).join(' · '));
    if(line.serialId){
      return `<select class="lineinput" data-count-line="${line.id}" aria-label="${label}" required>
        <option value="">${esc(t('inv.count.selectPresence'))}</option>
        ${[1,0].map(value=>`<option value="${value}"${line.countedQty!=null&&Number(line.countedQty)===value?' selected':''}>${esc(presence(value))}</option>`).join('')}
      </select>`;
    }
    return `<input class="lineinput" data-count-line="${line.id}" aria-label="${label}" type="number"
      inputmode="decimal" min="0" step="0.0001" required value="${esc(line.countedQty??'')}" />`;
  };
  const rowHtml=(line,entry)=>`<tr>
    <td class="l count-item">${itemLabel(line)}</td>
    <td class="l" data-label="${esc(t('inv.count.bin'))}">${esc(binName(binById.get(line.binId)))}</td>
    <td data-label="${esc(t('inv.count.system'))}">${number(line.systemQty)}</td>
    <td data-label="${esc(t('inv.count.counted'))}">${entryField(line,entry)}</td>
    ${entry?'':`<td data-label="${esc(t('inv.count.difference'))}">${number(line.varianceQty)}</td>
    <td data-label="${esc(t('inv.col.unitcost'))}">${esc(formatCurrency(line.unitCost,DB.company.currency,{maximumFractionDigits:4}))}</td>
    <td data-label="${esc(t('inv.col.value'))}"><b>${esc(amount(line.valueImpact))}</b></td>`}
  </tr>`;
  const table=(rows,entry)=>`<div class="count-table">
    <table class="lines"><thead><tr>${headings.slice(0,entry?4:7).map((key,index)=>
      `<th scope="col"${index<2?' class="l"':''}>${esc(t(key))}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row=>rowHtml(row,entry)).join('')}</tbody></table></div>`;

  root.innerHTML=modulePage({
    module:'inventory',route,title:session.docNo,
    crumb:[DB.company.name,{label:t('nav.inventory'),route:'stock-on-hand'},{label:title,route},{cur:session.docNo}],
    action:btn(t('common.back'),{icon:'chevL',cls:'soft',attrs:'data-count-back'}),
    body:`<section class="count-workspace" data-count-workspace>
      <div class="panel">
        <div class="panel-h"><h3>${esc(title)}</h3>${cap(status(session),statusTone(session))}</div>
        <div class="panel-body count-facts">
          <div><small>${esc(t('common.warehouse'))}</small><b data-business-text>${esc(warehouse?.name||'—')}</b></div>
          <div><small>${esc(t('inv.count.bin'))}</small><b>${esc(session.binId?binName(binById.get(session.binId)):t('inv.count.allBins'))}</b></div>
          <div><small>${esc(t('common.date'))}</small><b>${esc(formatDate(session.adjustmentDate))}</b></div>
          ${session.reference?`<div><small>${esc(t('inv.count.note'))}</small><b data-business-text>${esc(session.reference)}</b></div>`:''}
          ${session.approvalThreshold!=null?`<div><small>${esc(t('inv.count.threshold'))}</small><b class="tnum">${esc(amount(session.approvalThreshold))}</b></div>`:''}
        </div>
        ${pending?`<p class="count-instruction">${esc(t('inv.count.pendingHelp'))}</p>`:''}
      </div>
      <form data-count-form>
        <div class="panel">
          <div class="panel-h"><h3>${esc(t('inv.count.quantities'))}</h3><span class="tnum">${lines.length}</span></div>
          ${editing?`<p class="count-instruction">${esc(t('inv.count.enter'))}</p>`:''}
          <fieldset data-count-inputs>${table(lines,editing)}</fieldset>
        </div>
        <div class="count-action">
          <p role="alert" class="count-error" data-count-error hidden></p>
          ${editing?btn(t('inv.count.preview'),{icon:'check',cls:'primary',attrs:'type="submit" data-count-preview'}):''}
          ${pending&&canApprove&&!isRequester?btn(t('inv.count.review'),{icon:'check',cls:'primary',attrs:'type="button" data-count-review'}):''}
          ${pending&&canCount&&isRequester?btn(t('inv.count.reopen'),{icon:'edit',cls:'soft',attrs:'type="button" data-count-reopen'}):''}
          ${session.status==='posted'&&lines.some(line=>Number(line.valueImpact)!==0)
            ?btn(t('inv.count.valuation'),{icon:'chart',cls:'soft',attrs:'type="button" data-count-valuation'}):''}
        </div>
      </form>
    </section>`,
  });
  root.querySelector('[data-count-back]').addEventListener('click',()=>navigate(route));
  root.querySelector('[data-count-valuation]')?.addEventListener('click',()=>navigate('inv-valuation'));
  const form=root.querySelector('[data-count-form]');
  const errorNode=form.querySelector('[data-count-error]');
  const net=lines.reduce((sum,line)=>sum+Number(line.valueImpact),0);
  form.querySelector('[data-count-review]')?.addEventListener('click',()=>openDifference({
    lines,version:session.version,valueImpact:net,threshold:session.approvalThreshold,
  },'approve'));
  form.querySelector('[data-count-reopen]')?.addEventListener('click',async event=>{
    const button=event.currentTarget;
    setActionBusy(button,true);
    showError(errorNode,'');
    try{
      await adapter.action(resource,session.id,'reopen-count',{expectedVersion:session.version},crypto.randomUUID());
      if(form.isConnected) await navigate(route,{countId:session.id});
    }catch(error){
      showError(errorNode,countError(error));
    }finally{
      setActionBusy(button,false);
    }
  });
  if(!editing) return;
  const previewButton=form.querySelector('[data-count-preview]');
  const inputs=form.querySelector('[data-count-inputs]');
  let version=session.version;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(previewButton.disabled) return;
    showError(errorNode,'');
    setActionBusy(previewButton,true);
    inputs.disabled=true;
    try{
      const counts=[...inputs.querySelectorAll('[data-count-line]')].map(input=>({
        id:Number(input.dataset.countLine),countedQty:input.value,
      }));
      const {data:result}=await adapter.action(resource,session.id,'save-count',
        {expectedVersion:version,lines:counts},crypto.randomUUID());
      version=result.version;
      if(form.isConnected) openDifference(result,'post');
    }catch(error){
      showError(errorNode,countError(error));
    }finally{
      inputs.disabled=false;
      setActionBusy(previewButton,false);
    }
  });

  function openDifference(result,action){
    const approving=action==='approve';
    const changed=result.lines.filter(line=>Number(line.varianceQty)!==0);
    const titleKey=approving?'inv.count.review':'inv.count.preview';
    const actionKey=approving?'inv.count.approve':result.approvalRequired?'inv.count.submit':'inv.count.apply';
    appModal({
      icon:'adjust',title:t(titleKey),width:changed.length?760:480,mobileMode:'sheet',
      body:`<div class="count-preview" data-count-difference>
        <p>${esc(t(result.approvalRequired?'inv.count.submitHelp':'inv.count.postHint'))}</p>
        ${changed.length?table(changed,false):statePanel({title:t('inv.count.noDifference'),icon:'check'})}
        ${result.threshold!=null?`<div class="sumrow"><span>${esc(t('inv.count.threshold'))}</span><b class="tnum">${esc(amount(result.threshold))}</b></div>`:''}
        <div class="sumrow total"><span>${esc(t('inv.count.net'))}</span><b class="tnum">${esc(amount(result.valueImpact))}</b></div>
        <p data-count-post-error class="count-error" role="alert" hidden></p>
      </div>`,
      actions:btn(t('common.back'),{cls:'soft',attrs:'data-count-edit'})
        +btn(t(actionKey),{icon:'check',cls:'primary',attrs:'data-count-apply'}),
    });
    const modal=document.querySelector('#modalEl');
    modal.querySelector('[data-count-edit]').addEventListener('click',closeModal);
    modal.querySelector('[data-count-apply]').addEventListener('click',async event=>{
      const button=event.currentTarget;
      const problem=modal.querySelector('[data-count-post-error]');
      setActionBusy(button,true);
      showError(problem,'');
      try{
        const {data:posted}=await adapter.action(resource,session.id,action,{expectedVersion:result.version},
          `stock-count-${action}-${session.id}-v${result.version}`);
        if(modal.contains(button)) closeModal();
        if(form.isConnected) await navigate(route,{countId:session.id});
        toast(status(posted),'ok');
      }catch(error){
        showError(problem,countError(error));
      }finally{
        setActionBusy(button,false);
      }
    });
  }
};
