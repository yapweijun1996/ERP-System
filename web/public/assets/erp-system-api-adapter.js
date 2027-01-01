/* ============================================================
   ERP-System API adapter — TASK-019 (seam) + TASK-026 (real render)
   + TASK-024 (session auth)

   Runs only when VITE_DATA_MODE=api (see index.html's erpDataMode()).
   Talks to the production API (TASK-011/024, src/server.ts) over HTTP
   instead of booting PGlite in the browser.

   State machine (see `state.mode`):
     'api-unavailable' — GET /health failed or didn't return JSON. app.js
                          shows the "waiting for API" screen. Nothing else
                          is tried (there is no point checking auth against
                          an unreachable server).
     'api-reachable'   — health OK, but we don't yet know if this browser
                          has a valid session (dashboard needs one — this
                          is the fix for a real chicken-and-egg bug: the
                          adapter used to try loading the dashboard before
                          knowing whether a session existed, so a genuinely
                          reachable-but-logged-out server looked identical
                          to an unreachable one). app.js's boot() calls
                          isSignedIn()/needsSetup() from here.
     'api'              — health OK AND the dashboard has been loaded for
                          an authenticated session. DB.* is populated.

   Writes for stock/money (confirmOrder) still reject with a clear "not
   available yet" error. One-time production setup is available only while the
   database is empty. switchCompany DOES work through the
   authenticated session action, authorized server-side against this user's user_company
   rows, and so does the TASK-024 auth flow (login/logout/needsSetup/
   isSignedIn) — real session cookies, not a local flag.

   window.ErpSystemData is the formal adapter. window.ErpSystemDemo remains
   a temporary compatibility alias while existing screens migrate.
   ============================================================ */
(function erpSystemApiAdapter(){
  /* The API adapter is loaded beside the legacy data scripts. In some PWA
     navigation paths the deferred/module scripts can reach this file before
     the classic data-core script has created DB. Do not silently fall through
     to the demo shell; defer initialization until the document lifecycle has
     completed and the shared DB contract exists. */
  if (typeof DB === 'undefined') {
    window.addEventListener('DOMContentLoaded', erpSystemApiAdapter, { once: true });
    return;
  }
  if (typeof window.erpDataMode === 'function' && window.erpDataMode() !== 'api') return;

  var API_BASE = window.__ERP_API_BASE__ || '/api';
  var HEALTH_URL = API_BASE.replace(/\/api\/?$/, '') + '/health';
  var SCOPE = { companyFn: null }; // masterFn is never client-held — it comes from the session, server-side, on every request
  var state = { mode: 'api-unavailable', session: null, authorizationRefreshPending: false };

  function currentAuthorizationVersion(){
    var value=state.session&&state.session.capabilities
      &&state.session.capabilities.authorizationVersion;
    var version=Number(value);
    return Number.isSafeInteger(version)&&version>0?version:null;
  }

  async function apiFetch(url,options){
    options=options||{};
    var headers=Object.assign({},options.headers||{});
    if(state.session?.pomeloGroupOwner&&options.method&&options.method!=='GET'){
      headers['X-ERP-Expected-Company']=SCOPE.companyFn;
    }
    var authorizationVersion=currentAuthorizationVersion();
    if(authorizationVersion!=null&&!headers['X-ERP-Authorization-Version']){
      headers['X-ERP-Authorization-Version']=String(authorizationVersion);
    }
    var response=await fetch(url,Object.assign({},options,{
      cache:'no-store',credentials:'same-origin',headers:headers,
      signal:options.signal,
    }));
    if(response.status===409&&!state.authorizationRefreshPending){
      var staleBody=await jsonBody(response.clone());
      if(staleBody&&staleBody.error&&staleBody.error.code==='authorization_state_stale'){
        state.authorizationRefreshPending=true;
        await fetchSession();
        /* Do not replay a rejected write. Reloading rebuilds synchronous
           navigation/module caches from the recovered session snapshot. */
        window.location.reload();
      }
    }
    return response;
  }

  function notAvailable(action){
    return Promise.reject(new Error(
      'Production API is not available yet (' + action + '). ' +
      'The TASK-011 API server has no write endpoints for stock/money yet — see docs/STATUS.md.'));
  }

  async function checkHealth(){
    /* res.ok alone is not enough: a static host / dev-preview server's SPA
       fallback returns 200 + index.html for ANY unmatched path (including
       /health when no real API exists), which would look "reachable". Require
       an actual JSON body too. */
    try {
      var res = await fetch(HEALTH_URL, { method: 'GET', cache: 'no-store' });
      if (!res || !res.ok) return false;
      var ct = res.headers.get('content-type') || '';
      if (ct.indexOf('json') === -1) return false;
      await res.json();
      return true;
    } catch {
      return false;
    }
  }

  async function jsonBody(res){
    try { return await res.json(); } catch { return null; }
  }

  function cookieValue(name){
    var prefix=name+'=';
    var parts=document.cookie ? document.cookie.split(';') : [];
    for(var i=0;i<parts.length;i++){
      var part=parts[i].trim();
      if(part.indexOf(prefix)===0) return decodeURIComponent(part.slice(prefix.length));
    }
    return '';
  }
  function mutationCsrfHeaders(headers){
    var result=Object.assign({},headers||{});
    var platformCsrf=cookieValue('erp_platform_csrf');
    if(platformCsrf) result['X-Platform-CSRF-Token']=platformCsrf;
    else{
      var tenantCsrf=cookieValue('erp_csrf');
      if(tenantCsrf) result['X-CSRF-Token']=tenantCsrf;
    }
    return result;
  }

  var RESOURCE_MODULES = {
    products:'inventory',warehouses:'inventory',
    'stock-levels':'inventory','stock-movements':'inventory',
    orders:'sales',invoices:'sales',
    accounts:'finance','gl-entries':'finance','journals':'finance',
    suppliers:'purchasing','purchase-orders':'purchasing','purchase-order-lines':'purchasing',
    'goods-receipts':'purchasing','supplier-invoices':'purchasing',
    opportunities:'crm',customers:'crm',
  };
  function resourcePath(resource){
    var key=String(resource||'').replace(/^\/+|\/+$/g,'').replace(/^api\//,'');
    if(key.indexOf('/')!==-1) return key;
    var moduleId=RESOURCE_MODULES[key];
    if(!moduleId) throw new Error('Unsupported ERP resource: '+key);
    return moduleId+'/'+key;
  }
  function queryString(query){
    var p=new URLSearchParams();
    Object.keys(query||{}).forEach(function(key){
      var value=query[key];
      if(value==null||value==='') return;
      if(Array.isArray(value)) value.forEach(function(v){ p.append(key,String(v)); });
      else p.set(key,String(value));
    });
    var text=p.toString();
    return text?'?'+text:'';
  }
  async function apiRequest(path,options){
    options=options||{};
    var headers=Object.assign({},options.headers||{});
    var method=(options.method||'GET').toUpperCase();
    if(options.body!=null&&!headers['Content-Type']) headers['Content-Type']='application/json';
    if(method!=='GET'&&method!=='HEAD'&&method!=='OPTIONS'
      &&!headers['X-CSRF-Token']&&!headers['X-Platform-CSRF-Token']){
      headers=mutationCsrfHeaders(headers);
    }
    var res=await apiFetch(API_BASE+'/'+path.replace(/^\/+/,''),{
      method:method,
      headers:headers,
      body:options.body==null?undefined:JSON.stringify(options.body),
      signal:options.signal,
    });
    var body=await jsonBody(res);
    if(!res.ok){
      var detail=body&&body.error;
      var error=new Error(
        (detail&&detail.message)||
        (body&&body.message)||
        ('ERP API request failed (HTTP '+res.status+').'));
      error.code=(detail&&detail.code)||(body&&body.error)||'http_'+res.status;
      error.params=(detail&&detail.params)||null;
      error.fieldErrors=(detail&&detail.fieldErrors)||null;
      error.requestId=(detail&&detail.requestId)||res.headers.get('x-request-id')||null;
      error.status=res.status;
      throw error;
    }
    if(body&&Object.prototype.hasOwnProperty.call(body,'data')) return body;
    return {data:body,meta:{}};
  }
  function list(resource,query){
    return apiRequest(resourcePath(resource)+queryString(query));
  }
  function get(resource,id){
    return apiRequest(resourcePath(resource)+'/'+encodeURIComponent(id));
  }
  function employeeHistory(id,query){
    var suffix=queryString(query||{});
    return apiRequest('hr/employees/'+encodeURIComponent(id)+'/history'+suffix);
  }
  function getSalesEnquiryAggregate(id){
    return apiRequest('sales/enquiries/'+encodeURIComponent(id)+'/aggregate');
  }
  function create(resource,payload,idempotencyKey){
    var headers={};
    if(idempotencyKey) headers['Idempotency-Key']=idempotencyKey;
    return apiRequest(resourcePath(resource),{method:'POST',headers:headers,body:payload});
  }
  function update(resource,id,payload,version){
    var headers={};
    if(version!=null) headers['If-Match']='"'+String(version).replace(/"/g,'')+'"';
    return apiRequest(resourcePath(resource)+'/'+encodeURIComponent(id),{
      method:'PATCH',headers:headers,body:Object.assign({},payload||{}),
    });
  }
  function action(resource,id,name,payload,idempotencyKey){
    var headers={};
    if(idempotencyKey) headers['Idempotency-Key']=idempotencyKey;
    return apiRequest(resourcePath(resource)+'/'+encodeURIComponent(id)+'/actions/'+encodeURIComponent(name),{
      method:'POST',headers:headers,body:payload||{},
    });
  }
  function productCases(query){
    return apiRequest('product-cases'+queryString(query||{}));
  }
  function productCase(id){
    return apiRequest('product-cases/'+encodeURIComponent(id));
  }
  function transitionProductCase(id,payload){
    return apiRequest('product-cases/'+encodeURIComponent(id)+'/transitions',{
      method:'POST',body:payload,
    });
  }
  function productCaseCommand(id,command,payload){
    return apiRequest('product-cases/'+encodeURIComponent(id)+'/'+command,{
      method:'POST',body:payload,
    });
  }
  var financeReports={
    arAgingOptions:function(){
      return apiRequest('finance/reports/ar-aging/options');
    },
    customerStatement:function(query){
      return apiRequest('finance/reports/ar-aging/statement'+queryString(query));
    },
    arAging:function(query){
      return apiRequest('finance/reports/ar-aging'+queryString(query));
    },
    options:function(){
      return apiRequest('finance/reports/profit-loss/options');
    },
    profitLoss:function(query){
      return apiRequest('finance/reports/profit-loss'+queryString(query));
    },
    listBudgets:function(fiscalYear){
      return apiRequest('finance/budgets'+queryString({fiscalYear:fiscalYear}));
    },
    budgetLines:function(id){
      return apiRequest('finance/budgets/'+encodeURIComponent(id)+'/lines');
    },
    createBudget:function(payload){
      return apiRequest('finance/budgets',{method:'POST',body:payload||{}});
    },
    budgetAction:function(id,name,payload,idempotencyKey){
      return apiRequest('finance/budgets/'+encodeURIComponent(id)+'/actions/'+encodeURIComponent(name),{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    exportProfitLoss:function(payload,idempotencyKey){
      return apiRequest('finance/reports/profit-loss/actions/export',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    reportJob:function(id){
      return apiRequest('reporting/jobs/'+encodeURIComponent(id));
    },
    artifactUrl:function(id){
      return API_BASE+'/reporting/artifacts/'+encodeURIComponent(id)+'/download';
    },
  };
  var my={
    context:function(){ return apiRequest('my/context'); },
    leaveRequests:function(){ return apiRequest('my/leave-requests'); },
    leaveApplication:function(id){
      return apiRequest('my/leave-requests/'+encodeURIComponent(id));
    },
    createLeaveDraft:function(payload,idempotencyKey){
      return apiRequest('my/leave-requests',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    leaveAction:function(id,name,payload,idempotencyKey){
      return apiRequest('my/leave-requests/'+encodeURIComponent(id)+'/actions/'+encodeURIComponent(name),{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    claims:function(){ return apiRequest('my/claims'); },
    claim:function(id){ return apiRequest('my/claims/'+encodeURIComponent(id)); },
    payoutProfile:function(){ return apiRequest('my/payout-profile'); },
    savePayoutProfile:function(payload,idempotencyKey){
      return apiRequest('my/payout-profile',{
        method:'PUT',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    revealPayoutProfile:function(purpose){
      return apiRequest('my/payout-profile/actions/reveal',{
        method:'POST',body:{purpose:purpose},
      });
    },
    payoutProfiles:function(){ return apiRequest('payout-profiles'); },
    verifyPayoutProfile:function(employeeId,expectedVersion,reason,idempotencyKey){
      return apiRequest('payout-profiles/'+encodeURIComponent(employeeId)+'/actions/verify',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:{expectedVersion:expectedVersion,reason:reason},
      });
    },
    revealEmployeePayoutProfile:function(employeeId,purpose){
      return apiRequest('payout-profiles/'+encodeURIComponent(employeeId)+'/actions/reveal',{
        method:'POST',body:{purpose:purpose},
      });
    },
    reimbursementCandidates:function(currency){
      return apiRequest('reimbursement-batches/candidates?currency='+
        encodeURIComponent(currency||''));
    },
    reimbursementBatches:function(){ return apiRequest('reimbursement-batches'); },
    createReimbursementBatch:function(payload,idempotencyKey){
      return apiRequest('reimbursement-batches',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    replaceReimbursementBatchLines:function(batchId,expectedVersion,postingIds,idempotencyKey){
      return apiRequest('reimbursement-batches/'+encodeURIComponent(batchId)+'/lines',{
        method:'PUT',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:{expectedVersion:expectedVersion,postingIds:postingIds||[]},
      });
    },
    releaseReimbursementBatch:function(batchId,expectedVersion,reason,idempotencyKey){
      return apiRequest('reimbursement-batches/'+encodeURIComponent(batchId)+'/actions/release',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:{expectedVersion:expectedVersion,reason:reason},
      });
    },
    reimbursementPaymentEvidence:function(){
      return apiRequest('reimbursement-payments/evidence');
    },
    configureReimbursementBankTemplate:function(payload,idempotencyKey){
      return apiRequest('reimbursement-payments/templates/versions',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    generateReimbursementBankExport:function(payload,idempotencyKey){
      return apiRequest('reimbursement-payments/exports',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    downloadReimbursementBankExport:async function(exportId,accessKey,purpose){
      var response=await apiFetch(API_BASE+'/reimbursement-payments/exports/'+
        encodeURIComponent(exportId)+'/actions/download',{
          method:'POST',
          credentials:'same-origin',
          headers:mutationCsrfHeaders({'Content-Type':'application/json'}),
          body:JSON.stringify({accessKey:accessKey,purpose:purpose}),
        });
      if(!response.ok){
        var failure=await jsonBody(response);
        throw new Error(
          failure&&failure.error&&failure.error.message||
          'Bank artifact download failed (HTTP '+response.status+').');
      }
      return {data:{
        content:await response.text(),
        contentSha256:response.headers.get('x-content-sha256'),
        contentDisposition:response.headers.get('content-disposition'),
      },meta:{sensitiveAccess:'audited',cacheControl:'no-store'}};
    },
    importReimbursementBankResults:function(payload,idempotencyKey){
      return apiRequest('reimbursement-payments/result-imports',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    createTaxEvidenceSnapshot:function(payload,idempotencyKey){
      return apiRequest('tax-evidence/snapshots',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    createTaxEvidenceJob:function(payload,idempotencyKey){
      return apiRequest('tax-evidence/jobs',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    taxEvidenceJob:function(jobId){
      return apiRequest('tax-evidence/jobs/'+encodeURIComponent(jobId));
    },
    documentProcessingPolicy:function(){
      return apiRequest('integration/document-processing-policy');
    },
    updateDocumentProcessingPolicy:function(payload,idempotencyKey){
      return apiRequest('integration/document-processing-policy/actions/update',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    documentGovernance:function(documentId){
      return apiRequest('documents/'+encodeURIComponent(documentId)+'/governance');
    },
    setDocumentPaperCustody:function(documentId,payload,idempotencyKey){
      return apiRequest('documents/'+encodeURIComponent(documentId)+'/actions/set-paper-custody',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    configureTaxEvidenceRetention:function(payload,idempotencyKey){
      return apiRequest('tax-evidence/retention-policies',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    sealTaxEvidencePack:function(payload,idempotencyKey){
      return apiRequest('tax-evidence/packs/seal',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    taxEvidencePack:function(packId){
      return apiRequest('tax-evidence/packs/'+encodeURIComponent(packId));
    },
    taxEvidencePackLegalHold:function(packId,payload,idempotencyKey){
      return apiRequest('tax-evidence/packs/'+encodeURIComponent(packId)+'/legal-holds',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    accessTaxEvidenceArtifact:async function(artifactId,payload){
      payload=payload||{};
      var response=await apiFetch(API_BASE+'/tax-evidence/artifacts/'+
        encodeURIComponent(artifactId)+'/actions/access',{
          method:'POST',
          credentials:'same-origin',
          headers:mutationCsrfHeaders({'Content-Type':'application/json'}),
          body:JSON.stringify(payload),
        });
      if(!response.ok){
        var failure=await jsonBody(response);
        throw new Error(
          failure&&failure.error&&failure.error.message||
          'Tax evidence artifact access failed (HTTP '+response.status+').');
      }
      return {data:{
        content:await response.arrayBuffer(),
        mimeType:response.headers.get('content-type'),
        sha256:response.headers.get('x-checksum-sha256'),
        contentDisposition:response.headers.get('content-disposition'),
      },meta:{sensitiveAccess:'audited',cacheControl:'no-store'}};
    },
    expenseApprovals:function(){ return apiRequest('expense-approvals'); },
    expenseApprovalAction:function(id,decision,reason,idempotencyKey){
      return apiRequest('expense-approvals/'+encodeURIComponent(id)+'/actions/decide',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:{decision:decision,reason:reason||null},
      });
    },
    expenseDuplicateOverride:function(assessmentId,reason){
      return apiRequest('expense-approvals/assessments/'+encodeURIComponent(assessmentId)+'/actions/override-duplicate',{
        method:'POST',body:{reason:reason},
      });
    },
    receipts:function(){ return apiRequest('my/receipts'); },
    uploadReceipt:async function(draft){
      var res=await apiFetch(API_BASE+'/my/receipts/actions/upload',{
        method:'POST',
        credentials:'same-origin',
        headers:mutationCsrfHeaders({
          'Content-Type':String(draft.type||'application/octet-stream'),
          'X-ERP-File-Name':encodeURIComponent(String(draft.name||'')),
          'X-ERP-Draft-Id':String(draft.id||''),
          'X-ERP-Auto-Submit-Authorized':draft.autoSubmitAuthorized?'true':'false',
          'Idempotency-Key':String(draft.id||''),
        }),
        body:draft.blob,
      });
      var body=await jsonBody(res);
      if(!res.ok){
        var detail=body&&body.error;
        var error=new Error((detail&&detail.message)||('Receipt upload failed (HTTP '+res.status+').'));
        error.code=(detail&&detail.code)||'receipt_upload_failed';
        error.status=res.status;
        throw error;
      }
      return body;
    },
    deleteStoredReceipt:function(id){
      return apiRequest('documents/'+encodeURIComponent(id)+'/actions/delete-draft',{
        method:'POST',
        body:{},
      });
    },
    voidStoredReceipt:function(item,reason){
      return apiRequest('documents/'+encodeURIComponent(item.id)+'/actions/void',{
        method:'POST',
        headers:{'Idempotency-Key':crypto.randomUUID()},
        body:{expectedVersion:Number(item.recordVersion),reason:String(reason||'')},
      });
    },
    hrCalendarHolidays:function(query){
      query=query||{};
      var params=new URLSearchParams();
      ['from','to'].forEach(function(key){
        if(query[key]!=null&&query[key]!=='') params.set(key,String(query[key]));
      });
      return apiRequest('hr/calendar/holidays?'+params.toString());
    },
    staffCalendar:function(query){
      query=query||{};
      var params=new URLSearchParams();
      ['from','to','employeeId','department','status'].forEach(function(key){
        if(query[key]!=null&&query[key]!=='') params.set(key,String(query[key]));
      });
      return apiRequest('hr/calendar/staff?'+params.toString());
    },
    calendarConnections:function(){
      return apiRequest('hr/calendar/connections');
    },
    createCalendarConnection:function(payload,idempotencyKey){
      return apiRequest('hr/calendar/connections',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    updateCalendarConnection:function(id,payload,idempotencyKey){
      return apiRequest('hr/calendar/connections/'+encodeURIComponent(id),{
        method:'PATCH',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    createStaffAppointment:function(payload,idempotencyKey){
      return apiRequest('hr/calendar/appointments',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    updateStaffAppointment:function(id,payload,idempotencyKey){
      return apiRequest('hr/calendar/appointments/'+encodeURIComponent(id),{
        method:'PUT',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    cancelStaffAppointment:function(id,payload,idempotencyKey){
      return apiRequest('hr/calendar/appointments/'+encodeURIComponent(id)+'/actions/cancel',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    createHrCalendarHoliday:function(payload,idempotencyKey){
      return apiRequest('hr/calendar/holidays',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    updateHrCalendarHoliday:function(id,payload,idempotencyKey){
      return apiRequest('hr/calendar/holidays/'+encodeURIComponent(id),{
        method:'PUT',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    hrCalendarHolidayAction:function(id,action,payload,idempotencyKey){
      return apiRequest('hr/calendar/holidays/'+encodeURIComponent(id)+'/actions/'+encodeURIComponent(action),{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    teamLeaveRequests:function(){ return apiRequest('my/team/leave-requests'); },
    teamCalendar:function(query){
      query=query||{};
      var params=new URLSearchParams();
      ['from','to','scope','department','status'].forEach(function(key){
        if(query[key]!=null&&query[key]!=='') params.set(key,String(query[key]));
      });
      return apiRequest('my/team/calendar?'+params.toString());
    },
    approvalQueue:function(){ return apiRequest('hr/leave-approval-queue'); },
    leaveApprovalWorkflows:function(){ return apiRequest('hr/leave-workflows'); },
    createLeaveApprovalWorkflow:function(payload,idempotencyKey){
      return apiRequest('hr/leave-workflows',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    leaveApprovalWorkflowAction:function(id,name,payload,idempotencyKey){
      return apiRequest('hr/leave-workflows/'+encodeURIComponent(id)+'/actions/'+encodeURIComponent(name),{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    approvals:function(){ return apiRequest('my/approvals'); },
    approval:function(id){ return apiRequest('my/approvals/'+encodeURIComponent(id)); },
    approvalAction:function(id,name,payload,idempotencyKey){
      return apiRequest('my/approvals/'+encodeURIComponent(id)+'/actions/'+encodeURIComponent(name),{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    approvalDelegations:function(){ return apiRequest('my/approval-delegations'); },
    approvalDelegationCandidates:function(){
      return apiRequest('my/approval-delegation-candidates');
    },
    createApprovalDelegation:function(payload,idempotencyKey){
      return apiRequest('my/approval-delegations',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:payload||{},
      });
    },
    revokeApprovalDelegation:function(id,idempotencyKey){
      return apiRequest('my/approval-delegations/'+encodeURIComponent(id)+'/actions/revoke',{
        method:'POST',
        headers:{'Idempotency-Key':idempotencyKey||crypto.randomUUID()},
        body:{},
      });
    },
  };

  async function fetchDashboard(){
    var url = API_BASE + '/dashboard?view=shell';
    var res = await apiFetch(url, { method: 'GET' });
    if (res.status === 401) throw new Error('not_authenticated');
    if (!res.ok) throw new Error('GET ' + url + ' -> HTTP ' + res.status);
    var payload = await res.json();
    if (!payload || !Array.isArray(payload.companies)) throw new Error('Unexpected /api/dashboard shape');
    return payload;
  }

  function activeCompany(payload){
    return payload.companies.filter(function(c){ return c.companyFn === payload.scope.companyFn; })[0]
      || payload.companies[0]
      || { name: 'Unknown company', currency: 'USD', country: '' };
  }

  /* Payload -> Aria DB contract. Deliberately minimal: only what the
     dashboard/home screen and the app shell need. Other modules
     (inventory/sales/finance) have no api-mode data source yet — that
     is real remaining scope, not silently faked here. */
  function applyDashboard(payload, sessionUser){
    var active = activeCompany(payload);
    SCOPE.companyFn = payload.scope.companyFn;

    DB.erpSystem = {
      source: 'ERP-System production API',
      dataMode: 'api',
      scope: payload.scope,
      companies: payload.companies,
      employeeLinked: sessionUser?.employeeLinked,
      /* /api/auth/session returns only the effective module decision for every
         signed-in user. Master entitlement and Company allocation facts remain
         in the separate Platform realm and are never probed from this adapter. */
      modules: Array.isArray(sessionUser && sessionUser.modules) ? sessionUser.modules : [],
    };

    DB.company = {
      name: active.name,
      branch: active.country === 'MY' ? 'Kuala Lumpur HQ' : active.country === 'SG' ? 'Singapore HQ' : 'HQ',
      currency: active.currency,
      taxRegime: active.taxRegime,
      timeZone: active.timeZone || (active.country === 'MY' ? 'Asia/Kuala_Lumpur' : 'Asia/Singapore'),
      period: 'Live',
      periodLabel: 'Live data',
      env: 'PRODUCTION',
    };

    /* Real signed-in user (TASK-024) — not a hardcoded name like the demo
       adapter's "Admin". initials computed the same way buildCompanyMenu()
       computes company initials, for a consistent avatar convention. */
    var name = (sessionUser && sessionUser.fullName) || (sessionUser && sessionUser.email) || 'Signed-in user';
    var initials = name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(function(w){ return w[0]; }).join('').toUpperCase() || 'U';
    var permissionKeys = sessionUser && sessionUser.capabilities
      ? (sessionUser.capabilities.permissions || []) : [];
    var isCompanyOwner = Boolean(sessionUser && sessionUser.capabilities
      && sessionUser.capabilities.isCompanyOwner);
    DB.user = {
      userId: sessionUser?.userId,
      name: name, email: (sessionUser && sessionUser.email) || '', initials: initials || 'U',
      role: sessionUser && sessionUser.impersonatorUserId != null
        ? 'Employee workspace' : (isCompanyOwner ? 'Company Owner' : 'Signed in'),
      is_company_owner: isCompanyOwner,
      impersonating: Boolean(sessionUser && sessionUser.impersonatorUserId != null),
      impersonatorUserId: sessionUser && sessionUser.impersonatorUserId,
      impersonatedAt: sessionUser && sessionUser.impersonatedAt,
      permissionKeys: permissionKeys,
      homeWidgets: payload.homeWidgets || [],
      companyFns: sessionUser && Array.isArray(sessionUser.companyFns)
        ? sessionUser.companyFns : [payload.scope.companyFn],
      perms: {
        post: permissionKeys.some(function(key){ return /\.post$/.test(key); }),
        approve: permissionKeys.some(function(key){ return /\.approve$/.test(key); }),
        salaryView: permissionKeys.includes('payroll.read'),
        costView: permissionKeys.includes('finance.read'),
      },
    };

    var currencySymbols = { SGD: 'S$', MYR: 'RM', USD: '$' };
    money = function erpApiMoney(n, cur){
      if (n == null) return '-';
      var code = cur || DB.company.currency || 'USD';
      var symbol = currencySymbols[code] || (code + ' ');
      return symbol + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    money0 = function erpApiMoney0(n){
      var symbol = currencySymbols[DB.company.currency] || (DB.company.currency + ' ');
      return symbol + Math.round(n).toLocaleString('en-US');
    };

    /* dashboard screen does DB.approvals.length / .slice(0,5).map(...) unconditionally */
    DB.approvals = [];

    var m = payload.metrics || {};
    DB.dashboardMetrics = {
      /* Existing non-monetary placeholders; monetary KPIs use API facts or unavailable. */
      approvals: 0, openDeliveries: 0, goodsReceipts: 0,
      pickTasks: 0, leaveRequests: 0, cash: m.cash ?? null, cleared: 0,
      /* real, from GET /api/dashboard */
      stockAlerts: m.stockAlertCount || 0,
      glIssues: m.glIssues,
      firstGlIssue: m.firstGlIssue,
      arOverdue: m.arOverdue,
      openOrderValue: m.openOrderValue ?? null,
      mtdSales: m.mtdRevenue ?? null,
    };

    document.title = 'ERP System - ' + active.name;
  }

  function applyMyWorkShell(context, sessionUser){
    var active=context&&context.company||{
      companyFn:(sessionUser&&sessionUser.activeCompanyFn)||'',
      name:'Employee Self Service',country:'',currency:'USD',taxRegime:'',locale:'en',
    };
    applyDashboard({
      scope:{
        masterFn:(sessionUser&&sessionUser.masterFn)||'',
        companyFn:active.companyFn||(sessionUser&&sessionUser.activeCompanyFn)||'',
      },
      companies:[active],
      metrics:{},
    },sessionUser);
    DB.erpSystem.selfServiceOnly=true;
    DB.myWorkContext=context;
    state.mode='api';
  }

  async function fetchSession(){
    var res = await fetch(API_BASE + '/auth/session', { method: 'GET', credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok){ state.session=null; return null; }
    state.session=await jsonBody(res);
    return state.session;
  }

  async function loadDashboard(){
    var session = await fetchSession();
    if (!session) throw new Error('not_authenticated');
    var payload = await fetchDashboard();
    applyDashboard(payload, session);
    DB.erpSystem.selfServiceOnly=false;
    state.mode = 'api';
    return payload;
  }

  async function loadAuthenticatedShell(){
    var current=state.session;
    if(typeof current?.employeeLinked==='boolean'&&!current.capabilities?.permissions?.includes('dashboard.read')){
      if(!current.employeeLinked) throw new Error('Your account needs an active employee profile.');
      var linked=await my.context();
      applyMyWorkShell(linked.data,current);
      return linked.data;
    }
    try{
      return await loadDashboard();
    }catch(dashboardError){
      var session=state.session||await fetchSession();
      if(!session) throw dashboardError;
      var response=await my.context();
      applyMyWorkShell(response.data,session);
      return response.data;
    }
  }

  var ready = checkHealth().then(function(reachable){
    state.mode = reachable ? 'api-reachable' : 'api-unavailable';
    console.info('[erp-system-api] mode=api, backend ' + (reachable ? 'reachable' : 'unreachable') + ' at ' + API_BASE +
      (reachable ? ' — checking session next.' : ' — showing the "waiting for API" screen (see TASK-011).'));
  });

  async function refresh(){
    if (state.mode === 'api-unavailable') return null;
    return loadAuthenticatedShell();
  }

  async function switchCompany(companyFn){
    if (!companyFn || companyFn === SCOPE.companyFn) return null;
    if (state.mode === 'api-unavailable') throw new Error('Production API is not available yet (switchCompany).');
    var previous = SCOPE.companyFn;
    try {
      await apiRequest('auth/session/actions/switch-company',{
        method:'POST',body:{companyFn:companyFn},
      });
      SCOPE.companyFn = companyFn;
      // A satellite switch changes the shared cookie session. Rebuild the
      // workspace from it so company-local editors and caches cannot survive.
      if(state.session?.pomeloGroupOwner) return {reloadWorkspace:true};
      return await loadAuthenticatedShell();
    } catch (e) {
      SCOPE.companyFn = previous; // don't leave SCOPE pointing at a company we failed to load
      throw e;
    }
  }

  async function impersonateUser(userId, reason){
    var response=await apiRequest('auth/session/actions/impersonate',{
      method:'POST',
      body:{targetUserId:Number(userId),reason:String(reason||'')},
    });
    state.session=await fetchSession();
    return response.data;
  }

  async function returnToAdmin(){
    var response=await apiRequest('auth/session/actions/return-to-superadmin',{
      method:'POST',body:{},
    });
    state.session=await fetchSession();
    return response.data;
  }

  function employeeWorkspaceTargets(){
    return apiRequest('auth/session/employee-workspace-targets');
  }

  async function createStaffAccount(input){
    input=input||{};
    var created=await apiRequest('hr/staff-onboarding-drafts',{
      method:'POST',body:{
        employee:input.employee,username:input.username,email:input.email,roleIds:input.roleIds,
      },
    });
    var draft=created.data;
    var activated=await apiRequest('hr/staff-onboarding-drafts/'+draft.id+'/actions/activate',{
      method:'POST',
      headers:{'Idempotency-Key':'staff-onboarding-'+draft.id+'-'+draft.version},
      body:{expectedVersion:draft.version},
    });
    return activated.data;
  }

  async function cloneRoleTemplate(templateKey,name){
    var response=await apiRequest('admin/roles/actions/clone-template',{
      method:'POST',body:{templateKey:templateKey,name:name||undefined},
    });
    return response.data;
  }

  function onboardingStatus(){ return apiRequest('onboarding/status'); }
  function completeOnboardingStage(stage,expectedVersion){
    return apiRequest('onboarding/stages/'+encodeURIComponent(stage)+'/actions/complete',{
      method:'POST',body:{expectedVersion:expectedVersion},
    });
  }
  async function preflightOnboardingImport(file,target){
    var response=await apiFetch(API_BASE+'/onboarding/imports/actions/preflight',{
      method:'POST',credentials:'same-origin',
      headers:mutationCsrfHeaders({'Content-Type':file.type||'application/octet-stream',
        'X-Import-Target':target,'X-Import-Format':file.name.toLowerCase().endsWith('.xlsx')?'xlsx':'csv','X-File-Name':file.name}),
      body:file,
    });
    var payload=await jsonBody(response);
    if(!response.ok){ var failure=payload&&payload.error; var error=new Error(failure&&failure.message||'Import preflight failed.'); error.code=failure&&failure.code; throw error; }
    return payload;
  }
  function commitOnboardingImport(jobId,expectedVersion,confirmWarnings){
    return apiRequest('onboarding/imports/'+encodeURIComponent(jobId)+'/actions/commit',{
      method:'POST',body:{expectedVersion:expectedVersion,confirmWarnings:confirmWarnings===true},
    });
  }
  function goLiveCompany(expectedVersion){
    return apiRequest('onboarding/actions/go-live',{method:'POST',body:{expectedVersion:expectedVersion}});
  }

  /** True if the wizard should show — asks the server whether ANY admin
   *  exists yet, so the lock is real (not per-browser localStorage, which
   *  would let every new device re-offer "first-run" setup forever). */
  async function needsSetup(){
    if (state.mode === 'api-unavailable') return false; // renderApiUnavailable() already covers this
    // Production first-run now belongs to the independent Platform realm. app.js
    // consumes setup/status and renders either the Platform bootstrap or realm
    // login; never fall back to the retired tenant all-in-one wizard here.
    return false;
  }

  /* Confirming a session exists AND loading the dashboard are combined here so
     boot() doesn't need an api-mode-specific "now go load the data" follow-up
     step — by the time isSignedIn() resolves true, DB.* is already populated. */
  async function isSignedIn(){
    if (state.mode === 'api-unavailable') return false;
    try {
      var session=await fetchSession();
      if(!session) return false;
      await loadAuthenticatedShell();
      return true;
    } catch {
      return false;
    }
  }

  async function login(organizationCode, username, password, options){
    options=options||{};
    var res = await fetch(API_BASE + '/auth/login', {
      method: 'POST', credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organizationCode: organizationCode,
        username: username,
        password: password,
        rememberDevice: options.rememberDevice===true,
      }),
    });
    if (!res.ok){
      var body = await jsonBody(res);
      var message = (body && body.error && body.error.message) || (body && body.message) || (res.status === 401
        ? 'Incorrect organization code, username or password.'
        : 'Sign in failed (HTTP ' + res.status + ').');
      throw new Error(message);
    }
    state.session=await jsonBody(res);
    /* A successful POST is not enough: some privacy browsers or proxy
       configurations can accept the response but fail to retain its cookie.
       Prove the new server session is reusable before reloading the app. */
    var persisted=await fetchSession();
    if(!persisted){
      state.session=null;
      throw new Error('Sign-in succeeded, but this browser did not retain the session cookie. Enable cookies for this ERP site and try again.');
    }
    return persisted;
  }

  async function loginWithPomelo({allowRedirect=true}={}){
    var provider=globalThis.PomeloSession;
    if(typeof provider?.getToken!=='function'){
      throw new Error('Open ERP from your Pomelo workspace to sign in.');
    }
    var token=await provider.getToken();
    if(typeof token!=='string'||!token.trim()){
      if(!allowRedirect) throw new Error('Pomelo sign-in failed. Please try again.');
      if(!provider.signInOpen) throw new Error('Pomelo sign-in is not enabled.');
      await provider.beginSignIn();
      return false;
    }
    var res=await fetch(API_BASE+'/auth/pomelo/session',{
      method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{Authorization:'Bearer '+token},
    });
    if(!res.ok){
      var body=await jsonBody(res);
      if(res.status===401||res.status===403) await provider.signOut();
      throw new Error(body?.error?.message||'Pomelo sign-in failed.');
    }
    if(!await fetchSession()){
      throw new Error('Your browser did not retain the ERP session cookie.');
    }
    return true;
  }

  async function logout(){
    await apiRequest('auth/logout', { method: 'POST' });
    state.session=null;
  }

  async function completeSetup(input){
    input=input||{};
    var response=await apiRequest('setup/actions/complete',{
      method:'POST',
      body:{
        organizationName:input.masterName,
        organizationCode:input.organizationCode,
        companyName:input.companyName,
        country:input.country,
        adminName:input.adminName,
        adminUsername:input.adminUsername,
        adminEmail:input.adminEmail,
        adminPassword:input.adminPassword,
        language:input.language,
        moduleKeys:input.moduleKeys,
      },
    });
    return response.data;
  }

  var adapter = {
    ready: ready,
    reset: function(){ return notAvailable('reset'); },
    refresh: refresh,
    list:list,
    get:get,
    employeeHistory:employeeHistory,
    getSalesEnquiryAggregate:getSalesEnquiryAggregate,
    getPurchaseOrderTax:function(orderDate){
      return apiRequest('purchasing/purchase-order-tax?orderDate='+encodeURIComponent(orderDate));
    },
    create:create,
    update:update,
    action:action,
    feedbackDraftScope:function(){
      return [state.session?.masterFn,state.session?.activeCompanyFn,state.session?.userId];
    },
    submitFeedback:function(input,key){
      return apiRequest('feedback',{
        method:'POST',body:input,
        headers:{'X-Pomelo-Token':window.PomeloSession.getToken(),'Idempotency-Key':key},
      });
    },
    listFeedback:function(before){
      return apiRequest('feedback'+queryString(before?{before:before}:{}));
    },
    productCases:productCases,
    productCase:productCase,
    transitionProductCase:transitionProductCase,
    triageProductCase:function(id,payload){return productCaseCommand(id,'triage',payload);},
    linkProductCaseTask:function(id,payload){return productCaseCommand(id,'tasks',payload);},
    appendProductCaseEvidence:function(id,payload){return productCaseCommand(id,'evidence',payload);},
    releaseProductCase:function(id,payload){return productCaseCommand(id,'releases',payload);},
    verifyProductCaseRelease:function(id,payload){return productCaseCommand(id,'verifications',payload);},
    session:fetchSession,
    employeeWorkspaceTargets:employeeWorkspaceTargets,
    financeReports:financeReports,
    dashboardWidget:function(widget,period){
      return apiRequest('dashboard/widgets/'+encodeURIComponent(widget)+queryString(period));
    },
    companyReceipts:function(query){
      query=query||{};
      var params=new URLSearchParams();
      if(query.limit!=null) params.set('limit',String(query.limit));
      if(query.afterId!=null) params.set('afterId',String(query.afterId));
      if(query.search) params.set('search',String(query.search));
      if(query.dateFrom) params.set('dateFrom',String(query.dateFrom));
      if(query.dateTo) params.set('dateTo',String(query.dateTo));
      var suffix=params.toString();
      return apiRequest('company-receipts'+(suffix?'?'+suffix:''));
    },
    documentContent:async function(documentId,versionNo){
      if(!Number.isSafeInteger(documentId)||documentId<=0||!Number.isSafeInteger(versionNo)||versionNo<=0) throw new Error('Document identity is invalid.');
      var response=await apiFetch(API_BASE+'/documents/'+documentId+'/content?version='+versionNo+'&action=view',{
        method:'GET',credentials:'same-origin',headers:{'X-Document-Access-Purpose':'receipt_assistant_evidence_review','Idempotency-Key':crypto.randomUUID()},
      });
      if(!response.ok) throw new Error('Document content is unavailable (HTTP '+response.status+').');
      return {data:{content:new Uint8Array(await response.arrayBuffer()),contentType:response.headers.get('content-type'),versionNo:Number(response.headers.get('x-document-version')),sha256:response.headers.get('x-document-sha256')}};
    },
    companyReceipt:function(receiptId){
      return apiRequest('company-receipts/'+encodeURIComponent(receiptId));
    },
    companyReceiptEvidence:function(query){
      query=query||{};
      var params=new URLSearchParams();
      if(query.limit!=null) params.set('limit',String(query.limit));
      if(query.afterId!=null) params.set('afterId',String(query.afterId));
      if(query.search) params.set('search',String(query.search));
      var suffix=params.toString();
      return apiRequest('company-receipts/evidence'+(suffix?'?'+suffix:''));
    },
    companyReceiptConfirmation:function(documentVersionId){
      return apiRequest('company-receipts/confirmations/'+encodeURIComponent(documentVersionId));
    },
    createCompanyReceipt:function(payload){
      return apiRequest('company-receipts',{method:'POST',body:payload||{}});
    },
    updateCompanyReceipt:function(receiptId,payload){
      return apiRequest('company-receipts/'+encodeURIComponent(receiptId),{method:'PATCH',body:payload||{}});
    },
    voidCompanyReceipt:function(receiptId,payload){
      return apiRequest('company-receipts/'+encodeURIComponent(receiptId)+'/actions/void',{method:'POST',body:payload||{}});
    },
    companyReceiptPack:function(payload){
      return apiRequest('company-receipts/packs',{method:'POST',body:payload||{}});
    },
    companyReceiptPackPrepare:function(payload){
      return apiRequest('company-receipts/packs/prepare',{method:'POST',body:payload||{}});
    },
    companyReceiptPacks:function(params){
      params=params||{};
      var query=new URLSearchParams();
      if(params.limit!=null) query.set('limit',String(params.limit));
      if(params.afterId!=null) query.set('afterId',String(params.afterId));
      var suffix=query.toString()?('?'+query.toString()):'';
      return apiRequest('company-receipts/packs'+suffix);
    },
    companyReceiptPackGet:function(packId){
      return apiRequest('company-receipts/packs/'+encodeURIComponent(packId));
    },
    companyReceiptPackPdf:async function(packId,action){
      var response=await apiFetch(API_BASE+'/company-receipts/packs/'+
        encodeURIComponent(packId)+'/pdf?action='+encodeURIComponent(action||'view'),{
          method:'GET',credentials:'same-origin',
        });
      if(!response.ok){
        var failure=await jsonBody(response);
        throw new Error(
          failure&&failure.error&&failure.error.message||
          'Receipt Pack PDF failed (HTTP '+response.status+').');
      }
      return {data:{
        content:await response.arrayBuffer(),
        mimeType:response.headers.get('content-type')||'application/pdf',
        sha256:response.headers.get('x-receipt-pack-sha256'),
        sourceSha256:response.headers.get('x-receipt-pack-source-sha256'),
        contentDisposition:response.headers.get('content-disposition'),
      },meta:{immutableSnapshot:true,cacheControl:'no-store'}};
    },
    receiptAssistant:function(payload,options){
      payload=payload||{};options=options||{};
      var message=String(payload.message||'').trim();
      var context=['UI selection context (not authorization):'];
      if(payload.dateFrom||payload.dateTo){
        context.push('Date from: '+String(payload.dateFrom||'')+'; Date to: '+String(payload.dateTo||''));
      }
      if(payload.search) context.push('Search text: '+String(payload.search));
      return apiRequest('assistant/receipts',{
        method:'POST',body:{message:message?message+'\n\n'+context.join('\n'):''},signal:options.signal,
      });
    },
    receiptAssistantDecision:function(decision,payload,options){
      payload=payload||{};options=options||{};
      return apiRequest('assistant/receipts/actions/'+encodeURIComponent(String(decision||'')),{
        method:'POST',body:payload,signal:options.signal,
      });
    },
    receiptAssistantExecute:function(payload,options){
      payload=payload||{};options=options||{};
      return apiRequest('assistant/receipts/actions/execute',{method:'POST',body:payload,signal:options.signal});
    },
    my:my,
    confirmOrder: function(){ return notAvailable('confirmOrder'); },
    completeSetup: completeSetup,
    createStaffAccount:createStaffAccount,
    cloneRoleTemplate:cloneRoleTemplate,
    onboardingStatus:onboardingStatus,
    completeOnboardingStage:completeOnboardingStage,
    preflightOnboardingImport:preflightOnboardingImport,
    commitOnboardingImport:commitOnboardingImport,
    goLiveCompany:goLiveCompany,
    switchCompany: switchCompany,
    impersonateUser: impersonateUser,
    returnToAdmin: returnToAdmin,
    /* TASK-024 additions — demo adapter implements the same names locally. */
    needsSetup: needsSetup,
    isSignedIn: isSignedIn,
    login: login,
    loginWithPomelo: loginWithPomelo,
    hasSession: function(){ return Boolean(state.session); },
    logout: logout,
    switchUser: function(){ return Promise.reject(new Error('Switching user without signing in as them is not offered in production mode — use the audited employee workspace action instead.')); },
    auth: {
      needsSetup:needsSetup,
      isSignedIn:isSignedIn,
      login:login,
      logout:logout,
    },
    get mode(){ return state.mode; },
    get db(){ return null; },
  };
  adapter.organizationList=function(kind){return apiRequest('/hr/organization/'+encodeURIComponent(kind));};
  adapter.organizationSave=function(kind,input){return apiRequest('/hr/organization/'+encodeURIComponent(kind)+(input.id?'/'+input.id:''),{method:input.id?'PUT':'POST',body:Object.assign({},input,{id:undefined}),headers:{'Idempotency-Key':crypto.randomUUID()}});};
  adapter.organizationAssign=function(employeeId,input){return apiRequest('/hr/employees/'+employeeId+'/organization',{method:'PUT',body:input,headers:{'Idempotency-Key':crypto.randomUUID()}});};
  window.ErpSystemData = adapter;
  window.ErpSystemDemo = adapter;
  window.ErpSystemDataReady = ready;
  window.ErpSystemDemoReady = ready;
})();
