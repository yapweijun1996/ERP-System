/* Warehouse cycle count register and counted-quantity entry. */
SCREENS['stock-counts']=async function(root,params={}){
  const route='stock-counts';
  const resource='inventory/adjustments';
  const adapter=window.ErpSystemData;
  const canCount=userHasAnyPermission(['inventory.adjust']);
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
  const status=row=>t(row.status==='posted'?'inv.count.posted':'inv.count.draft');
  const binName=bin=>bin?.isSystem?t('inv.count.defaultBin'):(bin?.code||'—');
  const number=value=>quantity.format(Number(value));
  const countError=error=>{
    const code=error?.error?.code||error?.code;
    return code?.startsWith('stock_count_')?t('error.'+code):t('inv.count.failed');
  };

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
          {value:'',label:t('inv.count.allProducts')},...options(products.filter(item=>item.trackingType==='none'),name),
        ]},
        {key:'adjustmentDate',label:t('common.date'),type:'date',required:true},
        {key:'reference',label:t('inv.count.note'),span:2,maxLength:250},
      ],
      values:{warehouseId:String(firstWarehouse),adjustmentDate:workingPeriodEndDate()},
      onSave:async values=>{
        try{
          return await adapter.create(resource,{
            kind:'count',docNo:`COUNT-${crypto.randomUUID().slice(0,8).toUpperCase()}`,
            warehouseId:Number(values.warehouseId),binId:Number(values.binId)||null,
            productId:Number(values.productId)||null,adjustmentDate:values.adjustmentDate,reference:values.reference,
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
      filters:[['all',t('common.all')],['draft',t('inv.count.draft')],['posted',t('inv.count.posted')]],
      filterFn:(row,key)=>row.status===key,
      columns:[
        {label:t('inv.count.session'),sticky:true,render:row=>`<b class="docnum">${esc(row.docNo)}</b>`},
        {label:t('common.warehouse'),render:row=>esc(warehouseById.get(row.warehouseId)?.code||'—')},
        {label:t('inv.count.bin'),render:row=>esc(row.binId?binName(binById.get(row.binId)):t('inv.count.allBins'))},
        {label:t('common.date'),render:row=>esc(formatDate(row.adjustmentDate))},
        {label:t('col.status'),render:row=>cap(status(row),row.status==='posted'?'ok':'neutral')},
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
  const headings=['inv.col.item','inv.count.bin','inv.count.system','inv.count.counted','inv.count.difference','inv.col.unitcost','inv.col.value'];
  const itemLabel=line=>{
    const item=productById.get(line.productId);
    return `<b data-business-text>${esc(item?.name||'—')}</b><small data-business-text>${esc(item?.sku||'—')}</small>`;
  };
  const rowHtml=(line,entry)=>`<tr>
    <td class="l count-item">${itemLabel(line)}</td>
    <td class="l" data-label="${esc(t('inv.count.bin'))}">${esc(binName(binById.get(line.binId)))}</td>
    <td data-label="${esc(t('inv.count.system'))}">${number(line.systemQty)}</td>
    <td data-label="${esc(t('inv.count.counted'))}">${entry
      ?`<input class="lineinput" data-count-line="${line.id}" aria-label="${esc(t('inv.count.counted')+' · '+productById.get(line.productId)?.sku+' · '+binName(binById.get(line.binId)))}" type="number" inputmode="decimal" min="0" step="0.0001" required value="${esc(line.countedQty??'')}" />`
      :line.countedQty==null?'—':number(line.countedQty)}</td>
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
        <div class="panel-h"><h3>${esc(title)}</h3>${cap(status(session),session.status==='posted'?'ok':'neutral')}</div>
        <div class="panel-body count-facts">
          <div><small>${esc(t('common.warehouse'))}</small><b data-business-text>${esc(warehouse?.name||'—')}</b></div>
          <div><small>${esc(t('inv.count.bin'))}</small><b>${esc(session.binId?binName(binById.get(session.binId)):t('inv.count.allBins'))}</b></div>
          <div><small>${esc(t('common.date'))}</small><b>${esc(formatDate(session.adjustmentDate))}</b></div>
          ${session.reference?`<div><small>${esc(t('inv.count.note'))}</small><b data-business-text>${esc(session.reference)}</b></div>`:''}
        </div>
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
          ${session.status==='posted'&&lines.some(line=>Number(line.valueImpact)!==0)
            ?btn(t('inv.count.valuation'),{icon:'chart',cls:'soft',attrs:'type="button" data-count-valuation'}):''}
        </div>
      </form>
    </section>`,
  });
  root.querySelector('[data-count-back]').addEventListener('click',()=>navigate(route));
  root.querySelector('[data-count-valuation]')?.addEventListener('click',()=>navigate('inv-valuation'));
  if(!editing) return;
  const form=root.querySelector('[data-count-form]');
  const previewButton=form.querySelector('[data-count-preview]');
  const inputs=form.querySelector('[data-count-inputs]');
  const errorNode=form.querySelector('[data-count-error]');
  function showError(node,message){
    node.textContent=message;
    node.hidden=!message;
  }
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

      if(!form.isConnected) return;
      const changed=result.lines.filter(line=>Number(line.varianceQty)!==0);
      appModal({
        icon:'adjust',title:t('inv.count.preview'),width:760,mobileMode:'sheet',
        body:`<div class="count-preview" data-count-difference>
          <p>${esc(t('inv.count.postHint'))}</p>
          ${changed.length?table(changed,false):statePanel({title:t('inv.count.noDifference'),icon:'check'})}
          <div class="sumrow total"><span>${esc(t('inv.count.net'))}</span><b class="tnum">${esc(amount(result.valueImpact))}</b></div>
          <p data-count-post-error class="count-error" role="alert" hidden></p>
        </div>`,
        actions:btn(t('common.back'),{cls:'soft',attrs:'data-count-edit'})
          +btn(t('inv.count.apply'),{icon:'check',cls:'primary',attrs:'data-count-apply'}),
      });
      const modal=document.querySelector('#modalEl');
      modal.querySelector('[data-count-edit]').addEventListener('click',closeModal);
      modal.querySelector('[data-count-apply]').addEventListener('click',async applyEvent=>{
        const apply=applyEvent.currentTarget;
        const problem=modal.querySelector('[data-count-post-error]');
        setActionBusy(apply,true);
        showError(problem,'');
        try{
          await adapter.action(resource,session.id,'post',{expectedVersion:result.version},`stock-count-${session.id}-v${result.version}`);
          if(modal.isConnected) closeModal();
          if(form.isConnected) await navigate(route,{countId:session.id});
          toast(t('inv.count.posted'),'ok');
        }catch(error){
          showError(problem,countError(error));
        }finally{
          setActionBusy(apply,false);
        }
      });
    }catch(error){
      showError(errorNode,countError(error));
    }finally{
      inputs.disabled=false;
      setActionBusy(previewButton,false);
    }
  });
};
