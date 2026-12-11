(function(){
  const copy = (key, params) => t('homeDashboard.'+key,params);
  const periodKey = 'aria-home-report-period';
  const monthly = new Set(['revenue','cash','customers','products']);

  function monthAfter(month, offset){
    const [year, number] = month.split('-').map(Number);
    return new Date(Date.UTC(year,number-1+offset,1)).toISOString().slice(0,7);
  }
  function monthLabel(month, short=false){
    return formatDate(month+'-01', {month:short?'short':'long',...(short?{}:{year:'numeric'}),timeZone:'UTC'});
  }
  function periodLabel(period){
    return period.months===3 ? monthLabel(period.month)+' – '+monthLabel(monthAfter(period.month,2)) : monthLabel(period.month);
  }
  function liveDate(){
    return new Intl.DateTimeFormat('en-CA',{timeZone:DB.company.timeZone||'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  }
  function loadPeriod(asOf){
    const current = {month:asOf.slice(0,7),months:1};
    try{
      const saved = JSON.parse(localStorage.getItem(periodKey));
      if(/^\d{4}-(0[1-9]|1[0-2])$/.test(saved?.month) && [1,3].includes(saved?.months)) return saved;
    }catch{}
    return current;
  }
  function savePeriod(period){
    try{ localStorage.setItem(periodKey,JSON.stringify(period)); }catch{}
  }

  window.addEventListener('erp:workingperiodchange',event=>{
    savePeriod(event.detail);
    const selector = document.querySelector('.home-dashboard [data-home-period]');
    if(selector) void navigate('dashboard');
  });

  SCREENS.dashboard = function(root){
    const asOf = liveDate();
    let period = loadPeriod(asOf);
    const charts = window.DashboardCharts;
    const out = key => esc(copy(key));
    const currencyFormats = new Map();
    function amount(value,currency){
      if(!currencyFormats.has(currency)){
        currencyFormats.set(currency,new Intl.NumberFormat(getLocale(),{style:'currency',currency,currencyDisplay:'code'}));
      }
      // Intl accepts the decimal string directly, preserving cents for large balances.
      return currencyFormats.get(currency).format(value);
    }
    const placeholders = (label, type) => `<div class="home-skeleton ${type}" role="status" aria-label="${esc(copy('load')+' '+label)}"><span></span><span></span></div>`;
    const link = (route,params={}) => `href="#${route}" data-home-route="${route}" data-home-params="${esc(JSON.stringify(params))}"`;
    const icon = name => `<span aria-hidden="true">${ic(name)}</span>`;
    const can = (route, permission) => routeAllowed(route) && (!permission || userHasAnyPermission(permission));
    const visible = panel => DB.user.homeWidgets?.includes(panel.id) && can(panel.route,panel.permission);
    const panels = [];
    const kpi = (id, title, route, glyph, read, hint=()=>'', params={}) => ({
      id,title,route,kind:'metric',
      render:({data,currency}) => `<a class="home-metric-link" ${link(route,params)}>
        <div class="home-metric-heading">${icon(glyph)}<span>${out(title)}</span>${icon('arrowR')}</div>
        <strong data-i18n-format>${esc(read(data,currency))}</strong>
        <small>${esc(hint(data,currency))}</small>
      </a>`,
    });
    const metricValue = (data,currency) => amount(data,currency);
    const currencyBasis = (_data,currency) => copy('foreign',{currency});
    const metrics = [
      kpi('revenue','revenue','sales-home','chart',(data,currency)=>amount(data.selected,currency),
        (data,currency)=>copy('previous',{amount:amount(data.previous,currency)})),
      kpi('orders','orders','sales-orders','bag',metricValue,currencyBasis),
      kpi('quotations','quotations','quotations','receipt',metricValue,currencyBasis),
      kpi('receivables','receivables','ar-aging','receipt',(data,currency)=>amount(data.totals.total,currency),
        (data,currency)=>copy('overdueValue',{amount:amount(data.totals.overdue,currency)})),
      kpi('payables','payables','supplier-invoices','cart',metricValue,()=>copy('payablesBasis')),
      kpi('cash','cash','account-ledger','coins',metricValue,()=>copy('periodEnd'),{code:'1000'}),
      kpi('valuation','valuation','inv-valuation','warehouse',(data,currency)=>amount(data.inventoryValue,currency),
        (data,currency)=>copy('reconcile',{amount:amount(data.difference,currency)})),
      kpi('replenishment','replenishment','replenishment','box',data=>formatNumber(data.count),()=>copy('positions')),
    ].filter(visible);
    const plot = (id,title,route,read,basis=()=>'',kind='chart') => ({
      id,title,route,kind,
      render:report => {
        const rows = read(report.data).map(row=>({...row,business:['customers','products','valuation'].includes(id)}));
        const format = value=>amount(value,report.currency);
        const content = !rows.length ? `<p class="home-chart-empty">${out('noData')}</p>`
          : kind==='trend' ? charts.trend(rows,format,monthLabel,month=>monthLabel(month,true),
            value=>formatNumber(value,{notation:'compact',maximumFractionDigits:1}),copy(title),copy('previousPoint'),copy('nextPoint'))
          : charts.bars(rows,format,id==='valuation'?'teal':'blue');
        return `${content}${id==='valuation'&&report.data.more?`<p class="home-chart-note">${out('warehouseLimit')}</p>`:''}`;
      },
      basis,
      wire:(node,report)=>charts.wire(node,read(report.data),value=>amount(value,report.currency),monthLabel),
    });
    const visibleCharts = [
      plot('revenue','trend','sales-home',data=>data.trend,()=>copy('trendBasis')+' · '+copy('salesLedger'),'trend'),
      plot('receivables','aging','ar-aging',data=>['notDue','days1To30','days31To60','days61To90','days90Plus']
        .map((key,index)=>({name:copy(key),value:data.totals[key],tone:index===0?'blue':'violet'}))),
      plot('customers','customers','report-sales-customer',data=>data,()=>copy('foreign',{currency:DB.company.currency})),
      plot('products','products','sales-invoices',data=>data,()=>copy('foreign',{currency:DB.company.currency})),
      plot('valuation','warehouses','inv-valuation',data=>data.warehouses),
    ].filter(visible);

    const actionItems = (title,glyph,tone,records,source) => records.map(row=>{
      const {route,params,primary,secondary} = source(row);
      const content = `<span class="home-action-icon ${tone}">${icon(glyph)}</span>
        <span class="home-action-text"><b>${out(title)}</b><small data-business-text>${esc(primary)}</small></span>
        ${secondary?`<span class="home-action-detail" data-i18n-format>${esc(secondary)}</span>`:''}
        ${icon('arrowR')}`;
      return can(route) ? `<a class="home-action" ${link(route,params)}>${content}</a>` : '';
    }).join('');
    const attention = [
      {
        id:'receivables',title:'overdue',route:'ar-aging',
        render:({data,currency})=>actionItems('overdue','receipt','urgent',data.overdue,row=>({
          route:can('sales-invoice')?'sales-invoice':'ar-aging',params:{no:row.number},
          primary:row.number,secondary:amount(row.value,currency),
        })),
      },
      {
        id:'salesApprovals',title:'salesApprovals',route:'so-approvals',permission:'sales.read',
        render:({data})=>actionItems('salesApprovals','flow','notice',data,row=>({
          route:'so-approvals',params:{orderId:row.id},primary:row.number,
        })),
      },
      {
        id:'purchaseApprovals',title:'purchaseApprovals',route:'po-approvals',permission:'purchasing.read',
        render:({data})=>actionItems('purchaseApprovals','flow','notice',data,row=>({
          route:'po-approval',params:{purchaseOrderId:row.id},primary:row.number,
        })),
      },
      {
        id:'stockApprovals',title:'stockApprovals',route:'stock-counts',
        render:({data})=>actionItems('stockApprovals','checkc','notice',data,row=>({
          route:'stock-counts',params:{countId:row.id},primary:row.number,
        })),
      },
      {
        id:'matching',title:'matching',route:'supplier-invoices',
        render:({data})=>actionItems('matching','flow','urgent',data,row=>({
          route:'purchase-orders',params:{orderNo:row.number},primary:row.invoiceNumber||row.number,secondary:copy('matchingHelp'),
        })),
      },
      {
        id:'replenishment',title:'reorder',route:'replenishment',
        render:({data})=>actionItems('reorder','box','notice',data.rows,row=>({
          route:'replenishment',params:{ruleId:row.id},primary:row.name+' · '+row.code,
          secondary:copy('reorderQuantity',{quantity:formatNumber(row.quantity)}),
        })),
      },
      {
        id:'journals',title:'journals',route:'journal-entry',
        render:({data})=>actionItems('journals','error','urgent',data.glIssues?[data]:[],row=>({
          route:'journal-entry',params:{no:row.firstGlIssue},primary:row.firstGlIssue,secondary:formatNumber(row.glIssues),
        })),
      },
    ].filter(visible);

    function panelHtml(panel, kind=panel.kind){
      const heading = kind==='metric' ? `<span class="home-skeleton-title">${out(panel.title)}</span>`
        : kind==='action' ? '' : `<div class="home-panel-heading"><div><h2>${out(panel.title)}</h2>
          ${panel.basis()?`<p>${esc(panel.basis())}</p>`:''}</div>
          <a class="home-icon-link" ${link(panel.route)} aria-label="${esc(t('common.open')+' '+copy(panel.title))}">${icon('arrowR')}</a></div>`;
      const index = panels.push({...panel,kind})-1;
      return `<div class="home-panel home-${kind}-panel${kind==='chart'&&['customers','products','valuation'].includes(panel.id)?' home-rank-panel':''}"
        data-home-panel="${index}" data-home-widget="${panel.title}" data-state="loading">
          ${heading}<div data-home-body>${placeholders(copy(panel.title),kind)}</div></div>`;
    }
    const showPeriod = metrics.some(panel=>monthly.has(panel.id));
    const monthOptions = Array.from({length:36},(_,index)=>({month:monthAfter(asOf.slice(0,7),-index),months:1}));
    if(!monthOptions.some(option=>option.month===period.month&&option.months===period.months)) monthOptions.unshift(period);
    const optionValue = option => option.month+'|'+option.months;
    const periodControl = `<label class="home-period"><span>${out('period')}</span>
      <select data-home-period>${monthOptions.map(option=>`<option data-i18n-format value="${optionValue(option)}"${optionValue(option)===optionValue(period)?' selected':''}>${esc(periodLabel(option))}</option>`).join('')}</select></label>`;
    root.innerHTML = `<div class="content full"><section class="master"><div class="scrollarea home-scroll">
      <div class="home-dashboard" data-home-dashboard>
        <header class="home-header">
          <div><div class="home-company" data-business-text>${esc(DB.company.name)}</div>
          <h1>${out('title')}</h1>
          <p>${esc(copy('live',{date:formatDate(asOf)}))}</p></div>${showPeriod?periodControl:''}
        </header>
        ${metrics.length?`<section aria-label="${out('figures')}" class="home-kpi-grid">${metrics.map(panel=>panelHtml(panel)).join('')}</section>`:''}
        ${visibleCharts.length?`<div class="home-chart-grid">${visibleCharts.map(panel=>panelHtml(panel)).join('')}</div>`:''}
        ${attention.length?`<section class="home-attention" data-dashboard-attention>
          <h2>${out('attention')}</h2>
          <div class="home-attention-grid">${attention.map(panel=>panelHtml(panel,'action')).join('')}</div>
          <p class="home-attention-empty" hidden data-home-attention-empty>${out('cleared')}</p>
        </section>`:''}
        ${panels.length?'':`<p class="home-limited">${out('limited')}</p>`}
      </div></div></section></div>`;
    const dashboard = root.querySelector('[data-home-dashboard]');
    const nodes = [...dashboard.querySelectorAll('[data-home-panel]')];
    const requests = new Map();
    const attentionEmpty = dashboard.querySelector('[data-home-attention-empty]');

    function updateAttention(){
      if(!attentionEmpty) return;
      const actions = nodes.filter((node,index)=>panels[index].kind==='action');
      attentionEmpty.hidden = !actions.every(node=>node.dataset.state==='empty');
    }

    function request(id){
      const existing = requests.get(id);
      if(existing) return existing;
      const pending = Promise.resolve().then(()=>window.ErpSystemData.dashboardWidget(id,period));
      requests.set(id,pending);
      return pending;
    }

    async function load(index){
      const node = nodes[index];
      const panel = panels[index];
      const body = node.querySelector('[data-home-body]');
      node.dataset.state = 'loading';
      body.innerHTML = placeholders(copy(panel.title),panel.kind);
      updateAttention();
      const pending = request(panel.id);
      try{
        const report = await pending;
        if(!dashboard.isConnected || requests.get(panel.id)!==pending) return;
        body.innerHTML = panel.render(report);
        panel.wire?.(body,report);
        node.dataset.state = body.innerHTML ? 'ready' : 'empty';
      }catch(error){
        if(!dashboard.isConnected || requests.get(panel.id)!==pending) return;
        if(error?.status===403){
          node.dataset.state = 'empty';
        }else{
          node.dataset.state = 'error';
          const message=error?.code==='UNSUPPORTED_RECEIVABLE_CURRENCY'?'arCurrency':'error';
          body.innerHTML = `<div class="home-widget-error" role="status"><span>${out(panel.title)} · ${out(message)}</span>
            <button type="button" data-home-retry="${index}">${out('retry')}</button></div>`;
        }
      }
      updateAttention();
    }

    dashboard.addEventListener('click',event=>{
      const anchor = event.target.closest('[data-home-route]');
      if(anchor && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey){
        event.preventDefault();
        void navigate(anchor.dataset.homeRoute,JSON.parse(anchor.dataset.homeParams));
      }
      const retry = event.target.closest('[data-home-retry]');
      if(retry){
        const panel = panels[Number(retry.dataset.homeRetry)];
        requests.delete(panel.id);
        panels.forEach((peer,index)=>{ if(peer.id===panel.id) void load(index); });
      }
    });
    dashboard.querySelector('[data-home-period]')?.addEventListener('change',event=>{
      const [month,months] = event.target.value.split('|');
      period = {month,months:Number(months)};
      savePeriod(period);
      for(const id of monthly) requests.delete(id);
      panels.forEach((panel,index)=>{ if(monthly.has(panel.id)) void load(index); });
    });
    panels.forEach((_panel,index)=>{ void load(index); });
  };
})();
