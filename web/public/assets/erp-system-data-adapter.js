/* ============================================================
   ERP-System data adapter — Phase 2 (TASK-002)

   Boots the CANONICAL demo database through the Vite ESM runtime
   (PGlite + Drizzle + shared TypeScript domain commands) in-browser,
   PostgreSQL, persisted to IndexedDB at idb://erp-system-demo):

     web/public/db/erp-system-schema.sql   (copy of drizzle/*.sql, all migrations)
     src/data/seed.ts's seedDemo() runs directly via the bundled runtime —
                                            no hand-written SQL mirror (TASK-034)
     web/public/db/erp-system-demo-txn.sql (SQL form of the src/demo.ts
                                            confirmed sales-order chain and
                                            purchasing chain — TASK-022/023)

   then READS the data back with async SQL and maps it into the
   user-owned Aria ERP `DB` contract. The numbers on screen come
   from the database, not from literals in this file.

   Fallback: if the bundled PGlite runtime cannot load —
   a static payload with the SAME canonical values keeps the demo
   rendering. `DB.erpSystem.dataMode` records which path ran.

   app.js defers boot until the adapter ready promise resolves.
   `window.ErpSystemData.reset()` drops the schema and reloads,
   which reseeds the canonical sample data on next boot.

   TASK-019: this file only runs in 'demo' data mode. In 'api' mode
   (VITE_DATA_MODE=api) it self-disables and erp-system-api-adapter.js
   sets the same formal window.ErpSystemData contract instead. The legacy
   window.ErpSystemDemo name remains a compatibility alias while screens
   migrate route-by-route.
   ============================================================ */
(function erpSystemDataAdapter(){
  if (typeof DB === 'undefined') return;
  if (typeof window.erpDataMode === 'function' && window.erpDataMode() !== 'demo') return;

  var PG_DATA_DIR = 'idb://erp-system-demo';
  var PG_IDB_NAME = '/pglite/erp-system-demo';
  var BOOT_TIMEOUT_MS = 45000;
  var DEMO_SCHEMA_VERSION = 130;
  var DEMO_PACK_VERSION = '17';
  var DEMO_IMPERSONATOR_KEY = 'aria-demo-impersonator-email';

  /* Same PBKDF2-HMAC-SHA256 scheme and "pbkdf2$<iterations>$<saltHex>$<hashHex>"
     format as src/auth/password.ts (TASK-024), via the browser's native Web
     Crypto API — no dependency needed. This is what completeSetup() uses to
     store a REAL password hash for a wizard-created admin, matching the
     schema's password_hash NOT NULL constraint. One-click access remains
     available only for the twelve deterministic showcase personas; manually
     created staff identities use their real hashed temporary password. */
  async function hashPasswordBrowser(password){
    var PBKDF2_ITERATIONS = 100000;
    var enc = new TextEncoder();
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      keyMaterial, 32 * 8);
    function toHex(bytes){
      return Array.prototype.map.call(bytes, function(b){ return ('0' + b.toString(16)).slice(-2); }).join('');
    }
    return 'pbkdf2$' + PBKDF2_ITERATIONS + '$' + toHex(salt) + '$' + toHex(new Uint8Array(bits));
  }
  async function verifyPasswordBrowser(password,stored){
    var parts=String(stored||'').split('$');
    if(parts.length!==4||parts[0]!=='pbkdf2') return false;
    var iterations=Number(parts[1]);
    function fromHex(value){
      if(!value||value.length%2) return new Uint8Array();
      var bytes=new Uint8Array(value.length/2);
      for(var i=0;i<bytes.length;i++) bytes[i]=parseInt(value.slice(i*2,i*2+2),16);
      return bytes;
    }
    var salt=fromHex(parts[2]), expected=fromHex(parts[3]);
    if(!Number.isFinite(iterations)||iterations<=0||!salt.length||!expected.length) return false;
    var material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),{name:'PBKDF2'},false,['deriveBits']);
    var actual=new Uint8Array(await crypto.subtle.deriveBits(
      {name:'PBKDF2',salt:salt,iterations:iterations,hash:'SHA-256'},material,expected.length*8));
    if(actual.length!==expected.length) return false;
    var mismatch=0;
    for(var j=0;j<actual.length;j++) mismatch|=actual[j]^expected[j];
    return mismatch===0;
  }
  var DEMO_ONE_CLICK_EMAILS=new Set([
    'admin@acme.co','company-admin@acme.co','manager@acme.co','sales@acme.co',
    'buyer@acme.co','warehouse@acme.co','production@acme.co',
    'finance-preparer@acme.co','finance-checker@acme.co','hr@acme.co',
    'service@acme.co','viewer@acme.co',
  ]);
  function demoBase64Url(bytes){
    var binary=''; Array.prototype.forEach.call(bytes,function(b){binary+=String.fromCharCode(b);});
    return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function demoFromBase64Url(value){
    var padded=String(value).replace(/-/g,'+').replace(/_/g,'/');
    while(padded.length%4) padded+='=';
    var binary=atob(padded), bytes=new Uint8Array(binary.length);
    for(var i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
    return bytes;
  }
  async function demoCredentialKey(){
    var raw=null;
    try{ raw=localStorage.getItem('aria-demo-employee-credential-key'); }catch{}
    if(!raw){
      var bytes=crypto.getRandomValues(new Uint8Array(32));
      raw=demoBase64Url(bytes);
      try{ localStorage.setItem('aria-demo-employee-credential-key',raw); }catch{}
    }
    return crypto.subtle.importKey('raw',demoFromBase64Url(raw),{name:'AES-GCM'},false,['encrypt','decrypt']);
  }
  async function encryptDemoCredential(value){
    var iv=crypto.getRandomValues(new Uint8Array(12));
    var encrypted=new Uint8Array(await crypto.subtle.encrypt(
      {name:'AES-GCM',iv:iv},await demoCredentialKey(),new TextEncoder().encode(value)));
    var tag=encrypted.slice(encrypted.length-16), ciphertext=encrypted.slice(0,encrypted.length-16);
    return {v:1,alg:'A256GCM',iv:demoBase64Url(iv),ciphertext:demoBase64Url(ciphertext),tag:demoBase64Url(tag)};
  }
  async function decryptDemoCredential(envelope){
    var ciphertext=demoFromBase64Url(envelope.ciphertext), tag=demoFromBase64Url(envelope.tag);
    var combined=new Uint8Array(ciphertext.length+tag.length);
    combined.set(ciphertext); combined.set(tag,ciphertext.length);
    var plain=await crypto.subtle.decrypt(
      {name:'AES-GCM',iv:demoFromBase64Url(envelope.iv)},await demoCredentialKey(),combined);
    return new TextDecoder().decode(plain);
  }
  function newDemoTemporaryPassword(){
    return 'Aria-'+demoBase64Url(crypto.getRandomValues(new Uint8Array(24)))+'!';
  }
  var SCOPE = { masterFn: 'M1', companyFn: 'C-SG' };

  /* db/*.sql lives next to assets/ — resolve relative to this script so the
     GitHub Pages base path (/<repo>/) needs no configuration. */
  var DB_BASE = (function(){
    try { return new URL('../db/', document.currentScript.src).href; }
    catch { return 'db/'; }
  })();

  var state = {
    db: null, orm: null, runtime: null, initialized: false, mode: 'pending', activeUserId: null,
    setupModuleCatalog: [],
    demoPack: null, demoPackAvailable: null,
  };

  /* The sign-in shell starts before PGlite resolves. Keep the current stage in
     a small window seam so app.js can render useful progress even when the
     database is slow to open on a first visit. */
  function reportBootProgress(progress,title,detail,phase){
    var payload={
      progress:Math.max(0,Math.min(100,Number(progress)||0)),
      title:String(title||''),
      detail:String(detail||''),
      phase:String(phase||'loading'),
    };
    try{
      window.__ERP_DEMO_PROGRESS__=payload;
      if(typeof window.dispatchEvent==='function'){
        var event=typeof CustomEvent==='function'
          ? new CustomEvent('erp:demo-progress',{detail:payload})
          : document.createEvent('CustomEvent');
        if(event.initCustomEvent) event.initCustomEvent('erp:demo-progress',false,false,payload);
        window.dispatchEvent(event);
      }
    }catch{}
  }
  reportBootProgress(0,'Preparing local demo database','Opening IndexedDB and the bundled ERP runtime…','loading');

  /* ---------------- PGlite boot ---------------- */

  function fetchSql(name){
    var separator=name.indexOf('?')===-1?'?':'&';
    return fetch(DB_BASE + name + separator + 'v=' + DEMO_SCHEMA_VERSION).then(function(r){
      if (!r.ok) throw Object.assign(new Error('Demo asset could not load.'),{code:'demo_asset_fetch_failed',demoBootStatement:name});
      return r.text();
    }).catch(function(error){throw Object.assign(new Error('Demo asset could not load.'),{code:'demo_asset_fetch_failed',demoBootStatement:name,cause:error});});
  }

  function fetchJson(name){
    return fetch(DB_BASE + name + '?v=' + encodeURIComponent(DEMO_PACK_VERSION)).then(function(r){
      if (!r.ok) throw Object.assign(new Error('Demo asset could not load.'),{code:'demo_asset_fetch_failed',demoBootStatement:name});
      return r.json();
    }).catch(function(error){throw Object.assign(new Error('Demo asset could not load.'),{code:'demo_asset_fetch_failed',demoBootStatement:name,cause:error});});
  }

  async function execBootStatement(db, statement, sqlText){
    try { return await db.exec(sqlText); }
    catch(error){
      // Labels are source-owned filenames/identifiers; never retain SQL or row values.
      if(error && typeof error==='object' && !error.demoBootStatement) error.demoBootStatement=statement;
      throw error;
    }
  }

  async function execBootAsset(db, name){
    return execBootStatement(db, name, await fetchSql(name));
  }

  async function ensureShowcasePack(db, freshlySeeded){
    var manifest = await fetchJson('erp-system-showcase-v1.json');
    if(!manifest || manifest.version !== DEMO_PACK_VERSION || !manifest.sha256){
      throw Object.assign(new Error('Demo showcase manifest is invalid.'),{code:'demo_manifest_invalid',demoBootStatement:'erp-system-showcase-v1.json'});
    }
    var current = await db.query("select value from system_state where key='demo_showcase_pack' limit 1");
    if(current.rows[0] && current.rows[0].value && current.rows[0].value.version === DEMO_PACK_VERSION){
      state.demoPack = manifest;
      return false;
    }
    if(!freshlySeeded){
      var accepted = typeof window.confirm === 'function' && window.confirm(
        'A newer enterprise Demo data pack is available. Load it now? Your current Demo data will be preserved and only deterministic showcase records will be added.'
      );
      if(!accepted){ state.demoPackAvailable = manifest; return false; }
    }
    var sqlText = await fetchSql('erp-system-showcase-v1.sql');
    var digest = await state.runtime.sha256Hex(sqlText);
    if(digest !== manifest.sha256) throw Object.assign(new Error('Demo showcase pack integrity check failed.'),{code:'demo_pack_integrity_failed',demoBootStatement:'erp-system-showcase-v1.sql'});
    var started = performance.now();
    await execBootStatement(db, 'erp-system-showcase-v1.sql', sqlText);
    state.demoPack = Object.assign({}, manifest, { loadMs: Math.round(performance.now()-started) });
    return true;
  }

  async function ensureCompanyReceiptReadFixture(db){
    var sqlText = await fetchSql('erp-system-demo-company-receipts.sql');
    await execBootStatement(db, 'erp-system-demo-company-receipts.sql', sqlText);
  }

  async function ensureSeeded(db){
    var t = await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name='master'");
    var seeded = false;
    if (t.rows[0].n > 0) {
      var m = await db.query('select count(*)::int as n from master');
      seeded = m.rows[0].n > 0;
    }
    if (!seeded) {
      var [schema, txn] = await Promise.all([
        fetchSql('erp-system-schema.sql'),
        fetchSql('erp-system-demo-txn.sql'),
      ]);
      await state.runtime.assertDemoSchemaAsset('erp-system-schema.sql',schema);
      await state.runtime.initializeDemoDatabase(db,async function(tx){
        await execBootStatement(tx, 'erp-system-schema.sql', schema);
        try { await state.runtime.commands.seedDemo(state.runtime.createOrm(tx)); }
        catch(error){if(error && typeof error==='object')error.demoBootStatement='canonical seedDemo';throw error;}
        await execBootStatement(tx, 'erp-system-demo-txn.sql', txn);
        /* Schema, canonical seed, transaction examples and marker commit together.
           An interrupted first visit cannot leave a partially seeded master. */
        await tx.exec(
          'create table if not exists "_erp_demo_migration" (' +
          '"version" integer primary key, "applied_at" timestamptz not null default now());' +
          'insert into "_erp_demo_migration" ("version") values (' + DEMO_SCHEMA_VERSION + ') ' +
          'on conflict ("version") do nothing;');
      });
    }
    return !seeded;
  }

  async function ensureSalesDemoPostingPeriod(db){
    await db.query(
      `with sample_month as (
         select date_trunc('month', now() at time zone 'Asia/Singapore')::date as first_day
       )
       insert into accounting_period (master_fn, company_fn, fiscal_year, period_no, label, start_date, end_date)
       select c.master_fn, c.company_fn, extract(year from m.first_day)::int,
         extract(month from m.first_day)::int, to_char(m.first_day,'YYYY-MM'),
         m.first_day, (m.first_day + interval '1 month - 1 day')::date
       from company c cross join sample_month m
       where c.master_fn = 'M1' and c.company_fn in ('C-SG', 'C-MY')
         and not exists (select 1 from accounting_period p
           where p.master_fn = c.master_fn and p.company_fn = c.company_fn
             and p.end_date >= m.first_day and p.start_date < m.first_day + interval '1 month')
       on conflict (master_fn, company_fn, fiscal_year, period_no) do nothing`);
  }

  async function ensureDemoDrafts(db){
    /* top-up: demo draft orders (idempotent — skips existing doc_no's), so
       databases seeded before TASK-007 gain the Confirm-flow drafts too */
    var drafts = await db.query(
      "select count(*)::int as n from sales_order " +
      "where master_fn='M1' and company_fn='C-SG' and doc_no in ('SO-2','SO-3')");
    if (drafts.rows[0].n < 2) await execBootAsset(db, 'erp-system-demo-drafts.sql');
  }

  /* Upgrade IndexedDB databases created by older demo builds. Fresh databases
     already have the current flat schema, but persistent PGlite databases need
     the same incremental treatment as production PostgreSQL. The migration SQL
     is idempotent, so an interrupted boot can safely retry before the version
     marker is written. */
  async function ensureSchemaUpToDate(db){
    await db.exec(
      'create table if not exists "_erp_demo_migration" (' +
      '"version" integer primary key, "applied_at" timestamptz not null default now())');
    var row = (await db.query(
      'select coalesce(max("version"), 0)::int as version from "_erp_demo_migration"')).rows[0];
    var currentVersion = row ? Number(row.version) : 0;
    /* A service-worker update can briefly mix a newer adapter with an older
       cached migration asset. Never trust the version marker alone: verify the
       manufacturing/MRP/quality/sales/purchasing-control signature before declaring the schema current.
       Replaying the generated compatibility bundle is safe and repairs a
       marker that was written after a stale/no-op migration response. */
    var signature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('work_center','manufacturing_bom','bom_version','bom_component'," +
      "'manufacturing_routing','routing_operation','work_order'," +
      "'work_order_material','work_order_operation','mrp_run','mrp_suggestion'," +
      "'quality_inspection_plan','quality_inspection_plan_item'," +
      "'quality_inspection','quality_inspection_result'," +
      "'quality_ncr','quality_corrective_action'," +
      "'sales_enquiry','sales_quotation','sales_quotation_line'," +
      "'sales_delivery','sales_delivery_line'," +
      "'sales_return','sales_return_line','sales_credit_note','sales_credit_note_line'," +
      "'sales_debit_note','sales_price_list','sales_price_list_line'," +
      "'sales_discount_rule','sales_credit_profile')")).rows[0];
    var purchaseReturnSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('purchase_return','purchase_return_line','supplier_credit_note','supplier_credit_note_line')")).rows[0];
    var supplierPricingSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('supplier_price_list','supplier_price_list_line')")).rows[0];
    var projectTimeSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name='project_time_entry'")).rows[0];
    var importSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('import_job','import_job_row','import_row_error')")).rows[0];
    var reportingSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('financial_statement_account_map','budget_version','budget_line'," +
      "'consolidation_rate','report_job','report_artifact')")).rows[0];
    var calendarOutboundSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('calendar_outbound_connection','calendar_outbound_event')")).rows[0];
    var payrollLeaveSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('payroll_leave_source','payroll_run_leave_source')")).rows[0];
    var payrollRunLineSignature = (await db.query(
      "select count(*)::int as n from information_schema.columns " +
      "where table_schema='public' and table_name='payroll_run_line' and column_name in " +
      "('base_gross_pay','leave_earnings','leave_deductions')")).rows[0];
    var documentStorageSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('managed_document','document_version','document_blob','document_file_location')")).rows[0];
    var documentPageSignature = (await db.query(
      "select count(*)::int as n from information_schema.columns " +
      "where table_schema='public' and table_name='document_version' " +
      "and column_name='page_count'")).rows[0];
    var documentProcessingSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('document_processing_policy','document_scan_job','document_extraction'," +
      "'document_extraction_field','receipt_upload_authorization','receipt_inbox_item')")).rows[0];
    var accessOnboardingSignature = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('company_module','company_onboarding','onboarding_import_job'," +
      "'onboarding_import_row','role_resource_scope','staff_onboarding_draft')")).rows[0];
    var accessColumnSignature = (await db.query(
      "select count(*)::int as n from information_schema.columns " +
      "where table_schema='public' and (" +
      "(table_name='role' and column_name in ('company_fn','source_template_key')) or " +
      "(table_name='app_user' and column_name='initial_password_expires_at'))")).rows[0];
    var commercialLineSignature = (await db.query(
      "select count(*)::int as n from information_schema.columns " +
      "where table_schema='public' and (" +
      "(table_name='sales_enquiry_line' and column_name in ('line_type','description','uom')) or " +
      "(table_name='sales_quotation_line' and column_name in ('line_type','description','uom')))" )).rows[0];
    var hasCurrentSignature = signature && Number(signature.n) === 31
      && purchaseReturnSignature && Number(purchaseReturnSignature.n) === 4
      && supplierPricingSignature && Number(supplierPricingSignature.n) === 2
      && projectTimeSignature && Number(projectTimeSignature.n) === 1
      && importSignature && Number(importSignature.n) === 3
      && reportingSignature && Number(reportingSignature.n) === 6
      && calendarOutboundSignature && Number(calendarOutboundSignature.n) === 2
      && payrollLeaveSignature && Number(payrollLeaveSignature.n) === 2
      && payrollRunLineSignature && Number(payrollRunLineSignature.n) === 3
      && documentStorageSignature && Number(documentStorageSignature.n) === 4
      && documentPageSignature && Number(documentPageSignature.n) === 1
      && documentProcessingSignature && Number(documentProcessingSignature.n) === 6
      && accessOnboardingSignature && Number(accessOnboardingSignature.n) === 6
      && accessColumnSignature && Number(accessColumnSignature.n) === 3
      && commercialLineSignature && Number(commercialLineSignature.n) === 6;
    if (currentVersion >= DEMO_SCHEMA_VERSION && hasCurrentSignature) {
      /* Identity preflight performs the bounded early-v73 normalization only
         after exact role-index and complete canonical-contract recognition.
         The separate startup-index validator validates/repairs company roles.
         Never drop an unrelated extension index merely by its global name. */
      return false;
    }

    var migrationSql = await fetchSql('erp-system-migrations.sql');
    await state.runtime.assertDemoSchemaAsset('erp-system-migrations.sql',migrationSql);
    var headers = [];
    var headerPattern = /^-- (\d{4})_[^\n]+$/gm;
    var match;
    while ((match = headerPattern.exec(migrationSql)) !== null) {
      headers.push({ version: Number(match[1]), offset: match.index });
    }
    var pending = headers.filter(function(header){ return header.version > currentVersion; });
    if (!pending.length) throw new Error('Demo migration bundle has no pending migration for schema drift.');
    await execBootStatement(db, 'erp-system-migrations.sql', migrationSql.slice(pending[0].offset));
    await db.exec(
      'create unique index if not exists "uq_role_company_name" ' +
      'on "role" ("master_fn","company_fn","name");');
    var appliedPayrollTables = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('payroll_leave_source','payroll_run_leave_source')")).rows[0];
    var appliedPayrollColumns = (await db.query(
      "select count(*)::int as n from information_schema.columns " +
      "where table_schema='public' and table_name='payroll_run_line' and column_name in " +
      "('base_gross_pay','leave_earnings','leave_deductions')")).rows[0];
    var appliedDocumentTables = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('managed_document','document_version','document_blob','document_file_location')")).rows[0];
    var appliedDocumentPage = (await db.query(
      "select count(*)::int as n from information_schema.columns " +
      "where table_schema='public' and table_name='document_version' " +
      "and column_name='page_count'")).rows[0];
    var appliedDocumentProcessing = (await db.query(
      "select count(*)::int as n from information_schema.tables " +
      "where table_schema='public' and table_name in " +
      "('document_processing_policy','document_scan_job','document_extraction'," +
      "'document_extraction_field','receipt_upload_authorization','receipt_inbox_item')")).rows[0];
    if (!appliedPayrollTables || Number(appliedPayrollTables.n) !== 2
      || !appliedPayrollColumns || Number(appliedPayrollColumns.n) !== 3) {
      throw new Error(
        'Persistent PGlite migration v' + DEMO_SCHEMA_VERSION +
        ' did not apply its required Payroll schema signature.');
    }
    if (!appliedDocumentTables || Number(appliedDocumentTables.n) !== 4
      || !appliedDocumentPage || Number(appliedDocumentPage.n) !== 1
      || !appliedDocumentProcessing || Number(appliedDocumentProcessing.n) !== 6) {
      throw new Error(
        'Persistent PGlite migration v' + DEMO_SCHEMA_VERSION +
        ' did not apply its required Document Storage schema signature.');
    }
    await db.query(
      'insert into "_erp_demo_migration" ("version") values ($1) on conflict ("version") do nothing',
      [DEMO_SCHEMA_VERSION]);
    console.info('[erp-system] ' +
      (currentVersion >= DEMO_SCHEMA_VERSION ? 'repaired' : 'upgraded') +
      ' persistent PGlite schema from v' + currentVersion + ' to v' + DEMO_SCHEMA_VERSION);
    return true;
  }

  async function ensureWarehousePickFixture(db){
    var row=(await db.query(
      "select count(*)::int as n from warehouse_pick " +
      "where master_fn='M1' and company_fn='C-SG' and doc_no='PICK-1'")).rows[0];
    if(!row||Number(row.n)===0){
      await execBootAsset(db, 'erp-system-demo-picks.sql');
    }
  }

  async function ensureManufacturingFixture(db){
    /* The fixture is entirely guarded by NOT EXISTS, so replay it on every
       boot. This also tops up newly required manufacturing accounts or
       snapshots in a persistent IndexedDB created by an earlier v9 build. */
    await execBootAsset(db, 'erp-system-demo-manufacturing.sql');
  }

  async function ensureQualityFixture(db){
    await execBootAsset(db, 'erp-system-demo-quality.sql');
  }

  async function ensureSalesFrontFixture(db){
    await execBootAsset(db, 'erp-system-demo-sales-front.sql');
  }

  async function ensureSalesDeliveryFixture(db){
    await execBootAsset(db, 'erp-system-demo-sales-delivery.sql');
  }

  async function ensureSalesReturnFixture(db){
    await execBootAsset(db, 'erp-system-demo-sales-return.sql');
  }

  async function ensureSalesDebitFixture(db){
    await execBootAsset(db, 'erp-system-demo-sales-debit.sql');
  }

  async function ensureSalesPricingFixture(db){
    await execBootAsset(db, 'erp-system-demo-sales-pricing.sql');
  }

  async function ensureSalesCreditFixture(db){
    await execBootAsset(db, 'erp-system-demo-sales-credit.sql');
  }

  async function demoWorkspaceCompanies(db,email){
    return (await db.query(
      'select distinct c.company_fn from app_user u '+
      'join user_company_role membership on membership.user_id=u.user_id '+
      'join company c on c.company_fn=membership.company_fn and c.master_fn=u.master_fn '+
      'join role r on r.role_id=membership.role_id and r.master_fn=u.master_fn '+
      'and (r.company_fn=c.company_fn or r.company_fn is null) '+
      'where u.master_fn=$1 and lower(u.email)=$2 and u.is_active=true '+
      "and u.identity_kind='human' and u.login_enabled=true and u.account_state<>'offboarded' "+
      'and membership.revoked_at is null and membership.valid_from<=current_timestamp '+
      'and (membership.valid_until is null or membership.valid_until>current_timestamp) '+
      'order by c.company_fn',[SCOPE.masterFn,email])).rows.map(function(row){ return row.company_fn; });
  }

  async function restoreDemoWorkspace(db){
    var email='',preferredCompany='';
    try{
      email=String(localStorage.getItem('aria-active-user-email')||'').trim().toLowerCase();
      preferredCompany=localStorage.getItem('aria-active-company-fn')||'';
    }catch{}
    if(!email) return;
    var companies=await demoWorkspaceCompanies(db,email);
    if(!companies.length){
      try{ localStorage.removeItem('aria-demo-auth'); }catch{}
      return;
    }
    SCOPE.companyFn=companies.includes(preferredCompany)?preferredCompany
      :(companies.includes(SCOPE.companyFn)?SCOPE.companyFn:companies[0]);
    try{ localStorage.setItem('aria-active-company-fn',SCOPE.companyFn); }catch{}
  }

  /* Read everything the Aria screens need, tenant-scoped, numbers cast in SQL. */
  async function readPayload(db){
    await restoreDemoWorkspace(db);
    async function rows(sql){ return (await db.query(sql)).rows; }
    /* alias-qualified tenant scope, safe inside joins */
    function w(a){ return a + ".master_fn='" + SCOPE.masterFn + "'"; }
    function wc(a){ return w(a) + " and " + a + ".company_fn='" + SCOPE.companyFn + "'"; }

    var master = (await db.query('select master_fn, name, login_code from master where master_fn=$1',[SCOPE.masterFn])).rows[0];
    if(master) master.pomelo_company_id=await state.runtime.commands.getDemoPomeloCompanyIdWithin(state.runtime.createOrm(db),SCOPE.masterFn);
    var companies = await rows(
      "select company_fn, master_fn, name, country, currency, tax_regime, locale, time_zone " +
      "from company where " + w('company') + " order by company_fn");
    /* Password hashes stay inside the login query and are never copied into the
       screen payload. Account lifecycle flags remain session metadata for
       compatibility and credential-handoff policy; new accounts are active immediately. */
    var users = await rows(
      "select u.user_id, u.username, u.email, u.full_name, u.language, " +
      "u.password_change_required, u.initial_password_expires_at, u.account_state, " +
      "false as is_superadmin, " +
      "coalesce(bool_or(r.source_template_key = 'company_owner'), false) as is_company_owner, " +
      "coalesce(array_agg(distinct r.name) filter (where r.name is not null), '{}') as roles, " +
      "coalesce(array_agg(distinct rp.permission_key) filter (where rp.allowed), '{}') as permissions, " +
      "'{}'::text[] as companies " +
      "from app_user u join user_company_role ucr on ucr.user_id = u.user_id and ucr.company_fn='" + SCOPE.companyFn + "' " +
      'and ucr.revoked_at is null and ucr.valid_from<=current_timestamp '+
      'and (ucr.valid_until is null or ucr.valid_until>current_timestamp) '+
      "join role r on r.role_id = ucr.role_id and r.master_fn=u.master_fn " +
      "and (r.company_fn=ucr.company_fn or r.company_fn is null) " +
      "left join role_permission rp on rp.role_id = r.role_id and rp.master_fn=u.master_fn " +
      "where " + w('u') + " and u.is_active and u.identity_kind='human' and u.login_enabled=true and u.account_state<>'offboarded' " +
      "group by u.user_id, u.username, u.email, u.full_name, u.language, " +
      "u.password_change_required, u.initial_password_expires_at, u.account_state order by u.user_id");
    for(var userIndex=0;userIndex<users.length;userIndex++){
      users[userIndex].companies=await demoWorkspaceCompanies(db,users[userIndex].email);
    }
    var products = await rows(
      "select p.id, p.company_fn, p.sku, p.name, p.uom, p.standard_cost::float as standard_cost, " +
      "p.average_cost::float as average_cost, " +
      "p.tracking_type, coalesce(sum(s.qty),0)::float as on_hand " +
      "from product p left join stock_level s on s.product_id = p.id " +
      "where " + w('p') + " group by p.id, p.company_fn, p.sku, p.name, p.uom, " +
      "p.standard_cost, p.average_cost, p.tracking_type order by p.id");
    var warehouses = await rows(
      "select id, company_fn, code, name from warehouse where " + wc('warehouse') + " order by code");
    var stockLevels = await rows(
      "select s.id, s.product_id, s.warehouse_id, s.qty::float as qty " +
      "from stock_level s where " + wc('s') + " order by s.product_id, s.warehouse_id");
    var bins = await rows(
      "select id, warehouse_id, code, name, is_system, is_active " +
      "from warehouse_bin where " + wc('warehouse_bin') + " order by warehouse_id, code");
    var lots = await rows(
      "select id, product_id, lot_no, manufactured_date::text as manufactured_date, " +
      "expiry_date::text as expiry_date, quality_status from inventory_lot " +
      "where " + wc('inventory_lot') + " order by id");
    var serials = await rows(
      "select id, product_id, serial_no, lot_id, status from inventory_serial " +
      "where " + wc('inventory_serial') + " order by id");
    var locationBalances = await rows(
      "select id, product_id, warehouse_id, bin_id, tracking_key, lot_id, serial_id, " +
      "qty::float as qty from stock_location_balance where " + wc('stock_location_balance') +
      " order by product_id, warehouse_id, bin_id, tracking_key");
    var customers = await rows(
      "select c.id, c.code, c.name, coalesce(sum(case when i.status in ('unpaid','partially_paid') then i.total_amount - i.applied_amount end),0)::float as balance " +
      "from customer c left join invoice i on i.customer_id = c.id " +
      "where " + wc('c') + " group by c.id, c.code, c.name order by c.id");
    var accounts = await rows(
      "select a.id, a.code, a.name, a.type, coalesce(sum(g.debit),0)::float as debit, " +
      "coalesce(sum(g.credit),0)::float as credit " +
      "from account a left join gl_entry g on g.account_id = a.id " +
      "where " + wc('a') + " group by a.id, a.code, a.name, a.type order by a.code");
    var taxRules = await rows(
      "select company_fn, tax_regime, tax_code, rate::float as rate, valid_from::text as valid_from, " +
      "valid_to::text as valid_to from tax_rule where " + w('tax_rule') + " order by company_fn, tax_code, valid_from");
    var orders = await rows(
      "select o.id, o.doc_no, o.status, o.order_date::text as order_date, o.currency, " +
      "o.net_amount::float as net, o.tax_amount::float as tax, o.total_amount::float as total, " +
      "c.name as customer, c.code as customer_code, " +
      "(select count(*)::int from sales_order_line l where l.order_id = o.id) as line_count " +
      "from sales_order o join customer c on c.id = o.customer_id " +
      "where " + wc('o') + " order by o.id");
    var orderLines = await rows(
      "select l.order_id, l.line_no, l.line_type, l.product_id, coalesce(p.sku,'') as sku, " +
      "coalesce(l.description,p.name,'') as name, coalesce(l.uom,p.uom,'unit') as uom, l.qty::float as qty, " +
      "l.unit_price::float as unit_price, l.net_amount::float as net, " +
      "l.tax_rate::float as tax_rate, l.tax_amount::float as tax, " +
      "coalesce((select sum(s.qty) from stock_level s where s.product_id = l.product_id),0)::float as avail " +
      "from sales_order_line l left join product p on p.id = l.product_id " +
      "where " + wc('l') + " order by l.order_id, l.line_no");
    var salesOrderApprovals = await rows(
      "select approval.id, approval.order_id, approval.status, approval.submitted_at::text as submitted_at, " +
      "orders.doc_no, orders.total_amount::float as total, customer.name as requested_by " +
      "from sales_order_approval approval join sales_order orders on orders.id=approval.order_id " +
      "join customer on customer.id=orders.customer_id where " + wc('approval') +
      " order by approval.submitted_at, approval.id");
    var invoices = await rows(
      "select i.doc_no, i.status, i.invoice_date::text as invoice_date, i.currency, " +
      "i.net_amount::float as net, i.tax_amount::float as tax, i.total_amount::float as total, " +
      "c.name as customer, c.code as customer_code, o.doc_no as order_no " +
      "from invoice i join customer c on c.id = i.customer_id " +
      "join sales_order o on o.id = i.order_id where " + wc('i') + " order by i.id");
    var glLegs = await rows(
      "select g.journal_ref, g.posted_at::text as posted_at, a.code, a.name, g.debit::float as debit, g.credit::float as credit, g.memo " +
      "from gl_entry g join account a on a.id = g.account_id " +
      "where " + wc('g') + " order by g.id");
    var movements = await rows(
      "select m.id, m.qty::float as qty, m.direction, m.ref_type, m.ref_id, m.moved_at::text as moved_at, " +
      "p.sku, p.name, w.code as warehouse " +
      "from stock_movement m join product p on p.id = m.product_id " +
      "join warehouse w on w.id = m.warehouse_id where " + wc('m') + " order by m.id");

    /* TASK-023: purchasing chain (TASK-022's schema/business logic wired into
       the browser demo). Same shape/conventions as the sales queries above. */
    var suppliers = await rows(
      "select s.id, s.code, s.name, s.updated_at::text as updated_at, coalesce(sum(case when si.status='unpaid' then si.total_amount end),0)::float as balance " +
      "from supplier s left join supplier_invoice si on si.supplier_id = s.id " +
      "where " + wc('s') + " group by s.id, s.code, s.name order by s.id");
    var purchaseOrders = await rows(
      "select po.id, po.version, po.doc_no, po.status, po.order_date::text as order_date, po.currency, " +
      "po.net_amount::float as net, po.tax_amount::float as tax, po.total_amount::float as total, " +
      "s.name as supplier, s.code as supplier_code, " +
      "(select count(*)::int from purchase_order_line l where l.order_id = po.id) as line_count " +
      "from purchase_order po join supplier s on s.id = po.supplier_id " +
      "where " + wc('po') + " order by po.id");
    var purchaseOrderLines = await rows(
      "select l.order_id, l.line_no, p.sku, p.name, p.uom, l.qty::float as qty, " +
      "l.unit_cost::float as unit_cost, l.net_amount::float as net, " +
      "l.tax_rate::float as tax_rate, l.tax_amount::float as tax " +
      "from purchase_order_line l join product p on p.id = l.product_id " +
      "where " + wc('l') + " order by l.order_id, l.line_no");
    var purchaseOrderApprovals = await rows(
      "select approval.id, approval.order_id, approval.status, approval.submitted_at::text as submitted_at, " +
      "orders.doc_no, orders.total_amount::float as total, supplier.name as requested_by " +
      "from purchase_order_approval approval join purchase_order orders on orders.id=approval.order_id " +
      "join supplier on supplier.id=orders.supplier_id where " + wc('approval') +
      " order by approval.submitted_at, approval.id");
    var goodsReceipts = await rows(
      "select gr.id, gr.order_id, gr.warehouse_id, gr.doc_no, gr.received_date::text as received_date, po.doc_no as po_no, " +
      "s.name as supplier, s.code as supplier_code, w.code as warehouse " +
      "from goods_receipt gr join purchase_order po on po.id = gr.order_id " +
      "join supplier s on s.id = po.supplier_id join warehouse w on w.id = gr.warehouse_id " +
      "where " + wc('gr') + " order by gr.id");
    var supplierInvoices = await rows(
      "select si.id, si.version, si.order_id, si.supplier_id, si.project_id, si.doc_no, si.status, si.invoice_date::text as invoice_date, si.currency, si.three_way_match, " +
      "si.net_amount::float as net, si.tax_amount::float as tax, si.total_amount::float as total, " +
      "s.name as supplier, s.code as supplier_code, po.doc_no as po_no " +
      "from supplier_invoice si join supplier s on s.id = si.supplier_id " +
      "join purchase_order po on po.id = si.order_id where " + wc('si') + " order by si.id");
    var leaveApprovals = await rows(
      "select request.id, request.status, request.submitted_at::text as submitted_at, " +
      "employee.employee_no as doc_no, employee.full_name as requested_by, request.days::float as days " +
      "from leave_request request join employee on employee.id=request.employee_id " +
      "where " + wc('request') + " order by request.id");

    /* TASK-028: CRM chain (TASK-027's schema/business logic wired into the
       browser demo). owner is a left join — an opportunity may have no
       owner_user_id set. */
    var opportunities = await rows(
      "select o.id, o.doc_no, o.title, o.value::float as value, o.currency, o.stage, " +
      "o.probability::float as probability, o.close_date::text as close_date, " +
      "c.name as customer, c.code as customer_code, u.full_name as owner_name, u.email as owner_email " +
      "from opportunity o join customer c on c.id = o.customer_id " +
      "left join app_user u on u.user_id = o.owner_user_id " +
      "where " + wc('o') + " order by o.id");
    var modules = await rows(
      "select allocation.module_key, " +
      "(entitlement.enabled and allocation.enabled) as enabled, " +
      "(entitlement.enabled and allocation.enabled and allocation.configured) as configured " +
      "from company_module allocation join master_module entitlement " +
      "on entitlement.master_fn=allocation.master_fn and entitlement.module_key=allocation.module_key " +
      "where " + wc('allocation') + " order by allocation.module_key");

    var setupModuleCatalog = await state.runtime.commands.readSetupModuleCatalogWithin(
      state.runtime.createOrm(db), SCOPE.masterFn);
    var dashboardDate=state.demoPack?.businessDate;
    var financeExceptions=await state.runtime.readDashboardFinanceExceptions(
      state.runtime.createOrm(db),SCOPE,dashboardDate?new Date(dashboardDate+'T12:00:00Z'):new Date(),'UTC');
    return { financeExceptions: financeExceptions, setupModuleCatalog: setupModuleCatalog, master: master, companies: companies, users: users, products: products,
             warehouses: warehouses, stockLevels: stockLevels, bins: bins, lots: lots,
             serials: serials, locationBalances: locationBalances, customers: customers,
             accounts: accounts, taxRules: taxRules, orders: orders, orderLines: orderLines,
             salesOrderApprovals: salesOrderApprovals,
             invoices: invoices, glLegs: glLegs, movements: movements,
             suppliers: suppliers, purchaseOrders: purchaseOrders, purchaseOrderLines: purchaseOrderLines,
             purchaseOrderApprovals: purchaseOrderApprovals,
             goodsReceipts: goodsReceipts, supplierInvoices: supplierInvoices,
             leaveApprovals: leaveApprovals, opportunities: opportunities, modules: modules };
  }

  /* ---------------- static fallback (same canonical values) ---------------- */

  function fallbackPayload(){
    var lines = [
      { order_id: 1, line_no: 1, sku: 'SG-WIDGET', name: 'Widget (SG)', uom: 'unit', qty: 5, unit_price: 10, net: 50, tax_rate: 9, tax: 4.5, avail: 95 },
      { order_id: 1, line_no: 2, sku: 'SG-GADGET', name: 'Gadget (SG)', uom: 'box', qty: 3, unit_price: 20, net: 60, tax_rate: 9, tax: 5.4, avail: 97 },
    ];
    return {
      master: { master_fn: 'M1', name: 'Acme Group' },
      companies: [
        { company_fn: 'C-SG', master_fn: 'M1', name: 'Acme Singapore', country: 'SG', currency: 'SGD', tax_regime: 'GST', locale: 'en', time_zone: 'Asia/Singapore' },
        { company_fn: 'C-MY', master_fn: 'M1', name: 'Acme Malaysia', country: 'MY', currency: 'MYR', tax_regime: 'SST', locale: 'ms', time_zone: 'Asia/Kuala_Lumpur' },
      ],
      users: [
        { user_id: 1, email: 'admin@acme.co', full_name: 'Admin', language: 'zh', is_superadmin: false, is_company_owner: true,
          permissions: ['dashboard.read', 'admin.users.read', 'admin.users.manage', 'admin.roles.read', 'admin.roles.write', 'inventory.read'] },
        { user_id: 2, email: 'viewer@acme.co', full_name: 'Demo Viewer', language: 'en', is_superadmin: false },
      ],
      modules: [
        'sales','purchasing','crm','inventory','warehouse','manufacturing','quality',
        'finance','hr','payroll','project','service','asset','workflow','bi','integration',
      ].map(function(moduleKey){ return {module_key:moduleKey,enabled:true,configured:true}; })
        .concat([{module_key:'expenses_tax',enabled:false,configured:false}]),
      products: [
        { id: 1, company_fn: 'C-SG', sku: 'SG-WIDGET', name: 'Widget (SG)', uom: 'unit', standard_cost: 6.5, tracking_type: 'none', on_hand: 95 },
        { id: 2, company_fn: 'C-SG', sku: 'SG-GADGET', name: 'Gadget (SG)', uom: 'box', standard_cost: 13, tracking_type: 'none', on_hand: 97 },
        { id: 3, company_fn: 'C-MY', sku: 'MY-WIDGET', name: 'Widget (MY)', uom: 'unit', standard_cost: 6, tracking_type: 'none', on_hand: 0 },
      ],
      warehouses: [{ id: 1, company_fn: 'C-SG', code: 'WH-SALES', name: 'Sales Warehouse' }],
      stockLevels: [
        { id: 1, product_id: 1, warehouse_id: 1, qty: 95 },
        { id: 2, product_id: 2, warehouse_id: 1, qty: 97 },
      ],
      bins: [{ id: 1, warehouse_id: 1, code: 'DEFAULT', name: 'Default Bin', is_system: true, is_active: true }],
      lots: [],
      serials: [],
      locationBalances: [
        { id: 1, product_id: 1, warehouse_id: 1, bin_id: 1, tracking_key: 'none', lot_id: null, serial_id: null, qty: 95 },
        { id: 2, product_id: 2, warehouse_id: 1, bin_id: 1, tracking_key: 'none', lot_id: null, serial_id: null, qty: 97 },
      ],
      customers: [{ id: 1, code: 'CUST1', name: 'Beta Pte Ltd', balance: 119.9 }],
      accounts: [
        { id: 1, code: '1100', name: 'Accounts Receivable', type: 'asset', debit: 119.9, credit: 0 },
        { id: 3, code: '2200', name: 'GST Output Tax', type: 'liability', debit: 0, credit: 9.9 },
        { id: 2, code: '4000', name: 'Revenue', type: 'income', debit: 0, credit: 110 },
      ],
      taxRules: [
        { company_fn: 'C-MY', tax_regime: 'SST', tax_code: 'SV', rate: 8, valid_from: '2025-07-01', valid_to: null },
        { company_fn: 'C-SG', tax_regime: 'GST', tax_code: 'SR', rate: 8, valid_from: '2023-01-01', valid_to: '2024-01-01' },
        { company_fn: 'C-SG', tax_regime: 'GST', tax_code: 'SR', rate: 9, valid_from: '2024-01-01', valid_to: null },
      ],
      orders: [{ id: 1, doc_no: 'SO-1', status: 'confirmed', order_date: '2024-06-01', currency: 'SGD',
                 net: 110, tax: 9.9, total: 119.9, customer: 'Beta Pte Ltd', customer_code: 'CUST1', line_count: 2 }],
      orderLines: lines,
      invoices: [{ doc_no: 'INV-SO-1', status: 'unpaid', invoice_date: '2024-06-01', currency: 'SGD',
                   net: 110, tax: 9.9, total: 119.9, customer: 'Beta Pte Ltd', customer_code: 'CUST1', order_no: 'SO-1' }],
      glLegs: [
        { journal_ref: 'INV-SO-1', posted_at: '2024-06-01T00:00:00Z', code: '1100', name: 'Accounts Receivable', debit: 119.9, credit: 0, memo: 'AR' },
        { journal_ref: 'INV-SO-1', posted_at: '2024-06-01T00:00:00Z', code: '4000', name: 'Revenue', debit: 0, credit: 110, memo: 'Revenue' },
        { journal_ref: 'INV-SO-1', posted_at: '2024-06-01T00:00:00Z', code: '2200', name: 'GST Output Tax', debit: 0, credit: 9.9, memo: 'Output tax' },
      ],
      movements: [
        { id: 1, qty: 5, direction: 'out', ref_type: 'sales_order', ref_id: 1, moved_at: '2024-06-01 09:00', sku: 'SG-WIDGET', name: 'Widget (SG)', warehouse: 'WH-SALES' },
        { id: 2, qty: 3, direction: 'out', ref_type: 'sales_order', ref_id: 1, moved_at: '2024-06-01 09:00', sku: 'SG-GADGET', name: 'Gadget (SG)', warehouse: 'WH-SALES' },
      ],
      suppliers: [{ id: 1, code: 'SUPP1', name: 'Gamma Supplies Pte Ltd', balance: 0 }],
      purchaseOrders: [{ id: 1, doc_no: 'PO-1', status: 'received', order_date: '2024-06-01', currency: 'SGD',
                          net: 120, tax: 10.8, total: 130.8, supplier: 'Gamma Supplies Pte Ltd', supplier_code: 'SUPP1', line_count: 1 }],
      purchaseOrderLines: [
        { order_id: 1, line_no: 1, sku: 'SG-WIDGET', name: 'Widget (SG)', uom: 'unit', qty: 20, unit_cost: 6, net: 120, tax_rate: 9, tax: 10.8 },
      ],
      goodsReceipts: [{ id: 1, order_id: 1, warehouse_id: 1, doc_no: 'GR-1', received_date: '2024-06-05', po_no: 'PO-1',
                         supplier: 'Gamma Supplies Pte Ltd', supplier_code: 'SUPP1', warehouse: 'WH-SALES' }],
      supplierInvoices: [{ id: 1, version: 1, order_id: 1, supplier_id: 1, project_id: null, doc_no: 'SINV-1', status: 'unpaid', invoice_date: '2024-06-06', currency: 'SGD',
                            net: 120, tax: 10.8, total: 130.8, supplier: 'Gamma Supplies Pte Ltd', supplier_code: 'SUPP1', po_no: 'PO-1' }],
      opportunities: [{ id: 1, doc_no: 'OPP-1', title: 'Widget supply expansion', value: 5000, currency: 'SGD',
                         stage: 'negotiation', probability: 75, close_date: '2024-06-15',
                         customer: 'Beta Pte Ltd', customer_code: 'CUST1', owner_name: 'Admin', owner_email: 'admin@acme.co' }],
    };
  }

  /* ---------------- payload → Aria DB mapping ---------------- */

  function applyData(d, mode){
    state.setupModuleCatalog = Array.isArray(d.setupModuleCatalog) ? d.setupModuleCatalog : [];
    state.mode = mode;
    var activeCompany = d.companies.filter(function(c){ return c.company_fn === SCOPE.companyFn; })[0] || d.companies[0];
    /* fallback keeps applyData() safe for a freshly wizard-created company that
       has no customers yet — every beta.* use below is a display string, never
       a query key, so a stub is enough (no crash on an empty company). */
    var beta = d.customers[0] || { id: null, code: '—', name: 'No customers yet', balance: 0 };
    var confirmed = d.orders.filter(function(o){ return o.status === 'confirmed'; });
    var so = confirmed[0] || d.orders[0];
    var inv = d.invoices[0];
    var soLines = so ? d.orderLines.filter(function(l){ return l.order_id === so.id; }) : [];
    var orderNet = so ? so.net : 0;
    var orderTotal = so ? so.total : 0;

    DB.erpSystem = {
      source: 'ERP-System canonical demo seed',
      schema: 'src/data/schema (drizzle/0000_init.sql)',
      seed: 'src/data/seed.ts seedDemo() (runs directly, no SQL mirror)',
      transactionProof: 'web/public/db/erp-system-demo-txn.sql (mirrors src/demo.ts)',
      demoPack: state.demoPack,
      demoPackAvailable: state.demoPackAvailable,
      dataMode: mode,                          // 'pglite' | 'fallback'
      scope: SCOPE,
      master: d.master,
      companies: d.companies,
      modules: d.modules || [],
      users: d.users,
      products: d.products,
      warehouses: d.warehouses || [],
      stockLevels: d.stockLevels || [],
      bins: d.bins || [],
      lots: d.lots || [],
      serials: d.serials || [],
      locationBalances: d.locationBalances || [],
      customers: d.customers,
      accounts: d.accounts,
      taxRules: d.taxRules,
      suppliers: d.suppliers,
    };

    DB.company = {
      name: activeCompany.name,
      country: activeCompany.country,
      branch: activeCompany.country === 'MY' ? 'Kuala Lumpur HQ' : 'Singapore HQ',
      currency: activeCompany.currency,
      taxRegime: activeCompany.tax_regime,
      timeZone: activeCompany.time_zone || (activeCompany.country === 'MY' ? 'Asia/Kuala_Lumpur' : 'Asia/Singapore'),
      period: 'FY2026 · P06',
      periodLabel: 'June 2026',
      env: 'DEMO',
    };

    /* Default to a showcase owner only before an identity has been selected.
       An unavailable selected account must never inherit another user's role. */
    var activeUserEmail = null;
    try { activeUserEmail = localStorage.getItem('aria-active-user-email'); } catch {}
    var activeUser = (activeUserEmail
      ? (d.users || []).find(function(u){ return String(u.email||'').toLowerCase() === activeUserEmail.toLowerCase(); })
      : (d.users || []).find(function(u){ return u.is_company_owner; }) || (d.users || [])[0])
      || { email: activeUserEmail || 'admin@acme.co', full_name: activeUserEmail || 'Admin',
        is_superadmin: false, is_company_owner: false, permissions: [] };
    var userDisplayName = activeUser.full_name || activeUser.email;
    state.activeUserId = activeUser.user_id || null;
    var impersonatorEmail = null;
    try { impersonatorEmail = localStorage.getItem(DEMO_IMPERSONATOR_KEY); } catch {}
    DB.user = {
      userId: state.activeUserId,
      name: userDisplayName,
      email: activeUser.email,
      initials: (userDisplayName.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2)
        .map(function(w){ return w[0]; }).join('').toUpperCase()) || 'U',
      role: impersonatorEmail ? 'Employee workspace' : (activeUser.is_company_owner ? 'Company Owner' : ((activeUser.roles||[]).join(' + ')||'Employee')),
      is_company_owner: Boolean(activeUser.is_company_owner),
      impersonating: !!impersonatorEmail,
      impersonatorEmail: impersonatorEmail || '',
      permissionKeys: activeUser.permissions || [],
      companyFns: activeUser.companies||[],
      perms: {
        post: (activeUser.permissions || []).some(function(key){ return /\.post$/.test(key); }),
        approve: (activeUser.permissions || []).some(function(key){ return /\.approve$/.test(key); }),
        salaryView: (activeUser.permissions || []).includes('payroll.read'),
        costView: (activeUser.permissions || []).includes('finance.read'),
      },
    };
    var currencySymbols = { SGD: 'S$', MYR: 'RM', USD: '$' };
    money = function erpSystemMoney(n, cur){
      if (n == null) return '-';
      var code = cur || DB.company.currency || 'SGD';
      var symbol = currencySymbols[code] || (code + ' ');
      return symbol + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    money0 = function erpSystemMoney0(n){
      var symbol = currencySymbols[DB.company.currency] || (DB.company.currency + ' ');
      return symbol + Math.round(n).toLocaleString('en-US');
    };

    /* presentational-only defaults the canonical schema does not model yet */
    var display = {
      'SG-WIDGET': { reorder: 20, roq: 100, cost: 6.5, price: 10, bin: 'SG-A-01' },
      'SG-GADGET': { reorder: 20, roq: 100, cost: 13, price: 20, bin: 'SG-A-02' },
    };

    DB.items = d.products
      .filter(function(p){ return p.company_fn === SCOPE.companyFn; })
      .map(function(p){
        var x = display[p.sku] || { reorder: 0, roq: 0, cost: 0, price: 0, bin: 'SG-A-00' };
        return {
          id: p.id, sku: p.sku, name: p.name, cat: 'Finished Goods', uom: p.uom,
          onHand: p.on_hand, alloc: 0, reorder: x.reorder, roq: x.roq,
          cost: Number(p.average_cost == null ? p.standard_cost || 0 : p.average_cost), trackingType: p.tracking_type || 'none',
          status: p.on_hand <= x.reorder ? 'Reorder' : 'In stock',
          bins: [[x.bin, p.on_hand]],
        };
      });
    DB.customers = d.customers.map(function(c){
      return { code: c.code, name: c.name, terms: 'Net 30', limit: 50000,
               balance: c.balance, overdue: 0, status: 'Active' };
    });
    /* TASK-018: the new-quotation screen's Owner dropdown (screens-quotation-crud.js)
       reads DB.salesReps — was sales-data.js's static prototype roster
       (J. Okafor/L. Tan/M. Silva/Dana Reyes), never overridden here. Use the
       real seeded users instead so the dropdown matches who can actually sign in. */
    DB.salesReps = (d.users || []).map(function(u){ return u.full_name || u.email; }).filter(Boolean);
    if (!DB.salesReps.length) DB.salesReps = [DB.user.name];

    /* TASK-023: purchasing chain (TASK-022's schema/business logic, wired into
       the browser demo for the first time). The canonical schema is deliberately
       minimal (code/name/balance for suppliers; doc/status/date/total for
       orders — no contact/rating/lead-time/buyer/approvers columns), so the
       decorative fields these list screens also render are neutral constants,
       not fake prototype data. suppliers/purchaseOrders/goodsReceipts/
       supplierInvoices are the only purchasing DB.* globals this adapter sets —
       the rest (RFQs, quotations, requisitions, returns, credit/debit notes,
       price lists, landed cost, vendor performance) have no schema yet and
       stay on their original sample data, same as every other still-mock
       module (see docs/STATUS.md). */
    DB.suppliers = (d.suppliers || []).map(function(s){
      return {
        id: s.id, code: s.code, name: s.name, updatedAt: s.updatedAt || s.updated_at || null, contact: '—', phone: '—', email: '—',
        country: activeCompany.country, currency: activeCompany.currency,
        terms: 'Net 30', category: 'General', leadTime: 14, rating: 4.5,
        onTime: 95, approved: true, status: 'Active', balance: s.balance,
      };
    });
    var PO_STATUS_UI = {
      pending_approval: 'Pending Approval', open: 'Approved', received: 'Completed',
      rejected: 'Rejected', cancelled: 'Cancelled',
    };
    DB.purchaseOrders = (d.purchaseOrders || []).map(function(p){
      return {
        id: p.id, version: p.version, rawStatus: p.status,
        no: p.doc_no, supp: p.supplier, suppCode: p.supplier_code,
        date: p.order_date, expect: p.order_date, status: PO_STATUS_UI[p.status] || p.status,
        total: p.total, currency: p.currency, buyer: DB.user.name,
        items: p.line_count, recv: p.status === 'received' ? 100 : 0,
      };
    });
    DB.purchaseOrderLines = (d.purchaseOrderLines || []).map(function(line){
      return {
        id: line.id || line.line_no, orderId: line.order_id, lineNo: line.line_no,
        productId: line.product_id, sku: line.sku, name: line.name, uom: line.uom,
        qty: Number(line.qty || 0), unitCost: Number(line.unit_cost || 0),
        net: Number(line.net || 0), taxCode: line.tax_code || 'SR',
        taxRate: Number(line.tax_rate || 0), tax: Number(line.tax || 0),
      };
    });
    DB.goodsReceipts = (d.goodsReceipts || []).map(function(g){
      return {
        id: g.id, orderId: g.order_id, warehouseId: g.warehouse_id,
        no: g.doc_no, date: g.received_date, po: g.po_no,
        supplier: g.supplier, code: g.supplier_code, warehouse: g.warehouse,
        lines: 1, recvPct: 100, status: 'Posted',
      };
    });
    DB.supplierInvoices = (d.supplierInvoices || []).map(function(i){
      return {
        id: i.id, version: i.version, orderId: i.order_id, supplierId: i.supplier_id, projectId: i.project_id,
        no: i.doc_no, date: i.invoice_date, supplier: i.supplier, code: i.supplier_code,
        po: i.po_no, grn: null, net: i.net, tax: i.tax, total: i.total, currency: i.currency,
        due: i.invoice_date, match: i.three_way_match?'Matched':'Unverified', status: i.status === 'paid' ? 'Paid' : 'Posted',
        rawStatus: i.status, outstanding: i.status === 'unpaid' ? Number(i.total || 0) : 0,
      };
    });

    /* TASK-028: CRM pipeline — same shape screens-crm.js's kanban already
       expects (stage, items:[{no,cust,custCode,title,value,owner,av,clr,
       close,prob}]), just sourced from real opportunity/customer/app_user
       rows instead of data-crm.js's Northwind mock. 'lost' opportunities are
       omitted from the board — the original mock kanban never had a Lost
       column either. Opportunity Detail now exposes the real terminal
       mark-lost action and activity timeline; the board still omits Lost. */
    var CRM_STAGE_UI = { lead: 'Lead', qualified: 'Qualified', proposal: 'Proposal', negotiation: 'Negotiation', won: 'Won' };
    DB.pipeline = Object.keys(CRM_STAGE_UI).map(function(stageKey){
      var items = (d.opportunities || []).filter(function(o){ return o.stage === stageKey; }).map(function(o){
        var ownerName = o.owner_name || o.owner_email || DB.user.name;
        var initials = (ownerName.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2)
          .map(function(w){ return w[0]; }).join('').toUpperCase()) || 'U';
        return {
          no: o.doc_no, cust: o.customer, custCode: o.customer_code, title: o.title,
          value: o.value, currency: o.currency, owner: ownerName, av: initials, clr: '#0a84ff',
          close: o.close_date, prob: o.probability,
        };
      });
      return { stage: CRM_STAGE_UI[stageKey], items: items };
    });

    function linesFor(orderId){
      return d.orderLines.filter(function(l){ return l.order_id === orderId; }).map(function(l){
        return { item: l.sku, name: l.name, qty: l.qty, uom: l.uom, price: l.unit_price, disc: 0, avail: l.avail };
      });
    }
    var uiLines = so ? linesFor(so.id) : [];

    DB.soNow = '2026-06-28';
    DB.salesOrders = d.orders.map(function(o){
      return { no: o.doc_no, cust: o.customer, custCode: o.customer_code, date: o.order_date,
               deliver: o.order_date === '2024-06-01' ? '2024-06-03' : o.order_date,
               status: o.status === 'confirmed' ? 'Closed' : 'Draft',
               total: o.total, currency: o.currency, owner: 'Admin',
               items: o.line_count, done: o.status === 'confirmed' ? o.line_count : 0,
               posted: o.status === 'confirmed', payStatus: o.status === 'confirmed' ? 'Unpaid' : '-' };
    });

    var demoAddr = {
      billTo: { name: beta.name, line1: 'Singapore demo billing address', line2: '', city: 'Singapore', state: '', post: '000000', country: 'Singapore', contact: 'Accounts Payable', email: 'ap@beta.example', tax: 'GST demo' },
      shipTo: { name: beta.name, line1: 'Singapore demo warehouse', line2: '', city: 'Singapore', state: '', post: '000000', country: 'Singapore', contact: 'Goods Inwards', email: 'receiving@beta.example' },
    };
    /* one detail document per order, keyed by doc no — the sales-order screen
       renders these; Confirm runs against drafts via ErpSystemDemo.confirmOrder */
    DB.salesOrderDocs = {};
    d.orders.forEach(function(o){
      var isDraft = o.status !== 'confirmed';
      var ls = linesFor(o.id);
      var firstLine = d.orderLines.filter(function(l){ return l.order_id === o.id; })[0];
      var ratePct = firstLine ? firstLine.tax_rate : 9;
      DB.salesOrderDocs[o.doc_no] = {
        no: o.doc_no, cust: DB.customers[0], date: o.order_date,
        deliver: o.order_date === '2024-06-01' ? '2024-06-03' : o.order_date,
        ref: isDraft ? 'Demo draft order' : 'Canonical demo transaction',
        status: isDraft ? 'Draft' : 'Closed', owner: 'Admin', warehouse: 'WH-SALES',
        currency: o.currency, rate: 1, terms: 'Net 30', lines: ls, discountPct: 0, shipping: 0,
        taxRate: ratePct / 100,
        billTo: demoAddr.billTo, shipTo: demoAddr.shipTo,
        note: isDraft
          ? 'Draft order — Confirm runs the canonical cross-module transaction: stock issue, invoice and GL post atomically (or roll back together).'
          : 'Confirmed by ERP-System demo transaction: stock, invoice and GL are committed atomically.',
        memo: 'Net ' + money(o.net) + ' + ' + ratePct + '% ' + activeCompany.tax_regime + ' ' + money(o.tax) + ' = ' + money(o.total) + '.',
      };
    });
    DB.so0418 = so ? DB.salesOrderDocs[so.doc_no] : null;
    DB.quote0188 = so ? {
      no: 'Q-1', cust: beta.name, code: beta.code, owner: 'Admin',
      date: 'Jun 1, 2024', valid: 'Jun 15, 2024', status: 'Converted', terms: 'Net 30',
      currency: so.currency, taxRate: soLines.length ? soLines[0].tax_rate / 100 : 0.09, shipping: 0,
      contact: { name: 'Accounts Payable', role: 'Finance', email: 'ap@beta.example' },
      lines: uiLines,
    } : null;
    DB.delivery0204 = so ? {
      no: 'DO-1', so: so.doc_no, cust: beta.name, code: beta.code,
      date: 'Jun 2, 2024', warehouse: 'WH-SALES', carrier: 'Demo delivery', tracking: 'DEMO-DO-1',
      weight: '-', packages: 1, status: 'Delivered', eta: 'Jun 3, 2024', picker: 'Admin',
      lines: uiLines.map(function(l){ return { item: l.item, name: l.name, ordered: l.qty, delivered: l.qty, uom: l.uom }; }),
    } : null;
    function addDays(iso, n){
      var t = new Date(iso + 'T00:00:00Z');
      t.setUTCDate(t.getUTCDate() + n);
      return t.toISOString().slice(0, 10);
    }
    /* one invoice document per generated invoice, keyed by doc no */
    DB.salesInvoiceDocs = {};
    d.invoices.forEach(function(i){
      var ord = d.orders.filter(function(o){ return o.doc_no === i.order_no; })[0];
      var fl = ord ? d.orderLines.filter(function(l){ return l.order_id === ord.id; })[0] : null;
      DB.salesInvoiceDocs[i.doc_no] = {
        no: i.doc_no, so: i.order_no, do: i.order_no === 'SO-1' ? 'DO-1' : '—',
        cust: i.customer, code: i.customer_code,
        date: i.invoice_date, due: addDays(i.invoice_date, 30), terms: 'Net 30', currency: i.currency,
        taxRate: (fl ? fl.tax_rate : 9) / 100, shipping: 0,
        status: 'Posted', paid: 0, owner: 'Admin', custBalance: beta.balance, custLimit: 50000,
        lines: ord ? linesFor(ord.id) : [],
      };
    });
    DB.invoice0331 = inv ? DB.salesInvoiceDocs[inv.doc_no] : null;
    DB.quotations = so ? [
      { no: 'Q-1', date: so.order_date, cust: beta.name, custCode: beta.code, valid: '2024-06-15',
        owner: 'Admin', total: orderTotal, prob: 100, status: 'Converted', doc: true },
    ] : [];
    DB.deliveries = so ? [
      { no: 'DO-1', date: '2024-06-02', cust: beta.name, custCode: beta.code, so: so.doc_no,
        warehouse: 'WH-SALES', carrier: 'Demo delivery', items: uiLines.length, done: uiLines.length,
        status: 'Delivered', doc: true },
    ] : [];
    DB.salesInvoices = d.invoices.map(function(i){
      return { no: i.doc_no, date: i.invoice_date, due: addDays(i.invoice_date, 30), cust: i.customer,
               custCode: i.customer_code, so: i.order_no, total: i.total, paid: 0,
               status: 'Posted', doc: true };
    });
    DB.enquiries = [
      { no: 'ENQ-1', date: '2026-06-28', cust: beta.name, custCode: beta.code,
        subject: 'Demo reorder enquiry', channel: 'Demo', owner: 'Admin', value: orderNet, status: 'New' },
    ];

    /* movements: reconstruct running balance per SKU backwards from current on-hand */
    var onHandBySku = {};
    d.products.forEach(function(p){ onHandBySku[p.sku] = p.on_hand; });
    var delta = {};
    d.movements.forEach(function(m){
      delta[m.sku] = (delta[m.sku] || 0) + (m.direction === 'out' ? m.qty : -m.qty);
    });
    var running = {};
    Object.keys(delta).forEach(function(sku){ running[sku] = (onHandBySku[sku] || 0) + delta[sku]; });
    DB.movements = d.movements.map(function(m, i){
      running[m.sku] += (m.direction === 'out' ? -m.qty : m.qty);
      return {
        no: 'SM-' + (m.ref_type === 'sales_order' ? 'SO-' + m.ref_id + '-' + (i + 1) : m.id),
        date: String(m.moved_at).slice(0, 16).replace('T', ' '),
        item: m.sku, name: m.name,
        type: m.direction === 'out' ? 'Goods Issue' : 'Goods Receipt',
        ref: m.ref_type === 'sales_order' && so ? so.doc_no : (m.ref_type || '-'),
        qty: m.direction === 'out' ? -m.qty : m.qty,
        bal: running[m.sku], by: 'System', wh: m.warehouse,
      };
    });
    DB.valuation = [
      { cat: 'Finished Goods', items: DB.items.map(function(it){ return { sku: it.sku, name: it.name, qty: it.onHand, cost: it.cost }; }) },
    ];

    /* GL from gl_entry / account aggregates */
    var typeGroup = { asset: 'Assets', liability: 'Liabilities', equity: 'Equity', income: 'Income', expense: 'Expenses' };
    var groups = {};
    d.accounts.forEach(function(a){
      var g = typeGroup[a.type] || a.type;
      (groups[g] = groups[g] || []).push({
        code: a.code, name: a.name,
        mvt: Math.max(a.debit, a.credit), bal: Math.abs(a.debit - a.credit),
        dc: a.debit >= a.credit ? 'Dr' : 'Cr',
      });
    });
    DB.coa = Object.keys(groups).map(function(g){ return { grp: g, accts: groups[g] }; });

    var journalRefs = [];
    d.glLegs.forEach(function(l){ if (journalRefs.indexOf(l.journal_ref) < 0) journalRefs.push(l.journal_ref); });
    function journalDate(ref){
      var i = d.invoices.filter(function(x){ return x.doc_no === ref; })[0];
      return i ? i.invoice_date : (so ? so.order_date : '');
    }
    DB.journals = journalRefs.map(function(ref){
      var legs = d.glLegs.filter(function(l){ return l.journal_ref === ref; });
      var dr = legs.reduce(function(s, l){ return s + l.debit; }, 0);
      return { no: ref, date: journalDate(ref), memo: 'Post sales invoice ' + ref.replace(/^INV-/, ''),
               status: 'Posted', dr: Math.round(dr * 100) / 100, period: 'P06', by: 'System' };
    });
    /* one journal document per posting, keyed by journal ref */
    DB.journalDocs = {};
    journalRefs.forEach(function(ref){
      DB.journalDocs[ref] = {
        no: ref, date: journalDate(ref), memo: 'Post sales invoice ' + ref.replace(/^INV-/, ''),
        period: 'P06', status: 'Posted', by: 'System', source: 'Sales confirmation',
        lines: d.glLegs.filter(function(l){ return l.journal_ref === ref; }).map(function(l){
          return { acct: l.code, name: l.name, dr: l.debit, cr: l.credit,
                   dim: l.memo === 'AR' ? beta.name : (l.memo === 'Revenue' ? 'Sales' : 'GST') };
        }),
      };
    });
    DB.je0611 = journalRefs.length ? DB.journalDocs[journalRefs[0]] : null;
    /* one ledger document per account that has postings, keyed by account code */
    DB.acctLedgerDocs = {};
    d.accounts.forEach(function(a){
      var legs = d.glLegs.filter(function(l){ return l.code === a.code; });
      if (!legs.length) return;
      DB.acctLedgerDocs[a.code] = {
        code: a.code, name: a.name, period: 'FY2026 · P06', open: 0,
        close: Math.round((a.debit - a.credit) * 100) / 100,
        rows: legs.map(function(l){
          return { date: journalDate(l.journal_ref), je: l.journal_ref,
                   memo: l.memo === 'AR' ? 'Invoice ' + beta.name : l.memo, dr: l.debit, cr: l.credit };
        }),
      };
    });
    DB.acctLedger = DB.acctLedgerDocs['1100'] || null;
    DB.bankRec = {
      account: 'Demo operating account', period: 'June 2026', stmtClose: 842000, bookClose: 842000,
      lines: [{ date: 'Jun 01', desc: 'Opening demo balance', amount: 842000, je: 'OPENING', matched: true }],
    };
    var revAcct = d.accounts.filter(function(a){ return a.code === '4000'; })[0];
    var revenueTotal = revAcct ? Math.round((revAcct.credit - revAcct.debit) * 100) / 100 : orderNet;
    var cashAcct = d.accounts.filter(function(a){ return a.code === '1000'; })[0];
    var companyTimeZone = DB.company.timeZone || 'Asia/Singapore';
    var monthFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: companyTimeZone, year: 'numeric', month: '2-digit' });
    var currentMonth = monthFormatter.format(new Date());
    var monthRevenue = d.glLegs.filter(function(l){
      return l.code === '4000' && l.posted_at && monthFormatter.format(new Date(l.posted_at)) === currentMonth;
    }).reduce(function(sum, l){ return sum + l.credit - l.debit; }, 0);
    DB.arAging = d.customers.map(function(c){
      return { cust: c.name, code: c.code, cur: c.balance, b30: 0, b60: 0, b90: 0, b90p: 0 };
    });

    DB.approvals = (d.salesOrderApprovals || []).filter(function(row){
      return row.status === 'pending';
    }).map(function(row){
      return { no: row.doc_no, kind: 'Sales Order', kindKey: 'dash.approval.salesOrder', who: row.requested_by,
               amt: row.total, age: 'today', ageKey: 'dash.age.today', risk: row.total > 1000 ? 'med' : 'low',
               route: 'so-approvals' };
    }).concat((d.purchaseOrderApprovals || []).filter(function(row){
      return row.status === 'pending';
    }).map(function(row){
      return { no: row.doc_no, kind: 'Purchase Order', kindKey: 'dash.approval.purchaseOrder', who: row.requested_by,
               amt: row.total, age: 'today', ageKey: 'dash.age.today', risk: row.total > 1000 ? 'med' : 'low',
               route: 'po-approvals' };
    }), (d.leaveApprovals || []).filter(function(row){
      return row.status === 'pending';
    }).map(function(row){
      return { no: 'LV-' + row.id, kind: 'Leave Request', kindKey: 'dash.approval.leaveRequest', who: row.requested_by,
               amt: null, age: 'today', ageKey: 'dash.age.today', risk: 'low', route: 'leave-approval' };
    }));
    DB.salesByMonth = [
      { m: 'Jan', val: 0 }, { m: 'Feb', val: 0 }, { m: 'Mar', val: 0 },
      { m: 'Apr', val: 0 }, { m: 'May', val: 0 }, { m: 'Jun', val: revenueTotal },
      { m: 'Jul', val: 220, fc: true }, { m: 'Aug', val: 330, fc: true },
      { m: 'Sep', val: 440, fc: true }, { m: 'Oct', val: 550, fc: true },
      { m: 'Nov', val: 660, fc: true }, { m: 'Dec', val: 770, fc: true },
    ];
    DB.salesByRep = [{ rep: 'Admin', sales: revenueTotal, target: 500, deals: d.invoices.length }];
    DB.topCustomers = [{ cust: beta.name, custCode: beta.code, ytd: revenueTotal, share: 100 }];

    DB.dashboardMetrics = {
      approvals: DB.approvals.length,
      ...d.financeExceptions,
      stockAlerts: DB.items.filter(function(it){ return it.onHand - it.alloc <= it.reorder; }).length,
      openDeliveries: DB.deliveries.filter(function(dd){ return dd.status !== 'Delivered' && dd.status !== 'Cancelled'; }).length,
      goodsReceipts: 0,
      pickTasks: 0,
      leaveRequests: (d.leaveApprovals || []).filter(function(row){ return row.status === 'pending'; }).length,
      openOrderValue: DB.salesOrders.filter(function(o){ return o.status === 'Draft' || o.status === 'Pending Approval'; })
        .reduce(function(sum, o){ return sum + o.total; }, 0),
      cash: cashAcct ? Math.round((cashAcct.debit - cashAcct.credit) * 100) / 100 : 0,
      mtdSales: Math.round(monthRevenue * 100) / 100,
      cleared: 1,
    };

    document.title = 'ERP System - Acme Singapore Demo';
  }

  /* ---------------- boot orchestration ---------------- */

  /* applied/appliedMode track which payload is currently on screen. Normally
     this only fires once. But if the BOOT_TIMEOUT_MS watchdog wins the race
     (slow WASM fetch, big seed, throttled network) and shows fallback data
     FIRST, bootPglite() itself keeps running in the background — when it
     later succeeds, its real data must still replace the fallback so the
     UI is never permanently stuck showing stale/mock values. A fallback ->
     pglite transition is the only override allowed; pglite is never
     replaced once shown. */
  var applied = false;
  var appliedMode = null;
  function applyOnce(payload, mode){
    if (applied && !(appliedMode === 'fallback' && mode === 'pglite')) return;
    applied = true;
    appliedMode = mode;
    applyData(payload, mode);
  }

  async function optionalTopUp(label, run, freshlySeeded){
    try {
      await run();
    } catch (error) {
      if (freshlySeeded) throw error;
      console.warn('Demo sample top-up skipped:',label,error && error.code ? error.code : '');
    }
  }

  async function bootPglite(){
    reportBootProgress(3,'Starting local demo database','Loading PGlite and connecting to IndexedDB…','loading');
    var runtime = await window.ErpDemoRuntimeReady;
    if (!runtime || typeof runtime.openDatabase !== 'function') {
      throw new Error('Bundled ERP demo runtime is unavailable.');
    }
    reportBootProgress(8,'Opening local demo database','Creating the persistent browser connection…','loading');
    var opened = runtime.openDatabase(PG_DATA_DIR);
    var db = opened.client;
    state.db = db;
    state.orm = opened.orm;
    state.runtime = runtime;
    try {
      reportBootProgress(12,'Preparing base demo records','Creating the canonical sample schema when needed…','loading');
      await runtime.preflightDemoBootstrap(db);
      var freshlySeeded = await ensureSeeded(db);
      // Fresh initialization already verified the current structural identity
      // inside the transaction that installed the checked schema asset.
      if(!freshlySeeded){
        reportBootProgress(28,'Checking database compatibility','Applying safe local schema migrations…','loading');
        await runtime.upgradeDemoSchema(db,ensureSchemaUpToDate);
      }
      // Table/column presence and version markers do not prove ON CONFLICT arbiters exist.
      await runtime.ensureDemoUniqueIndexes(db);
      await optionalTopUp('ensureSalesDemoPostingPeriod',function(){ return ensureSalesDemoPostingPeriod(db); },freshlySeeded);
      await optionalTopUp('ensureDemoDrafts',function(){ return ensureDemoDrafts(db); },freshlySeeded);
      reportBootProgress(45,'Loading showcase data','Preparing the deterministic enterprise demo pack…','loading');
      var showcaseLoaded = await ensureShowcasePack(db, freshlySeeded);
      await ensureCompanyReceiptReadFixture(db);
      reportBootProgress(53,'Loading warehouse fixtures','Preparing inventory and picking examples…','loading');
      await optionalTopUp('ensureWarehousePickFixture',function(){ return ensureWarehousePickFixture(db); },freshlySeeded);
      reportBootProgress(61,'Loading manufacturing fixtures','Preparing work orders and production examples…','loading');
      await optionalTopUp('ensureManufacturingFixture',function(){ return ensureManufacturingFixture(db); },freshlySeeded);
      reportBootProgress(68,'Loading quality fixtures','Preparing inspection and quality examples…','loading');
      await optionalTopUp('ensureQualityFixture',function(){ return ensureQualityFixture(db); },freshlySeeded);
      reportBootProgress(75,'Loading sales fixtures','Preparing the sales front workspace…','loading');
      await optionalTopUp('ensureSalesFrontFixture',function(){ return ensureSalesFrontFixture(db); },freshlySeeded);
      reportBootProgress(82,'Loading delivery fixtures','Preparing delivery and fulfillment examples…','loading');
      await optionalTopUp('ensureSalesDeliveryFixture',function(){ return ensureSalesDeliveryFixture(db); },freshlySeeded);
      reportBootProgress(87,'Loading return fixtures','Preparing sales return examples…','loading');
      await optionalTopUp('ensureSalesReturnFixture',function(){ return ensureSalesReturnFixture(db); },freshlySeeded);
      reportBootProgress(91,'Loading debit fixtures','Preparing debit-note examples…','loading');
      await optionalTopUp('ensureSalesDebitFixture',function(){ return ensureSalesDebitFixture(db); },freshlySeeded);
      reportBootProgress(95,'Loading pricing fixtures','Preparing pricing and credit examples…','loading');
      await optionalTopUp('ensureSalesPricingFixture',function(){ return ensureSalesPricingFixture(db); },freshlySeeded);
      await optionalTopUp('ensureSalesCreditFixture',function(){ return ensureSalesCreditFixture(db); },freshlySeeded);
      await db.transaction(async function(tx){
        var orm=runtime.createOrm(tx);
        if(freshlySeeded) await runtime.commands.seedShowcaseTransfersWithin(orm);
        else await runtime.commands.seedDemoCashOpeningWithin(orm);
        await runtime.commands.reconcileDemoInventoryOpeningWithin(orm);
      });
      reportBootProgress(98,'Reading demo workspace','Preparing the sign-in screen…','loading');
      var payload = await db.transaction(readPayload);
      if (!payload.master) throw new Error('PGlite payload empty (no master row)');
      var wasFallback = appliedMode === 'fallback';
      state.initialized = true;
      applyOnce(payload, 'pglite');
      await updateHomeWidgetAccess();
      reportBootProgress(100,'Demo database ready','Your local demo workspace is ready.','ready');
      console.info('[erp-system] demo data source: PGlite (' + PG_DATA_DIR + ')' +
        (freshlySeeded ? ' — freshly seeded' : ' — existing IndexedDB data') +
        (showcaseLoaded ? ' — enterprise showcase pack loaded' : '') +
        (wasFallback ? ' (replacing fallback — late boot)' : ''));
      /* boot() already rendered the current screen off fallback data before
         this resolved late — re-render it so the swap is actually visible
         instead of sitting correct-but-unpainted in DB until the user
         happens to navigate elsewhere. */
      if (wasFallback) {
        if(typeof loadNotifications==='function'&&typeof isSelfServiceOnly==='function'&&!isSelfServiceOnly()){
          loadNotifications().then(function(){
            if(typeof refreshNotifs==='function') refreshNotifs();
          }).catch(function(error){ console.error('Notification load failed',error); });
        }
        var wizardRefreshed = typeof window.refreshSetupWizard === 'function'
          && window.refreshSetupWizard();
        if (!wizardRefreshed && typeof navigate === 'function'
          && typeof CURRENT_ROUTE !== 'undefined' && CURRENT_ROUTE) {
          navigate(CURRENT_ROUTE);
        }
      }
    } catch (e) {
      /* Never leave a failed or stale database writable through completeSetup()
         or another mutation after the UI falls back to static data. */
      state.initialized = false;
      state.db = null;
      state.orm = null;
      state.runtime = null;
      try { await db.close(); } catch {}
      throw e;
    }
  }

  var ready = new Promise(function(resolve){
    var timer = setTimeout(function(){
      console.warn('[erp-system] PGlite boot exceeded ' + BOOT_TIMEOUT_MS + 'ms — using static fallback.');
      applyOnce(fallbackPayload(), 'fallback');
      reportBootProgress(100,'Opening offline demo mode','The bundled demo view is ready while local storage finishes recovering.','fallback');
      resolve();
    }, BOOT_TIMEOUT_MS);
    bootPglite().then(function(){
      clearTimeout(timer);
      resolve();
    }).catch(function(e){
      clearTimeout(timer);
      window.__ERP_DEMO_FAILURE__ = window.ErpDemoDiagnostics?window.ErpDemoDiagnostics.failure(e,window.__ERP_DEMO_PROGRESS__ && window.__ERP_DEMO_PROGRESS__.title):{code:'demo_initialization_failed',stage:'Preparing local demo database',statement:null};
      console.warn('[erp-system] PGlite unavailable — using static fallback.', window.__ERP_DEMO_FAILURE__);
      applyOnce(fallbackPayload(), 'fallback');
      reportBootProgress(100,'Opening offline demo mode','The local demo could not finish starting. Existing data has not been reset.','failed');
      resolve();
    });
  });

  async function updateHomeWidgetAccess(){
    DB.user.homeWidgets=state.activeUserId
      ?await state.runtime.commands.listHomeWidgetAccess(state.orm,{...SCOPE},Number(state.activeUserId))
      :[];
  }

  /* Re-read everything from PGlite and re-apply to the Aria DB contract.
     Call after any write so the next render shows fresh data. */
  async function refresh(){
    if (!state.initialized || !state.db) return null;
    // Use one PGlite transaction for the scoped read instead of synchronizing
    // the browser filesystem after each standalone query.
    var payload = await state.db.transaction(readPayload);
    applyData(payload, 'pglite');
    await updateHomeWidgetAccess();
    return payload;
  }

  /* Confirm an existing DRAFT through the same TypeScript domain command used
     by PostgreSQL. The adapter resolves legacy document/warehouse codes only;
     stock, state, invoice and GL rules live in confirmOrder.ts. */
  async function confirmOrder(docNo){
    if (!state.initialized || state.mode !== 'pglite' || !state.db) throw new Error('Demo database unavailable (offline fallback) — Confirm needs PGlite.');
    var result = await state.db.transaction(async function(tx){
      var o = (await tx.query(
        'select id from sales_order where master_fn=$1 and company_fn=$2 and doc_no=$3',
        [SCOPE.masterFn, SCOPE.companyFn, docNo])).rows[0];
      if (!o) throw new Error('Sales order ' + docNo + ' not found');

      var wh = (await tx.query(
        "select id from warehouse where master_fn=$1 and company_fn=$2 and code='WH-SALES'",
        [SCOPE.masterFn, SCOPE.companyFn])).rows[0];
      if (!wh) throw new Error('Warehouse WH-SALES not found');

      return state.runtime.commands.confirmDraftSalesOrderWithin(
        state.runtime.createOrm(tx),
        SCOPE,
        {
          salesOrderId: o.id,
          warehouseId: wh.id,
        });
    });
    await refresh();
    return result;
  }

  /* Purchasing uses the same bundled TypeScript commands as the server. The
     adapter temporarily resolves legacy screen codes and document numbers,
     then executes each real-world event inside its own PGlite transaction. */

  async function nextDocNo(tx, table, prefix){
    var r = (await tx.query(
      'select count(*)::int as n from ' + table + ' where master_fn=$1 and company_fn=$2',
      [SCOPE.masterFn, SCOPE.companyFn])).rows[0];
    return prefix + '-' + (r.n + 1);
  }

  /* Header + lines with an effective-dated tax snapshot. No stock or GL impact
     yet. Legacy input: { supplierCode, orderDate, currency,
     lines: [{ sku, qty, unitCost, taxCode }] }. */
  async function createPurchaseOrder(input){
    if (!state.initialized || state.mode !== 'pglite' || !state.db) throw new Error('Demo database unavailable (offline fallback) — Create PO needs PGlite.');
    input = input || {};
    var lines = input.lines || [];
    if (!input.supplierCode) throw new Error('Supplier is required.');
    if (!lines.length) throw new Error('At least one order line is required.');

    var result = await state.db.transaction(async function(tx){
      var sup = (await tx.query(
        'select id from supplier where master_fn=$1 and company_fn=$2 and code=$3',
        [SCOPE.masterFn, SCOPE.companyFn, input.supplierCode])).rows[0];
      if (!sup) throw new Error('Supplier ' + input.supplierCode + ' not found');

      var docNo = await nextDocNo(tx, 'purchase_order', 'PO');
      var commandLines = [];
      for (var i = 0; i < lines.length; i++){
        var ln = lines[i];
        var prod = (await tx.query(
          'select id from product where master_fn=$1 and company_fn=$2 and sku=$3',
          [SCOPE.masterFn, SCOPE.companyFn, ln.sku])).rows[0];
        if (!prod) throw new Error('Product ' + ln.sku + ' not found');
        commandLines.push({
          productId: prod.id,
          qty: Number(ln.qty),
          unitCost: Number(ln.unitCost),
          taxCode: ln.taxCode,
        });
      }
      var created = await state.runtime.commands.createPurchaseOrderWithin(
        state.runtime.createOrm(tx),
        SCOPE,
        {
          docNo: docNo,
          supplierId: sup.id,
          orderDate: input.orderDate,
          currency: input.currency || 'SGD',
          lines: commandLines,
        });
      return Object.assign({ docNo: docNo }, created);
    });
    await refresh();
    return result;
  }

  /* Receives EVERY line of a PO in one transaction. Reuses
     WH-SALES (inventory screens aggregate on-hand across warehouses, so this
     is visibly the same stock the sales chain already deducted from — no
     separate purchasing warehouse needed for the demo). Guards against
     receiving the same PO twice inside the shared command. */
  async function receiveGoods(poDocNo){
    if (!state.initialized || state.mode !== 'pglite' || !state.db) throw new Error('Demo database unavailable (offline fallback) — Receive goods needs PGlite.');
    var result = await state.db.transaction(async function(tx){
      var po = (await tx.query(
        'select id from purchase_order where master_fn=$1 and company_fn=$2 and doc_no=$3',
        [SCOPE.masterFn, SCOPE.companyFn, poDocNo])).rows[0];
      if (!po) throw new Error('Purchase order ' + poDocNo + ' not found');

      var wh = (await tx.query(
        "select id from warehouse where master_fn=$1 and company_fn=$2 and code='WH-SALES'",
        [SCOPE.masterFn, SCOPE.companyFn])).rows[0];
      if (!wh) throw new Error('Warehouse WH-SALES not found');

      var docNo = await nextDocNo(tx, 'goods_receipt', 'GR');
      var received = await state.runtime.commands.receiveGoodsWithin(
        state.runtime.createOrm(tx),
        SCOPE,
        {
          purchaseOrderId: po.id,
          warehouseId: wh.id,
          docNo: docNo,
          receivedDate: new Date().toISOString().slice(0, 10),
        });
      return Object.assign({ docNo: docNo }, received);
    });
    await refresh();
    return result;
  }

  /* Balanced GL (Dr Inventory + Dr Input Tax = Cr
     Accounts Payable), gated on the PO already being 'received' — invoicing
     goods you haven't received is rejected inside the shared command. */
  async function postSupplierInvoice(poDocNo,evidence){
    if (!state.initialized || state.mode !== 'pglite' || !state.db) throw new Error('Demo database unavailable (offline fallback) — Post invoice needs PGlite.');
    if(!userHasAnyPermission(['purchasing.write'])) throw new Error('Permission denied');
    var scope={...SCOPE}, actorUserId=Number(state.activeUserId), attempt, result;
    try{
      result = await state.db.transaction(async function(tx){
        var po = (await tx.query(
          'select id from purchase_order where master_fn=$1 and company_fn=$2 and doc_no=$3',
          [scope.masterFn, scope.companyFn, poDocNo])).rows[0];
        if (!po) throw new Error('Purchase order ' + poDocNo + ' not found');

        var docNo = await nextDocNo(tx, 'supplier_invoice', 'SINV');
        attempt={orderId:po.id,docNo:docNo};
        var posted = await state.runtime.commands.postSupplierInvoiceWithin(
          state.runtime.createOrm(tx),
          scope,
          {
            purchaseOrderId: po.id,
            docNo: docNo,
            invoiceDate: new Date().toISOString().slice(0, 10),
            evidence:evidence,
          });
        await state.runtime.commands.appendDemoAudit(state.runtime.createOrm(tx),scope,actorUserId,
          'purchasing/purchase-orders',po.id,'post-invoice',undefined,posted);
        return Object.assign({ docNo: docNo }, posted);
      });
    }catch(error){
      if(attempt) await state.runtime.commands.recordSupplierInvoiceMatchFailure(
        state.orm,scope,actorUserId,attempt.orderId,attempt.docNo,error);
      throw error;
    }
    await refresh();
    return result;
  }

  /* CRM is the first demo vertical migrated to the bundled ESM runtime. Lookup
     and document-number compatibility stay here temporarily, while the writes
     below execute the exact shared TypeScript domain commands used by API mode. */

  /* createOpportunity.ts: a plain insert — stage starts at whatever the
     wizard's kanban-column choice was, no line items yet. */
  async function createOpportunity(input){
    if (!state.initialized || state.mode !== 'pglite' || !state.db) throw new Error('Demo database unavailable (offline fallback) — Create opportunity needs PGlite.');
    var result = await state.db.transaction(async function(tx){
      var cust = (await tx.query(
        'select id from customer where master_fn=$1 and company_fn=$2 and code=$3',
        [SCOPE.masterFn, SCOPE.companyFn, input.customerCode])).rows[0];
      if (!cust) throw new Error('Customer ' + input.customerCode + ' not found');

      var docNo = await nextDocNo(tx, 'opportunity', 'OPP');
      var stageMap = { Lead: 'lead', Qualified: 'qualified', Proposal: 'proposal', Negotiation: 'negotiation' };
      var stage = stageMap[input.stage] || 'lead';

      var created = await state.runtime.commands.createOpportunity(
        state.runtime.createOrm(tx),
        SCOPE,
        {
          docNo: docNo,
          customerId: cust.id,
          title: input.title,
          value: Number(input.value),
          currency: input.currency,
          stage: stage,
          probability: Number(input.probability || 0),
          closeDate: input.closeDate,
        });
      return { opportunityId: created.opportunityId, docNo: docNo };
    });
    await refresh();
    return result;
  }

  /* Conversion composes the shared CRM and sales commands inside this PGlite
     transaction: opportunity lock → order/line → stock → invoice → balanced
     GL → stage update. No browser-side copy of those business writes remains. */
  async function convertOpportunityToSalesOrder(opportunityNo, sku, qty, unitPrice){
    if (!state.initialized || state.mode !== 'pglite' || !state.db) throw new Error('Demo database unavailable (offline fallback) — Convert needs PGlite.');
    var result = await state.db.transaction(async function(tx){
      var opp = (await tx.query(
        'select id from opportunity where master_fn=$1 and company_fn=$2 and doc_no=$3',
        [SCOPE.masterFn, SCOPE.companyFn, opportunityNo])).rows[0];
      if (!opp) throw new Error('Opportunity ' + opportunityNo + ' not found');

      var prod = (await tx.query(
        'select id from product where master_fn=$1 and company_fn=$2 and sku=$3',
        [SCOPE.masterFn, SCOPE.companyFn, sku])).rows[0];
      if (!prod) throw new Error('Product ' + sku + ' not found');

      var wh = (await tx.query(
        "select id from warehouse where master_fn=$1 and company_fn=$2 and code='WH-SALES'",
        [SCOPE.masterFn, SCOPE.companyFn])).rows[0];
      if (!wh) throw new Error('Warehouse WH-SALES not found');

      var today = new Date().toISOString().slice(0, 10);
      var docNo = await nextDocNo(tx, 'sales_order', 'SO-CRM');
      var converted = await state.runtime.commands.convertOpportunityToSalesOrderWithin(
        state.runtime.createOrm(tx),
        SCOPE,
        {
          opportunityId: opp.id,
          docNo: docNo,
          orderDate: today,
          lines: [{
            productId: prod.id,
            warehouseId: wh.id,
            qty: Number(qty),
            unitPrice: Number(unitPrice),
            taxCode: 'SR',
          }],
        });
      return Object.assign({ docNo: docNo }, converted);
    });
    await refresh();
    return result;
  }

  /* Switch the active company scope (topbar company switcher) and re-read.
     Same-master only today — SCOPE.masterFn stays fixed, matching the single-
     org demo model. */
  async function switchCompany(companyFn){
    var db=requireDemoDb();
    if (!companyFn || companyFn === SCOPE.companyFn) return Promise.resolve(null);
    var active=(DB.erpSystem&&DB.erpSystem.users||[]).find(function(user){
      return Number(user.user_id)===Number(state.activeUserId);
    });
    var companies=active?await demoWorkspaceCompanies(db,active.email):[];
    if(!active||!companies.includes(companyFn)){
      return Promise.reject(new Error('This Demo persona has no role in the selected company.'));
    }
    SCOPE.companyFn = companyFn;
    try{ localStorage.setItem('aria-active-company-fn',companyFn); }catch{}
    return refresh();
  }

  /* Persist first-run setup wizard choices through the shared Drizzle command.
     Demo-adapter contract:
     completeSetup({
       masterName, organizationCode, companyName, country,
       adminName, adminUsername, adminEmail, language, moduleKeys
     }) -> { masterFn, organizationCode, companyFn, userId, username }
     Production setup intentionally remains a different zero-user command that
     creates a new master; Demo setup adds a company to the seeded M1 master.
     Password hashing stays in Web Crypto, while all database rules execute in
     completeDemoSetupWithin. Any failure rolls the whole setup back. */
  function setupModuleCatalog(){
    var catalog=state.setupModuleCatalog;
    if(!Array.isArray(catalog)) return [];
    return catalog.map(function(item){
      return {
        key:item.key,
        name:item.name,
        dependencies:Array.isArray(item.dependencies)?item.dependencies.slice():[],
        defaultCompanyAllocated:item.defaultCompanyAllocated===true,
        available:item.available!==false,
      };
    });
  }

  async function completeSetup(input){
    if (!state.initialized || state.mode !== 'pglite' || !state.db) throw new Error('The local demo database is not ready. Setup has not been saved.');
    input = input || {};
    var companyName = String(input.companyName || '').trim();
    var organizationCode = String(input.organizationCode || '').trim().toUpperCase();
    var adminName = String(input.adminName || '').trim();
    var adminUsername = String(input.adminUsername || '').trim().toLowerCase();
    var adminEmail = String(input.adminEmail || '').trim().toLowerCase();
    var adminPassword = String(input.adminPassword || '');
    if (!companyName) throw new Error('Company name is required.');
    if (!/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(organizationCode)) throw new Error('Organization code is invalid.');
    if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(adminUsername)) throw new Error('Admin username is invalid.');
    if (!adminName || !adminEmail) throw new Error('Admin user name and email are required.');
    if (adminPassword.length < 8) throw new Error('Admin password must be at least 8 characters.');
    var adminPasswordHash = await hashPasswordBrowser(adminPassword);
    var country = input.country === 'MY' ? 'MY' : 'SG';
    var masterName = String(input.masterName || '').trim();
    var language = input.language || 'en';
    var slug = companyName.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/(^-+|-+$)/g, '').slice(0, 16) || 'CO';
    var companyFn = 'C-' + slug + '-' + Date.now().toString(36).toUpperCase();

    var result = await state.db.transaction(async function(tx){
      var pomeloCompanyId;
      if(input.pomeloCompanyId){
        pomeloCompanyId=window.PomeloSession.getAccount()?.company_id;
        if(pomeloCompanyId!==input.pomeloCompanyId){
          throw Object.assign(new Error('The Pomelo company changed during setup.'),{code:'pomelo_setup_company_changed'});
        }
      }
      return state.runtime.commands.completeDemoSetupWithin(
        state.runtime.createOrm(tx),
        {
          masterFn: SCOPE.masterFn,
          masterName: masterName,
          organizationCode: organizationCode,
          pomeloCompanyId: pomeloCompanyId,
          companyFn: companyFn,
          companyName: companyName,
          country: country,
          adminName: adminName,
          adminUsername: adminUsername,
          adminEmail: adminEmail,
          adminPasswordHash: adminPasswordHash,
          language: language,
          moduleKeys: input.moduleKeys,
        });
    });
    /* The setup transaction creates a new Company and administrator. Make that
       returned identity the active Demo scope before refresh() re-reads the
       effective module projection; otherwise the adapter would refresh the
       previously selected seeded Company and expose its unrelated modules. */
    if(result&&result.companyFn){
      SCOPE.companyFn=result.companyFn;
      try{
        localStorage.setItem('aria-active-company-fn',result.companyFn);
        localStorage.setItem('aria-active-user-email',adminEmail);
        if(input.pomeloCompanyId && input.pomeloCompanyId===window.PomeloSession.getAccount()?.company_id){
          setDemoSession(adminEmail);
        }
      }catch{}
    }
    await refresh();
    return result;
  }

  async function createStaffAccount(input){
    if(!state.initialized||state.mode!=='pglite'||!state.db) throw new Error('Demo database unavailable — Staff onboarding needs PGlite.');
    input=input||{};
    if(!await state.runtime.commands.hasPermissionWithin(state.orm,SCOPE,Number(state.activeUserId),'hr.write')) throw new Error('HR write permission is required.');
    var initialPassword=newDemoTemporaryPassword();
    var credential={passwordHash:await hashPasswordBrowser(initialPassword),
      credentialEnvelope:await encryptDemoCredential(initialPassword),
      expiresAt:new Date(Date.now()+7*24*60*60*1000)};
    var result=await state.db.transaction(async function(tx){
      var orm=state.runtime.createOrm(tx);
      var draft=await state.runtime.commands.createStaffOnboardingDraftWithin(
        orm,SCOPE,Number(state.activeUserId),{
          employee:input.employee,
          username:String(input.username||''),
          email:String(input.email||''),
          roleIds:(input.roleIds||[]).map(Number),
        });
      return state.runtime.commands.activateStaffOnboardingWithin(
        orm,SCOPE,Number(state.activeUserId),Number(draft.id),Number(draft.version),credential);
    });
    await refresh();
    return result;
  }

  async function cloneRoleTemplate(templateKey,name){
    var data=await requireDemoDb().transaction(async function(tx){
      return state.runtime.commands.cloneRoleTemplateWithin(
        state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),String(templateKey||''),name);
    });
    await refresh();
    return data;
  }
  async function onboardingStatus(){
    var result=await requireDemoDb().query(
      'select * from company_onboarding where master_fn=$1 and company_fn=$2 limit 1',
      [SCOPE.masterFn,SCOPE.companyFn]);
    return {data:result.rows[0]||{status:'live',current_stage:'live',version:1,completed_steps:[]},meta:{demo:true}};
  }

  function deleteDemoDatabase(){
    if(typeof indexedDB==='undefined') return Promise.resolve();
    return new Promise(function(resolve,reject){
      var request=indexedDB.deleteDatabase(PG_IDB_NAME);
      var timeout=setTimeout(function(){
        reject(new Error('The demo database is still open in another tab. Close other Demo tabs and try again.'));
      },10000);
      request.onsuccess=function(){ clearTimeout(timeout); resolve(); };
      request.onerror=function(){ clearTimeout(timeout); reject(request.error||new Error('IndexedDB delete failed.')); };
      /* Keep waiting after a blocked event. The other PGlite connection may
         close moments later; resolving here would reload against stale data. */
      request.onblocked=function(){};
    });
  }

  /* Reset demo: drop the canonical schema, clear the browser session, and
     reload — next boot reseeds the original static demo state. */
  async function reset(){
    reportBootProgress(8,'Resetting local demo database','Closing the current browser database…','reset');
    var schemaDropped=false;
    try {
      if (state.db) {
        reportBootProgress(35,'Resetting local demo database','Dropping local demo records…','reset');
        await state.db.exec('drop schema public cascade; create schema public;');
        schemaDropped=true;
        try { await state.db.close(); } catch {}
        state.initialized=false;
        state.db=null;
        state.orm=null;
        state.runtime=null;
      } else if (typeof indexedDB !== 'undefined') {
        reportBootProgress(65,'Resetting local demo database','Removing the persisted IndexedDB workspace…','reset');
        await deleteDemoDatabase();
      }
    } catch (e) {
      console.warn('[erp-system] reset: drop failed, deleting IndexedDB instead.', e);
      if(!schemaDropped){
        try { await deleteDemoDatabase(); }
        catch(resetError){
          reportBootProgress(0,'Demo reset could not finish',resetError&&resetError.message||'Close other Demo tabs and try again.','reset-error');
          throw resetError;
        }
      }
    }
    try{
      ['aria-demo-auth','aria-active-user-email','aria-active-company-fn',DEMO_IMPERSONATOR_KEY,
       'aria-period','aria-demo-employee-credential-key']
        .forEach(function(key){ localStorage.removeItem(key); });
      /* A static demo reset should return to the first-run wizard so the
         showcase can be configured again from a clean browser state. Device
         preferences and language remain intact. */
      if(typeof clearSetupWizardFlag==='function') clearSetupWizardFlag();
      else localStorage.removeItem('aria-setup-wizard-complete');
    }catch{}
    reportBootProgress(100,'Demo database reset','Reloading the original demo workspace…','reset');
    location.reload();
  }

  /* Demo-mode auth keeps one-click switching for the twelve deterministic
     showcase personas. User-created staff identities use the same PBKDF2
     password authentication as production; accounts are usable on creation. */
  async function needsSetup(){
    if(DB.erpSystem?.master?.pomelo_company_id) return false;
    return (typeof needsSetupWizard === 'function') ? needsSetupWizard() : false;
  }
  async function isSignedIn(){
    return (typeof isDemoSignedIn === 'function') ? isDemoSignedIn() : false;
  }
  function setDemoSession(email, showcasePomeloCompanyId){
    localStorage.removeItem(DEMO_IMPERSONATOR_KEY);
    localStorage.setItem('aria-active-user-email',email);
    localStorage.setItem('aria-demo-auth',JSON.stringify({signedIn:true,email:email,at:new Date().toISOString(),showcasePomeloCompanyId:showcasePomeloCompanyId}));
  }
  function getPomeloSetupBlock(){
    var companyId=DB.erpSystem?.master?.pomelo_company_id;
    if(!companyId||!window.PomeloSession.isSignedIn()) return '';
    if(document.querySelector('meta[name="erp-host"]')?.content==='github-pages') return '';
    var signedInCompanyId=window.PomeloSession.getAccount()?.company_id;
    if(signedInCompanyId===companyId) return '';
    return signedInCompanyId?'mismatch':'account';
  }
  function canUseDemoWorkspace(email){
    return !getPomeloSetupBlock()||DEMO_ONE_CLICK_EMAILS.has(String(email||'').toLowerCase());
  }
  async function login(email,password){
    var trimmed = String(email || '').trim().toLowerCase();
    if(!trimmed) throw new Error('Enter your account email.');
    if(!canUseDemoWorkspace(trimmed)) throw new Error('Invalid email or password.');
    var result=await requireDemoDb().query(
      'select user_id,email,password_hash,password_change_required,initial_password_expires_at,account_state '+
      "from app_user where master_fn=$1 and lower(email)=$2 and is_active=true and identity_kind='human' and login_enabled=true limit 1",
      [SCOPE.masterFn,trimmed]);
    var user=result.rows[0];
    if(!user||user.account_state==='offboarded') throw new Error('Invalid email or password.');
    if(password==null||password===''){
      if(!DEMO_ONE_CLICK_EMAILS.has(trimmed)) throw new Error('Enter this staff account password.');
    }else if(!await verifyPasswordBrowser(String(password),user.password_hash)){
      throw new Error('Invalid email or password.');
    }
    if(!(await demoWorkspaceCompanies(requireDemoDb(),trimmed)).length){
      throw new Error('This account has no active Company role.');
    }
    try {
      setDemoSession(trimmed);
    } catch {}
    return { email: trimmed, passwordChangeRequired:!!user.password_change_required };
  }
  async function openShowcase(){
    if(typeof window.erpDataMode!=='function'||window.erpDataMode()!=='demo') throw new Error('Sample access is available only in the static Demo build.');
    if(!state.initialized||state.mode!=='pglite'||!state.db) throw new Error('The local demo database is not ready.');
    // Authenticate an existing, allowlisted fictional persona. Never create a
    // user, change its rights, overwrite a Company or reset IndexedDB here.
    var companies=await demoWorkspaceCompanies(state.db,'admin@acme.co');
    if(!companies.includes('C-SG')) throw Object.assign(new Error('The sample account no longer has access to the sample Company.'),{code:'demo_sample_access_denied'});
    SCOPE.companyFn='C-SG';
    try{
      var session=window.PomeloSession;
      var companyId=session.isSignedIn()?(session.getAccount()?.company_id||null):undefined;
      setDemoSession('admin@acme.co',companyId);
      localStorage.setItem('aria-active-company-fn','C-SG');
      localStorage.setItem('aria-setup-wizard-complete','1');
    }catch{}
    await refresh();
  }
  async function logout(){
    try {
      localStorage.removeItem('aria-demo-auth');
      localStorage.removeItem(DEMO_IMPERSONATOR_KEY);
    } catch {}
  }
  async function switchUser(email){
    requireDemoDb();
    var trimmed = String(email || '').trim().toLowerCase();
    if (!trimmed) return null;
    if(!canUseDemoWorkspace(trimmed)) throw new Error('Invalid email or password.');
    try { localStorage.setItem('aria-active-user-email', trimmed); } catch {}
    return refresh();
  }

  async function impersonateUser(userId, reason){
    if(localStorage.getItem(DEMO_IMPERSONATOR_KEY)) throw new Error('Return to Company Owner before entering another employee workspace.');
    var target=await requireDemoDb().query('select email from app_user where user_id=$1 and is_active=true limit 1',[Number(userId)]);
    var targetEmail=target.rows[0]&&target.rows[0].email;
    if(!targetEmail) throw new Error('Employee account could not be found.');
    var currentEmail=DB.user&&DB.user.email;
    if(!currentEmail) throw new Error('The current administrator account could not be identified.');
    try{
      localStorage.setItem(DEMO_IMPERSONATOR_KEY,currentEmail);
      localStorage.setItem('aria-active-user-email',String(targetEmail).toLowerCase());
    }catch{}
    await refresh();
    return {userId:Number(userId),reason:String(reason||'')};
  }

  async function employeeWorkspaceTargets(){
    var users=(DB.erpSystem&&DB.erpSystem.users)||[];
    var allowedUserIds=new Set(users.filter(function(user){ return !user.is_company_owner; })
      .map(function(user){ return Number(user.user_id); }));
    var result=await requireDemoDb().query(
      "select e.id as employee_id,e.user_id,e.full_name,e.employee_no,e.department,e.job_title,"+
      "u.username,u.account_state " +
      "from employee e join app_user u on u.user_id=e.user_id " +
      "where e.master_fn=$1 and e.company_fn=$2 and e.is_active and u.is_active and e.user_id is not null " +
      "order by e.full_name",
      [SCOPE.masterFn,SCOPE.companyFn]);
    return {data:result.rows.filter(function(row){ return allowedUserIds.has(Number(row.user_id)); })
      .map(function(row){ return {
        employeeId:Number(row.employee_id),
        userId:Number(row.user_id),
        username:row.username,
        fullName:row.full_name,
        employeeNo:row.employee_no,
        department:row.department,
        jobTitle:row.job_title,
        accountState:row.account_state,
      }; }),meta:{}};
  }

  async function employeeHistory(id,query){
    var numericId=Number(id);
    if(!Number.isSafeInteger(numericId)||numericId<=0) throw new Error('Employee id must be positive.');
    query=query||{};
    var rows=await requireDemoDb().transaction(function(tx){
      return state.runtime.commands.listEntityAudit(
        state.runtime.createOrm(tx),SCOPE,'hr/employees',numericId,
        Math.max(1,Math.min(100,Number(query.limit)||50)));
    });
    return {data:rows,meta:{entity:'hr/employees',entityId:numericId}};
  }

  async function returnToAdmin(){
    var original='';
    try{ original=localStorage.getItem(DEMO_IMPERSONATOR_KEY)||''; }catch{}
    if(!original) throw new Error('This session is not viewing an employee workspace.');
    try{
      localStorage.setItem('aria-active-user-email',original);
      localStorage.removeItem(DEMO_IMPERSONATOR_KEY);
    }catch{}
    await refresh();
    return {email:original};
  }

  /* Formal resource contract used by new screens. Raw table access is strictly
     whitelisted; tenant scope is injected here and cannot be supplied by the
     caller. Existing vertical-slice helpers remain below as compatibility
     methods until every screen has moved to create()/action(). */
  var RESOURCE_TABLES = {
    'inventory/products':'product',
    'inventory/warehouses':'warehouse',
    'inventory/stock-levels':'stock_level',
    'inventory/valuation-layers':'stock_valuation_layer',
    'inventory/stock-movements':'stock_movement',
    'inventory/bins':'warehouse_bin',
    'inventory/lots':'inventory_lot',
    'inventory/serials':'inventory_serial',
    'inventory/location-balances':'stock_location_balance',
    'inventory/adjustments':'inventory_adjustment',
    'inventory/adjustment-lines':'inventory_adjustment_line',
    'inventory/transfers':'stock_transfer',
    'inventory/transfer-lines':'stock_transfer_line',
    'warehouse/picks':'warehouse_pick',
    'warehouse/pick-lines':'warehouse_pick_line',
    'warehouse/reservations':'stock_reservation',
    'sales/customers':'customer',
    'sales/orders':'sales_order',
    'sales/order-approvals':'sales_order_approval',
    'sales/order-lines':'sales_order_line',
    'sales/invoices':'invoice',
    'sales/enquiries':'sales_enquiry',
    'sales/enquiry-lines':'sales_enquiry_line',
    'sales/quotations':'sales_quotation',
    'sales/quotation-lines':'sales_quotation_line',
    'sales/quotation-tax-rules':'tax_rule',
    'sales/deliveries':'sales_delivery',
    'sales/delivery-lines':'sales_delivery_line',
    'sales/returns':'sales_return',
    'sales/return-lines':'sales_return_line',
    'sales/credit-notes':'sales_credit_note',
    'sales/credit-note-lines':'sales_credit_note_line',
    'sales/debit-notes':'sales_debit_note',
    'sales/price-lists':'sales_price_list',
    'sales/price-list-lines':'sales_price_list_line',
    'sales/discount-rules':'sales_discount_rule',
    'sales/credit-profiles':'sales_credit_profile',
    'sales/commission-plans':'sales_commission_plan',
    'sales/commission-runs':'sales_commission_run',
    'sales/commission-lines':'sales_commission_line',
    'sales/commission-sources':'sales_commission_source',
    'finance/accounts':'account',
    'finance/customer-receipts':'customer_receipt',
    'finance/receivable-settlements':'receivable_settlement',
    'finance/gl-entries':'gl_entry',
    'finance/journals':'journal_header',
    'finance/journal-lines':'journal_line',
    'finance/bank-statements':'bank_statement',
    'finance/bank-statement-lines':'bank_statement_line',
    'finance/bank-receipts':'bank_receipt',
    'finance/payment-vouchers':'payment_voucher',
    'finance/payment-voucher-lines':'payment_voucher_line',
    'purchasing/suppliers':'supplier',
    'purchasing/orders':'purchase_order',
    'purchasing/purchase-orders':'purchase_order',
    'purchasing/purchase-order-approvals':'purchase_order_approval',
    'purchasing/purchase-order-lines':'purchase_order_line',
    'purchasing/goods-receipts':'goods_receipt',
    'purchasing/supplier-invoices':'supplier_invoice',
    'purchasing/purchase-returns':'purchase_return',
    'purchasing/purchase-return-lines':'purchase_return_line',
    'purchasing/supplier-credit-notes':'supplier_credit_note',
    'purchasing/supplier-credit-note-lines':'supplier_credit_note_line',
    'purchasing/supplier-debit-notes':'supplier_debit_note',
    'purchasing/landed-costs':'landed_cost',
    'purchasing/landed-cost-lines':'landed_cost_line',
    'purchasing/supplier-price-lists':'supplier_price_list',
    'purchasing/supplier-price-list-lines':'supplier_price_list_line',
    'purchasing/purchase-requisitions':'purchase_requisition',
    'purchasing/purchase-requisition-lines':'purchase_requisition_line',
    'purchasing/rfqs':'purchase_rfq',
    'purchasing/rfq-lines':'purchase_rfq_line',
    'purchasing/rfq-suppliers':'purchase_rfq_supplier',
    'purchasing/supplier-quotations':'supplier_quotation',
    'purchasing/supplier-quotation-lines':'supplier_quotation_line',
    'crm/customers':'customer',
    'crm/opportunities':'opportunity',
    'crm/contacts':'contact',
    'crm/activities':'activity',
    'manufacturing/work-centers':'work_center',
    'manufacturing/boms':'manufacturing_bom',
    'manufacturing/bom-versions':'bom_version',
    'manufacturing/bom-components':'bom_component',
    'manufacturing/routings':'manufacturing_routing',
    'manufacturing/routing-operations':'routing_operation',
    'manufacturing/work-orders':'work_order',
    'manufacturing/work-order-materials':'work_order_material',
    'manufacturing/work-order-operations':'work_order_operation',
    'manufacturing/mrp-runs':'mrp_run',
    'manufacturing/mrp-suggestions':'mrp_suggestion',
    'quality/plans':'quality_inspection_plan',
    'quality/plan-items':'quality_inspection_plan_item',
    'quality/inspections':'quality_inspection',
    'quality/results':'quality_inspection_result',
    'quality/ncrs':'quality_ncr',
    'quality/corrective-actions':'quality_corrective_action',
    'assets/assets':'asset',
    'assets/depreciation-runs':'depreciation_run',
    'assets/depreciation-run-lines':'depreciation_run_line',
    'hr/employees':'employee',
    'hr/leave-requests':'leave_request',
    'payroll/runs':'payroll_run',
    'payroll/run-lines':'payroll_run_line',
    'payroll/leave-types':'leave_type',
    'payroll/leave-policies':'leave_policy_version',
    'payroll/leave-sources':'payroll_leave_source',
    'payroll/run-leave-sources':'payroll_run_leave_source',
    'project/projects':'project',
    'project/progress-claims':'progress_claim',
    'project/time-entries':'project_time_entry',
    'integration/import-jobs':'import_job',
    'integration/import-rows':'import_job_row',
    'integration/import-errors':'import_row_error',
    'service/contracts':'service_contract',
    'service/tickets':'service_ticket',
  };
  function normalizeResource(resource){
    return String(resource||'').replace(/^\/+|\/+$/g,'').replace(/^api\//,'');
  }
  var DEMO_RESOURCE_MODULES={
    assets:'asset',crm:'crm',finance:'finance',hr:'hr',integration:'integration',
    expenses:'expenses_tax',
    inventory:'inventory',manufacturing:'manufacturing',payroll:'payroll',
    project:'project',purchasing:'purchasing',quality:'quality',reporting:'bi',
    sales:'sales',service:'service',warehouse:'warehouse',
  };
  function requireEffectiveModuleForResource(key){
    var moduleKey=DEMO_RESOURCE_MODULES[String(key||'').split('/')[0]];
    if(!moduleKey) return;
    var rows=DB.erpSystem&&Array.isArray(DB.erpSystem.modules)?DB.erpSystem.modules:[];
    var stateRow=rows.find(function(row){
      return String(row&&row.moduleKey||row&&row.module_key||'')===moduleKey;
    });
    if(!stateRow||stateRow.enabled!==true){
      var denied=new Error('The '+moduleKey+' module is not enabled for this organization.');
      denied.code='module_not_enabled';
      throw denied;
    }
  }
  function requireDemoDb(){
    if(!state.initialized||state.mode!=='pglite'||!state.db) throw new Error('Demo database unavailable (offline fallback) — this operation needs PGlite.');
    return state.db;
  }
  function contractRow(row){
    var normalized={};
    Object.keys(row||{}).forEach(function(key){
      normalized[key.replace(/_([a-z])/g,function(_all,letter){ return letter.toUpperCase(); })]=row[key];
    });
    return normalized;
  }
  /* app_user/role/role_permission/audit_log are deliberately NOT in RESOURCE_TABLES
     (see routes/admin.ts's header comment) -- these bespoke branches mirror the
     production /api/admin/* routes instead of the generic table-scoped SQL below. */
  async function listAdminResource(key, query){
    query=query||{};
    if(key==='admin/users'){
      var users = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.listCompanyUsers(state.runtime.createOrm(tx), SCOPE);
      });
      return {data:users,meta:{}};
    }
    if(key==='admin/roles'){
      var roles = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.listRoles(state.runtime.createOrm(tx), SCOPE);
      });
      return {data:roles,meta:{}};
    }
    if(key==='admin/role-templates'){
      return {data:state.runtime.commands.listRoleTemplates(),meta:{immutable:true}};
    }
    if(key==='admin/role-scopes'){
      var roleScopes=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.listRoleScopes(state.runtime.createOrm(tx),SCOPE);
      });
      return {data:roleScopes,meta:{}};
    }
    if(key==='admin/role-permissions'){
      var rolePermissions = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.listRolePermissions(state.runtime.createOrm(tx), SCOPE);
      });
      return {data:rolePermissions,meta:{}};
    }
    if(key==='admin/audit-log'){
      var auditPage = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.listAuditLog(state.runtime.createOrm(tx), SCOPE, {
          limit:query.limit,cursor:query.cursor,
        });
      });
      return {data:auditPage.data,meta:{nextCursor:auditPage.nextCursor}};
    }
    if(key==='admin/modules'){
      var moduleReadDenied=new Error('Commercial module entitlement is managed only from the Platform workspace.');
      moduleReadDenied.code='platform_authority_required';
      throw moduleReadDenied;
    }
    if(key==='admin/master-control'){
      if(getPomeloSetupBlock()){
        throw Object.assign(new Error(t('access.routeTitle')),{code:'permission_denied'});
      }
      var masterControl = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.getMasterControlWithin(state.runtime.createOrm(tx), SCOPE);
      });
      return {data:masterControl,meta:{}};
    }
    if(key==='integration/connectors'){
      var connectors = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.listConnectorsWithin(state.runtime.createOrm(tx), SCOPE);
      });
      return {data:connectors,meta:{}};
    }
    if(key==='settings/overview'){
      var settingsOverview = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.getSystemSettingsWithin(state.runtime.createOrm(tx), SCOPE);
      });
      return {data:settingsOverview,meta:{}};
    }
    return null;
  }
  async function assertReceivableRead(key){
    if(['finance/customer-receipts','finance/receivable-settlements'].includes(key)){
      if(!await state.runtime.commands.hasPermissionWithin(state.orm,SCOPE,Number(state.activeUserId),'finance.read')){
        throw new Error('Permission denied');
      }
    }
  }
  async function list(resource, query){
    var key=normalizeResource(resource);
    requireEffectiveModuleForResource(key);
    await assertReceivableRead(key);
    var adminResult=await listAdminResource(key, query);
    if(adminResult) return adminResult;
    if(key==='account/activity'){
      query=query||{};
      var personalActorUserId=Number(state.activeUserId);
      if(!Number.isSafeInteger(personalActorUserId)||personalActorUserId<=0){
        throw new Error('An authenticated user is required.');
      }
      var activityPage=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.listPersonalActivityWithin(
          state.runtime.createOrm(tx),SCOPE,personalActorUserId,{
            limit:Math.max(1,Math.min(100,Number(query.limit)||50)),
            cursor:Number(query.cursor)||undefined,
          });
      });
      return {data:activityPage.data,meta:{
        nextCursor:activityPage.nextCursor==null?null:String(activityPage.nextCursor),
      }};
    }
    if(key==='account/notifications'){
      query=query||{};
      var notificationActorUserId=Number(state.activeUserId);
      if(!Number.isSafeInteger(notificationActorUserId)||notificationActorUserId<=0){
        throw new Error('An authenticated user is required.');
      }
      var notificationPage=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.listNotificationsWithin(
          state.runtime.createOrm(tx),SCOPE,notificationActorUserId,{
            limit:Math.max(1,Math.min(100,Number(query.limit)||50)),
            cursor:Number(query.cursor)||undefined,
          });
      });
      return {data:notificationPage.data,meta:{
        nextCursor:notificationPage.nextCursor==null?null:String(notificationPage.nextCursor),
      }};
    }
    if(key==='inventory/replenishment'||key==='inventory/warehouse-default'||key==='inventory/valuation'||key==='inventory/valuation-summary'||key==='sales/analytics'||key==='sales/salespeople'||key==='bi/analytics'||key==='integration/events'||key==='integration/import-jobs'||key==='purchasing/vendor-performance'||key==='purchasing/analytics'||key==='purchasing/price-variance'){
      query=query||{};
      var derivedCommand=key==='inventory/replenishment'
        ?state.runtime.commands.listReplenishmentWithin
        :key==='inventory/warehouse-default'
        ?state.runtime.commands.listDefaultWarehouseWithin
        :key==='inventory/valuation'
        ?state.runtime.commands.listStockValuationWithin
        :key==='inventory/valuation-summary'
        ?state.runtime.commands.listStockValuationSummaryWithin
        :key==='sales/analytics'
        ?state.runtime.commands.listSalesAnalyticsWithin
        :key==='sales/salespeople'
        ?state.runtime.commands.listSalespeopleWithin
        :key==='bi/analytics'
        ?state.runtime.commands.listReportingAnalyticsWithin
        :key==='integration/events'
        ?state.runtime.commands.listIntegrationEventsWithin
        :key==='integration/import-jobs'
        ?state.runtime.commands.listCustomerImportJobsWithin
        :key==='purchasing/vendor-performance'
        ?state.runtime.commands.listVendorPerformanceWithin
        :key==='purchasing/analytics'
          ?state.runtime.commands.listPurchasingAnalyticsWithin
          :state.runtime.commands.listPurchasePriceVarianceWithin;
      var performancePage=await requireDemoDb().transaction(function(tx){
        return derivedCommand(
          state.runtime.createOrm(tx),SCOPE,{
            cursor:Number(query.cursor)||0,
            limit:Math.max(1,Math.min(100,Number(query.limit)||50)),
          });
      });
      return {data:performancePage.data,meta:{
        nextCursor:performancePage.nextCursor==null?null:String(performancePage.nextCursor),
      }};
    }
    var table=RESOURCE_TABLES[key];
    if(!table) throw new Error('Unsupported ERP resource: '+key);
    query=query||{};
    var limit=Math.max(1,Math.min(100,Number(query.limit)||50));
    var cursor=Number(query.cursor)||0;
    var params=[SCOPE.masterFn,SCOPE.companyFn,cursor];
    var sql='select * from '+table+
      ' where master_fn=$1 and company_fn=$2 and id>$3';
    if(key==='project/time-entries'){
      var actorUserId=Number(state.activeUserId);
      if(!Number.isSafeInteger(actorUserId)||actorUserId<=0){
        throw new Error('An authenticated user is required.');
      }
      params.push(actorUserId);
      sql+=' and actor_user_id=$'+params.length;
      ['from','to'].forEach(function(filter){
        if(query[filter]==null||query[filter]==='') return;
        var value=String(query[filter]);
        if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(filter+' must use YYYY-MM-DD.');
        var parsedDate=new Date(value+'T00:00:00Z');
        if(Number.isNaN(parsedDate.getTime())||parsedDate.toISOString().slice(0,10)!==value){
          throw new Error(filter+' must be a real calendar date.');
        }
        params.push(value);
        sql+=' and work_date '+(filter==='from'?'>=':'<=')+' $'+params.length;
      });
      if(query.from&&query.to&&String(query.from)>String(query.to)){
        throw new Error('from must be on or before to.');
      }
    }
    var numericFilters={
      'sales/commission-lines':{runId:'run_id'},
      'sales/commission-sources':{runId:'run_id'},
      'sales/quotations':{enquiryId:'enquiry_id',orderId:'order_id',previousRevisionId:'previous_revision_id'},
      'sales/enquiry-lines':{enquiryId:'enquiry_id'},
      'sales/quotation-lines':{quotationId:'quotation_id'},
      'sales/order-lines':{orderId:'order_id'},
      'sales/deliveries':{orderId:'order_id'},
      'sales/delivery-lines':{deliveryId:'delivery_id'},
      'sales/return-lines':{returnId:'return_id'},
      'sales/returns':{deliveryId:'delivery_id',invoiceId:'invoice_id'},
      'sales/invoices':{customerId:'customer_id',orderId:'order_id'},
      'sales/credit-notes':{invoiceId:'invoice_id'},
      'sales/credit-note-lines':{creditNoteId:'credit_note_id'},
      'finance/customer-receipts':{customerId:'customer_id'},
      'finance/receivable-settlements':{invoiceId:'invoice_id',receiptId:'receipt_id',creditNoteId:'credit_note_id'},
      'finance/journal-lines':{journalId:'journal_id'},
      'finance/gl-entries':{accountId:'account_id'},
      'inventory/stock-movements':{refId:'ref_id'},
      'purchasing/purchase-order-lines':{orderId:'order_id'},
      'purchasing/goods-receipts':{orderId:'order_id'},
      'inventory/transfer-lines':{transferId:'transfer_id'},
      'inventory/adjustment-lines':{adjustmentId:'adjustment_id'},
      'inventory/lots':{productId:'product_id'},
      'inventory/serials':{productId:'product_id'},
      'inventory/valuation-layers':{movementId:'movement_id',productId:'product_id'},
      'payroll/run-lines':{runId:'run_id'},
      'finance/bank-statements':{bankAccountId:'bank_account_id'},
      'finance/bank-statement-lines':{statementId:'statement_id'},
      'integration/import-rows':{jobId:'job_id'},
      'integration/import-errors':{jobId:'job_id'},
    }[key]||{};
    Object.keys(numericFilters).forEach(function(filter){
      if(query[filter]==null||query[filter]==='') return;
      var value=Number(query[filter]);
      if(!Number.isSafeInteger(value)||value<=0){
        throw new Error(filter+' must be a positive integer.');
      }
      params.push(value);
      sql+=' and '+numericFilters[filter]+'=$'+params.length;
    });
    var textFilters={
      'sales/orders':{docNo:'doc_no'},
      'sales/invoices':{docNo:'doc_no'},
      'inventory/adjustments':{kind:'kind'},
      'inventory/stock-movements':{refType:'ref_type'},
      'finance/gl-entries':{journalRef:'journal_ref'},
      'finance/journals':{docNo:'doc_no'},
    }[key]||{};
    Object.keys(textFilters).forEach(function(filter){
      if(query[filter]==null||query[filter]==='') return;
      params.push(String(query[filter]));
      sql+=' and '+textFilters[filter]+'=$'+params.length;
    });
    if(key==='sales/customers'&&query.search!=null){
      if(typeof query.search!=='string'||query.search.length>200) throw new Error('search must be a string of up to 200 characters');
      var term=query.search.trim();
      if(term){
        params.push(term);
        var searchParam='$'+params.length+'::text';
        sql+=' and (strpos(lower(name),lower('+searchParam+'))>0 or strpos(lower(code),lower('+searchParam+'))>0)';
      }
    }
    if(query.status!=null&&['sales/invoices','finance/customer-receipts','sales/deliveries','sales/price-lists'].includes(key)){
      params.push(String(query.status));
      sql+=' and status=$'+params.length;
    }
    params.push(limit+1);
    sql+=' order by id asc limit $'+params.length;
    var rows=(await requireDemoDb().query(sql,params)).rows;
    var hasMore=rows.length>limit;
    var data=(hasMore?rows.slice(0,limit):rows).map(contractRow);
    return {data:data,meta:{nextCursor:hasMore?String(data[data.length-1].id):null}};
  }
  async function get(resource,id){
    var key=normalizeResource(resource);
    requireEffectiveModuleForResource(key);
    await assertReceivableRead(key);
    if(key==='hr/employee-accounts'){
      return {data:await state.runtime.commands.readEmployeeAccount(
        state.orm,SCOPE,Number(id)),meta:{}};
    }
    if(key==='hr/employee-leave-balances'){
      return {data:await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.projectEmployeeAnnualLeaveWithin(
          state.runtime.createOrm(tx),SCOPE,Number(id));
      }),meta:{ledger:'append_only'}};
    }
    var table=RESOURCE_TABLES[key];
    if(!table) throw new Error('Unsupported ERP resource: '+key);
    var numericId=Number(id);
    if(!Number.isInteger(numericId)||numericId<=0) throw new Error('Resource id must be a positive integer.');
    var params=[SCOPE.masterFn,SCOPE.companyFn,numericId];
    var sql='select * from '+table+' where master_fn=$1 and company_fn=$2 and id=$3';
    if(key==='project/time-entries'){
      params.push(Number(state.activeUserId));
      sql+=' and actor_user_id=$4';
    }
    var row=(await requireDemoDb().query(sql+' limit 1',params)).rows[0];
    if(!row) throw Object.assign(new Error('ERP resource not found: '+key+'/'+numericId),{status:404});
    return {data:contractRow(row),meta:{}};
  }
  async function getSalesEnquiryAggregate(id){
    var numericId=Number(id);
    if(!Number.isSafeInteger(numericId)||numericId<=0) throw new Error('Resource id must be a positive integer.');
    var aggregate=await requireDemoDb().transaction(function(tx){
      return state.runtime.commands.getSalesEnquiryAggregateWithin(
        state.runtime.createOrm(tx),SCOPE,numericId);
    });
    if(!aggregate) throw new Error('ERP resource not found: sales/enquiries/'+numericId);
    return {data:aggregate,meta:{aggregate:'sales_enquiry',version:aggregate.enquiry.version}};
  }
  /* Best-effort demo audit sink for create()/action() -- see appendDemoAudit's
     comment in erp-demo-runtime-impl.ts. Must never throw: an audit-write failure
     must not undo or block a create/action that already succeeded and already
     called refresh(). Skips admin/* resources: those business-logic functions
     (setUserActiveWithin, createRoleWithin, setRolePermissionWithin,
     createInvitationRecordWithin) already call appendAudit themselves, exactly
     mirroring how routes/admin.ts's production handlers never audit a second
     time either -- only routes/resources.ts's generic route layer (and this
     chokepoint, its demo-mode equivalent) audits on behalf of business logic
     that doesn't audit itself. */
  async function recordDemoAudit(entity, entityId, actionName, before, after){
    if(entity.indexOf('admin/')===0) return;
    try{
      await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.appendDemoAudit(
          state.runtime.createOrm(tx), SCOPE, state.activeUserId, entity, entityId, actionName,
          before, after);
      });
    }catch(e){
      if(typeof console!=='undefined'&&console.warn) console.warn('[erp-system] demo audit write failed', e);
    }
  }
  async function writeReceivable(resource,id,name,payload,key){
    requireEffectiveModuleForResource(resource);
    return requireDemoDb().transaction(function(tx){
      return state.runtime.commands.writeReceivableWithin(
        state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),resource,id,name,payload,key);
    });
  }
  async function create(resource,payload,idempotencyKey){
    var key=normalizeResource(resource);
    if(['finance/customer-receipts','sales/credit-notes'].includes(key)){
      return writeReceivable(key,null,'create',payload,idempotencyKey);
    }
    var result=await createInner(resource,payload);
    var entityId=result&&result.data&&(result.data.id!=null?result.data.id:null);
    if(normalizeResource(resource)!=='inventory/adjustments') await recordDemoAudit(normalizeResource(resource), entityId, 'create');
    return result;
  }
  async function createInner(resource,payload){
    var key=normalizeResource(resource);
    requireEffectiveModuleForResource(key);
    if(key==='integration/import-jobs'){
      var importJob = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createCustomerImportJobWithin(
          state.runtime.createOrm(tx), SCOPE, Number(state.activeUserId), payload);
      });
      return {data:importJob,meta:{}};
    }
    if(key==='admin/roles'){
      var newRole = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createRoleWithin(
          state.runtime.createOrm(tx), SCOPE, state.activeUserId, payload&&payload.name);
      });
      return {data:newRole,meta:{}};
    }
    if(key==='admin/invitations'){
      var newInvitation = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createInvitation(
          state.runtime.createOrm(tx), SCOPE, state.activeUserId, payload);
      });
      return {data:newInvitation,meta:{}};
    }
    if(key==='inventory/products'){
      var newProduct = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createProductWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newProduct,meta:{}};
    }
    if(key==='crm/contacts'){
      var newContact = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createContactWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newContact,meta:{}};
    }
    if(key==='crm/customers'||key==='sales/customers'){
      var newCustomer = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createCustomerWithin(
          state.runtime.createOrm(tx), SCOPE, payload, Number(state.activeUserId));
      });
      await refresh();
      return {data:newCustomer,meta:{}};
    }
    if(key==='crm/activities'){
      var newActivity = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createCustomerActivityWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newActivity,meta:{}};
    }
    if(key==='inventory/replenishment'){
      if(!userHasAnyPermission(['inventory.write'])) throw new Error('Permission denied');
      var savedRule=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.saveReorderRuleWithin(state.runtime.createOrm(tx),SCOPE,payload);
      });
      return {data:savedRule,meta:{}};
    }
    if(key==='inventory/warehouses'){
      if(!userHasAnyPermission(['inventory.track'])) throw new Error('Permission denied');
      var warehouseResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createWarehouseWithin(state.runtime.createOrm(tx),SCOPE,payload);
      });
      return {data:warehouseResult,meta:{}};
    }
    if(key==='inventory/bins'){
      var bin = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createWarehouseBinWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:bin,meta:{}};
    }
    if(key==='inventory/lots'){
      var lot = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createInventoryLotWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:lot,meta:{}};
    }
    if(key==='inventory/serials'){
      var serial = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.registerInventorySerialWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:serial,meta:{}};
    }
    if(key==='inventory/adjustments'){
      if(!userHasAnyPermission(['inventory.adjust'])) throw new Error('Permission denied');
      var adjustment = await requireDemoDb().transaction(async function(tx){
        var db=state.runtime.createOrm(tx);
        var command=payload.kind==='count'
          ?state.runtime.commands.createInventoryCountWithin
          :state.runtime.commands.createInventoryAdjustmentWithin;
        var result=await command(db,SCOPE,payload);
        await state.runtime.commands.appendDemoAudit(db,SCOPE,state.activeUserId,key,result.id,'create',undefined,result);
        return result;
      });
      if(payload.kind!=='count') await refresh();
      return {data:adjustment,meta:{}};
    }
    if(key==='inventory/transfers'){
      var transfer = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createStockTransferWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:transfer,meta:{}};
    }
    if(key==='warehouse/picks'){
      var warehousePick = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createWarehousePickWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:warehousePick,meta:{}};
    }
    if(key==='sales/orders'){
      var salesOrderDraft = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createSalesOrderWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:salesOrderDraft,meta:{}};
    }
    if(key==='purchasing/orders'||key==='purchasing/purchase-orders'){
      if(Number.isSafeInteger(payload&&payload.supplierId)){
        var canonicalOrder = await requireDemoDb().transaction(function(tx){
          return state.runtime.commands.createPurchaseOrderWithin(
            state.runtime.createOrm(tx), SCOPE, payload);
        });
        await refresh();
        return {data:Object.assign({docNo:payload.docNo},canonicalOrder),meta:{}};
      }
      return {data:await createPurchaseOrder(payload),meta:{}};
    }
    if(key==='purchasing/purchase-returns'){
      var purchaseReturn = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createPurchaseReturnWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:purchaseReturn,meta:{}};
    }
    if(key==='purchasing/supplier-debit-notes'){
      var supplierDebitNote = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createSupplierDebitNoteWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:supplierDebitNote,meta:{}};
    }
    if(key==='purchasing/landed-costs'){
      var landedCost = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createLandedCostWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:landedCost,meta:{}};
    }
    if(key==='crm/opportunities'){
      if(Number.isSafeInteger(payload&&payload.customerId)){
        var canonicalOpportunity = await requireDemoDb().transaction(function(tx){
          return state.runtime.commands.createOpportunity(
            state.runtime.createOrm(tx), SCOPE, payload);
        });
        await refresh();
        return {data:canonicalOpportunity,meta:{}};
      }
      return {data:await createOpportunity(payload),meta:{}};
    }
    if(key==='manufacturing/work-orders'){
      var manufacturingOrder = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createWorkOrderWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:manufacturingOrder,meta:{}};
    }
    if(key==='manufacturing/mrp-runs'){
      var mrp = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.runMrpWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:mrp,meta:{}};
    }
    if(key==='quality/inspections'){
      var inspection = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createInspectionWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:inspection,meta:{}};
    }
    if(key==='quality/ncrs'){
      var ncr = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createNcrWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:ncr,meta:{}};
    }
    if(key==='sales/enquiries'){
      var enquiry = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createSalesEnquiryWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:enquiry,meta:{}};
    }
    if(key==='sales/quotations'){
      var quotation = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createSalesQuotationWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:quotation,meta:{}};
    }
    if(key==='sales/returns'){
      var salesReturn = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createSalesReturnWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:salesReturn,meta:{}};
    }
    if(key==='sales/debit-notes'){
      var debitNote = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createSalesDebitNoteWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:debitNote,meta:{}};
    }
    if(key==='sales/price-lists'){
      var priceList = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createPriceListWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:priceList,meta:{}};
    }
    if(key==='purchasing/supplier-price-lists'){
      var supplierPriceList = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createSupplierPriceListWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:supplierPriceList,meta:{}};
    }
    if(key==='sales/discount-rules'){
      var discountRule = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createDiscountRuleWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:discountRule,meta:{}};
    }
    if(key==='sales/credit-profiles'){
      var creditProfile = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createCreditProfileWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:creditProfile,meta:{}};
    }
    if(key==='sales/commission-plans'){
      var commissionPlan = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createCommissionPlanWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:commissionPlan,meta:{}};
    }
    if(key==='sales/commission-runs'){
      var commissionRun = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createCommissionRunWithin(
          state.runtime.createOrm(tx), SCOPE, payload, Number(state.activeUserId));
      });
      await refresh();
      return {data:commissionRun,meta:{}};
    }
    if(key==='assets/assets'){
      var newAsset = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createAssetWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newAsset,meta:{}};
    }
    if(key==='assets/depreciation-runs'){
      var depreciationRun = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createDepreciationRunWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:depreciationRun,meta:{}};
    }
    if(key==='hr/employees'){
      var newEmployee = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createEmployeeWithin(
          state.runtime.createOrm(tx), SCOPE, payload, Number(state.activeUserId));
      });
      await refresh();
      return {data:newEmployee,meta:{}};
    }
    if(key==='hr/leave-requests'){
      var newLeaveRequest = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createLeaveRequestWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newLeaveRequest,meta:{}};
    }
    if(key==='payroll/runs'){
      var newPayrollRun = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createPayrollRunWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newPayrollRun,meta:{}};
    }
    if(key==='payroll/leave-sources'){
      var newLeaveSource = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.approveLeaveEncashmentWithin(
          state.runtime.createOrm(tx), SCOPE, Object.assign({},payload,{
            actorUserId:state.activeUserId,
          }));
      });
      await refresh();
      return {data:newLeaveSource,meta:{}};
    }
    if(key==='project/projects'){
      var newProject = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createProjectWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newProject,meta:{}};
    }
    if(key==='project/progress-claims'){
      var newProgressClaim = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createProgressClaimWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newProgressClaim,meta:{}};
    }
    if(key==='project/time-entries'){
      var newTimeEntry = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createProjectTimeEntryWithin(
          state.runtime.createOrm(tx), SCOPE, Number(state.activeUserId), payload);
      });
      await refresh();
      return {data:newTimeEntry,meta:{}};
    }
    if(key==='service/contracts'){
      var newServiceContract = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createServiceContractWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newServiceContract,meta:{}};
    }
    if(key==='service/tickets'){
      var newServiceTicket = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createServiceTicketWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newServiceTicket,meta:{}};
    }
    if(key==='purchasing/purchase-requisitions'){
      var newPurchaseRequisition = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createPurchaseRequisitionWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newPurchaseRequisition,meta:{}};
    }
    if(key==='purchasing/rfqs'){
      var newPurchaseRfq = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createPurchaseRfqWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newPurchaseRfq,meta:{}};
    }
    if(key==='purchasing/supplier-quotations'){
      var newSupplierQuotation = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createSupplierQuotationWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newSupplierQuotation,meta:{}};
    }
    if(key==='finance/bank-receipts'){
      var newBankReceipt = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createBankReceiptWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newBankReceipt,meta:{}};
    }
    if(key==='finance/bank-statements'){
      var newBankStatement = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createBankStatementWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newBankStatement,meta:{}};
    }
    if(key==='finance/journals'){
      var newManualJournal = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createManualJournalWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newManualJournal,meta:{}};
    }
    if(key==='finance/payment-vouchers'){
      var newPaymentVoucher = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createPaymentVoucherWithin(
          state.runtime.createOrm(tx), SCOPE, payload);
      });
      await refresh();
      return {data:newPaymentVoucher,meta:{}};
    }
    throw new Error('Create is not implemented for ERP resource: '+key);
  }
  async function update(resource,id,payload,version){
    var key=normalizeResource(resource);
    requireEffectiveModuleForResource(key);
    if(key==='hr/employees'){
      var employeeId=Number(id);
      var result=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.updateEmployeeWithin(
          state.runtime.createOrm(tx), SCOPE, employeeId, Object.assign({},payload||{},{
            expectedUpdatedAt:version!=null?version:(payload&&payload.expectedUpdatedAt)||null,
            actorUserId:Number(state.activeUserId),
            requestId:'demo-employee-profile-'+(typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now()),
          }));
      });
      await recordDemoAudit('hr/employees',employeeId,'update',result.before,result.employee);
      await refresh();
      return {data:result.employee,meta:{concurrency:'updated_at'}};
    }
    if(key==='inventory/products'){
      var productId=Number(id);
      var productResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.updateProductWithin(
          state.runtime.createOrm(tx), SCOPE, productId, Object.assign({},payload||{},
            {expectedVersion:version!=null?Number(version):null}));
      });
      await recordDemoAudit(key,productId,'update',productResult.before,productResult.after);
      await refresh();
      return {data:productResult.after,meta:{concurrency:'integer'}};
    }
    if(key==='sales/customers'||key==='crm/customers'){
      var customerId=Number(id);
      var customerResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.updateCustomerWithin(
          state.runtime.createOrm(tx), SCOPE, customerId, Object.assign({},payload||{},
            {expectedUpdatedAt:version!=null?version:null}));
      });
      await recordDemoAudit(key,customerId,'update',customerResult.before,customerResult.after);
      await refresh();
      return {data:customerResult.after,meta:{concurrency:'updated_at'}};
    }
    if(key==='purchasing/suppliers'){
      var supplierId=Number(id);
      var supplierResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.updateSupplierWithin(
          state.runtime.createOrm(tx), SCOPE, supplierId, Object.assign({},payload||{},
            {expectedUpdatedAt:version!=null?version:null}));
      });
      await recordDemoAudit(key,supplierId,'update',supplierResult.before,supplierResult.after);
      await refresh();
      return {data:supplierResult.after,meta:{concurrency:'updated_at'}};
    }
    throw new Error('Update is not implemented for ERP resource: '+key);
  }
  async function action(resource,id,name,payload,idempotencyKey){
    var key=normalizeResource(resource);
    if((key==='finance/customer-receipts'&&['allocate','reverse'].includes(name))||
      (key==='sales/credit-notes'&&['apply','refund'].includes(name))){
      return writeReceivable(key,Number(id),name,payload,idempotencyKey);
    }
    var result=await actionInner(resource,id,name,payload);
    if(key!=='inventory/adjustments'&&!['post-invoice','set-stock-count-threshold'].includes(name)) await recordDemoAudit(key,id,name);
    return result;
  }

  async function decideDemoHrLeaveRequest(tx,leaveRequestId,decision,payload){
    payload=payload||{};
    var row=(await tx.query(
      'select legacy_policy, version from leave_request where master_fn=$1 and company_fn=$2 and id=$3 limit 1',
      [SCOPE.masterFn,SCOPE.companyFn,leaveRequestId])).rows[0];
    if(!row) throw new Error('Leave request not found.');
    if(!row.legacy_policy){
      var expectedVersion=Number(payload.expectedVersion);
      if(!Number.isSafeInteger(expectedVersion)||expectedVersion<=0){
        throw new Error('A positive expectedVersion is required for governed leave decisions.');
      }
      var actorEmployee=(await tx.query(
        'select id from employee where master_fn=$1 and company_fn=$2 and user_id=$3 limit 1',
        [SCOPE.masterFn,SCOPE.companyFn,Number(state.activeUserId)])).rows[0];
      return state.runtime.commands.decideGovernedLeaveWithin(
        state.runtime.createOrm(tx),SCOPE,
        {
          userId:Number(state.activeUserId),
          employeeId:actorEmployee?Number(actorEmployee.id):null,
          canManage:true,
        },
        leaveRequestId,expectedVersion,decision,
        typeof payload.reason==='string'?payload.reason:null,
      );
    }
    return state.runtime.commands.decideLeaveRequestWithin(
      state.runtime.createOrm(tx),SCOPE,leaveRequestId,decision,
      typeof payload.rejectionReason==='string'?payload.rejectionReason:null,
    );
  }

  async function actionInner(resource,id,name,payload){
    var key=normalizeResource(resource);
    requireEffectiveModuleForResource(key);
    if(key==='hr/employees'&&name==='end-employment'){
      var staffId=Number(id), staffActor=Number(state.activeUserId);
      if(!await state.runtime.commands.hasPermissionWithin(state.orm,SCOPE,staffActor,'hr.write')) throw new Error('HR write permission is required.');
      var endedEmployment=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.endEmployeeEmploymentWithin(state.runtime.createOrm(tx),SCOPE,staffId,{
          expectedUpdatedAt:payload&&payload.expectedUpdatedAt,
          reason:payload&&payload.reason,
          handoffEmployeeId:(payload&&payload.handoffEmployeeId)==null?null:Number(payload.handoffEmployeeId),
          actorUserId:staffActor,
          requestId:'demo-end-employment-'+(typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now()),
        });
      });
      await refresh();
      return {data:endedEmployment,meta:{}};
    }
    if(key==='hr/employee-accounts'){
      var employeeId=Number(id), actorUserId=Number(state.activeUserId);
      if(!await state.runtime.commands.hasPermissionWithin(state.orm,SCOPE,actorUserId,'hr.write')) throw new Error('HR write permission is required.');
      if(name==='create'){
        var initialPassword=newDemoTemporaryPassword();
        var createdAccount=await state.runtime.commands.createEmployeeAccount(state.orm,SCOPE,{
          employeeId:employeeId,
          username:String(payload&&payload.username||'').trim().toLowerCase(),
          passwordHash:await hashPasswordBrowser(initialPassword),
          credentialEnvelope:await encryptDemoCredential(initialPassword),
          expiresAt:new Date(Date.now()+7*24*60*60*1000),
          actorUserId:actorUserId,
        });
        return {data:createdAccount,meta:{}};
      }
      if(name==='reveal-temporary-password'){
        var secret=await state.runtime.commands.activeEmployeeSecret(state.orm,SCOPE,employeeId);
        return {data:{
          temporaryPassword:await decryptDemoCredential(secret.credentialEnvelope),
          purpose:secret.purpose,generation:secret.generation,
          expiresAt:secret.expiresAt,userId:secret.userId,
        },meta:{}};
      }
      if(name==='reset-password'){
        var resetPassword=newDemoTemporaryPassword();
        var resetAccount=await state.runtime.commands.resetEmployeeAccount(state.orm,SCOPE,{
          employeeId:employeeId,
          passwordHash:await hashPasswordBrowser(resetPassword),
          credentialEnvelope:await encryptDemoCredential(resetPassword),
          expiresAt:new Date(Date.now()+7*24*60*60*1000),
          actorUserId:actorUserId,
        });
        return {data:resetAccount,meta:{}};
      }
      if(name==='offboard'){
        var handoff=await state.runtime.commands.offboardEmployeeAccount(state.orm,SCOPE,{
          employeeId:employeeId,
          targetEmployeeId:Number(payload&&payload.targetEmployeeId),
          reason:String(payload&&payload.reason||'').trim(),
          actorUserId:actorUserId,
        });
        return {data:handoff,meta:{}};
      }
      throw new Error('Unknown employee account action.');
    }
    if(key==='integration/connectors'){
      if(name==='configure') throw new Error('Offline Demo never stores connector credentials. Use API mode with server-side encryption.');
      var connectorActor=Number(state.activeUserId);
      var connectorResult=await requireDemoDb().transaction(function(tx){
        if(name==='check-health') return state.runtime.commands.checkConnectorHealthWithin(
          state.runtime.createOrm(tx),SCOPE,connectorActor,Number(id));
        if(name==='pause'||name==='resume') return state.runtime.commands.setConnectorEnabledWithin(
          state.runtime.createOrm(tx),SCOPE,connectorActor,Number(id),name==='resume');
        throw new Error('Unknown connector action.');
      });
      return {data:connectorResult,meta:{}};
    }
    if(key==='settings/company-profile'&&name==='update'){
      if(!(DB.user&&Array.isArray(DB.user.permissionKeys)&&DB.user.permissionKeys.includes('settings.manage'))){
        throw new Error('You cannot edit the Company profile.');
      }
      var companyProfileResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.updateCompanyProfileWithin(
          state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),payload||{});
      });
      return {data:companyProfileResult,meta:{}};
    }
    if(key==='settings/policy'&&name==='update'){
      var policyResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.updateCompanyPolicyWithin(
          state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),payload||{});
      });
      return {data:policyResult,meta:{}};
    }
    if(key==='settings/sequences'&&name==='update'){
      var sequenceResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.updateDocumentSequenceWithin(
          state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),Number(id),payload||{});
      });
      return {data:sequenceResult,meta:{}};
    }
    if(key==='settings/periods'&&name==='set-status'){
      var periodResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.setAccountingPeriodStatusWithin(
          state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),Number(id),String(payload&&payload.status||''));
      });
      return {data:periodResult,meta:{}};
    }
    if(key==='account/notifications'&&(name==='mark-read'||name==='dismiss')){
      var notificationActorUserId=Number(state.activeUserId);
      if(!Number.isSafeInteger(notificationActorUserId)||notificationActorUserId<=0){
        throw new Error('An authenticated user is required.');
      }
      var notificationCommand=name==='mark-read'
        ?state.runtime.commands.markNotificationReadWithin
        :state.runtime.commands.dismissNotificationWithin;
      var updatedNotification=await requireDemoDb().transaction(function(tx){
        return notificationCommand(
          state.runtime.createOrm(tx),SCOPE,notificationActorUserId,Number(id));
      });
      return {data:updatedNotification,meta:{}};
    }
    if(key==='integration/import-jobs'&&name==='run'){
      var completedImport = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.runCustomerImportJobWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:completedImport,meta:{}};
    }
    if(key==='finance/bank-statements'&&name==='reconcile'){
      var reconciledBankStatement = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.reconcileBankStatementWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:reconciledBankStatement,meta:{}};
    }
    if(key==='finance/bank-statement-lines'&&name==='match'){
      var matchedBankLine = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.matchBankStatementLineWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload||{});
      });
      await refresh();
      return {data:matchedBankLine,meta:{}};
    }
    if(key==='finance/bank-statement-lines'&&name==='unmatch'){
      var unmatchedBankLine = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.unmatchBankStatementLineWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:unmatchedBankLine,meta:{}};
    }
    if(key==='finance/journals'&&name==='post'){
      var postedManualJournal = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.postManualJournalWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:postedManualJournal,meta:{}};
    }
    if(key==='finance/journals'&&name==='reverse'){
      var reversedManualJournal = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.reverseManualJournalWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload||{});
      });
      await refresh();
      return {data:reversedManualJournal,meta:{}};
    }
    if(key==='admin/users'&&name==='toggle-active'){
      var toggledUser = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.setUserActiveWithin(
          state.runtime.createOrm(tx), SCOPE, state.activeUserId, Number(id),
          !!(payload&&payload.isActive));
      });
      await refresh();
      return {data:toggledUser,meta:{}};
    }
    if(key==='admin/users'&&name==='set-roles'){
      var updatedUserRoles = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.setUserRolesWithin(
          state.runtime.createOrm(tx), SCOPE, state.activeUserId, Number(id),
          Array.isArray(payload&&payload.roleIds)?payload.roleIds.map(Number):[]);
      });
      await refresh();
      return {data:updatedUserRoles,meta:{}};
    }
    if(key==='admin/roles'&&name==='set-permission'){
      var updatedPermission = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.setRolePermissionWithin(
          state.runtime.createOrm(tx), SCOPE, state.activeUserId, Number(id),
          payload&&payload.permissionKey, !!(payload&&payload.allowed));
      });
      return {data:updatedPermission,meta:{}};
    }
    if(key==='admin/roles'&&name==='set-scope'){
      var scopeResult=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.setRoleResourceScopeWithin(
          state.runtime.createOrm(tx),SCOPE,state.activeUserId,Number(id),
          String(payload&&payload.resourceKey||'*'),String(payload&&payload.scope||'self'));
      });
      return {data:scopeResult,meta:{}};
    }
    if(key==='admin/modules'&&name==='set-enabled'){
      var moduleWriteDenied=new Error('Commercial module entitlement is managed only from the Platform workspace.');
      moduleWriteDenied.code='platform_authority_required';
      throw moduleWriteDenied;
    }
    if(key==='inventory/products'&&name==='update'){
      if(!payload||!Number.isSafeInteger(Number(payload.expectedVersion))||Number(payload.expectedVersion)<1){
        throw new Error('A product version is required when updating product master data.');
      }
      var updatedProduct = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.updateProductWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload);
      });
      await refresh();
      return {data:updatedProduct,meta:{}};
    }
    if(key==='inventory/adjustments'&&['post','save-count','approve','reopen-count'].includes(name)){
      var permission=name==='approve'?'inventory.approve':'inventory.adjust';
      if(!userHasAnyPermission([permission])) throw new Error('Permission denied');
      var adjustmentId=Number(id);
      var result=await requireDemoDb().transaction(async function(tx){
        var db=state.runtime.createOrm(tx);
        var commands=state.runtime.commands;
        var command={post:commands.postInventoryAdjustmentWithin,approve:commands.approveInventoryCountWithin,
          'reopen-count':commands.reopenInventoryCountWithin}[name];
        var updated=command
          ?await command(db,SCOPE,adjustmentId,payload?.expectedVersion,Number(state.activeUserId))
          :await commands.saveInventoryCountWithin(db,SCOPE,adjustmentId,payload);
        await state.runtime.commands.appendDemoAudit(db,SCOPE,state.activeUserId,key,adjustmentId,name,undefined,updated);
        return updated;
      });
      if(result.status==='posted') await refresh();
      return {data:result,meta:{}};
    }
    if(key==='inventory/replenishment'&&name==='create-draft-orders'){
      if(!userHasAnyPermission(['purchasing.write'])) throw new Error('Permission denied');
      var draftOrders=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.createReplenishmentOrdersWithin(state.runtime.createOrm(tx),SCOPE,payload);
      });
      return {data:draftOrders,meta:{}};
    }
    if(key==='purchasing/purchase-orders'&&name==='submit'){
      if(!userHasAnyPermission(['purchasing.write'])) throw new Error('Permission denied');
      var submittedOrder=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.submitDraftPurchaseOrderWithin(state.runtime.createOrm(tx),SCOPE,Number(id));
      });
      return {data:submittedOrder,meta:{}};
    }
    if(key==='inventory/valuation-summary'&&name==='set-costing-method'){
      if(!userHasAnyPermission(['settings.manage'])) throw new Error('Permission denied');
      var valuationPolicy=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.setInventoryCostingWithin(state.runtime.createOrm(tx),SCOPE,payload.method);
      });
      return {data:valuationPolicy,meta:{}};
    }
    if(key==='inventory/valuation-summary'&&name==='set-stock-count-threshold'){
      if(!userHasAnyPermission(['settings.manage'])) throw new Error('Permission denied');
      var countPolicy=await requireDemoDb().transaction(async function(tx){
        var db=state.runtime.createOrm(tx);
        var updatedPolicy=await state.runtime.commands.setStockCountApprovalThresholdWithin(db,SCOPE,payload?.threshold);
        await state.runtime.commands.appendDemoAudit(db,SCOPE,state.activeUserId,key,id,name,undefined,updatedPolicy);
        return updatedPolicy;
      });
      return {data:countPolicy,meta:{}};
    }
    if(key==='inventory/transfers'&&name==='complete'){
      var completed = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.completeStockTransferWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:completed,meta:{}};
    }
    if(key==='warehouse/picks'&&name==='pick-line'){
      var pickedLine = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.recordWarehousePickWithin(
          state.runtime.createOrm(tx), SCOPE, {
            pickId:Number(id),
            lineId:Number(payload&&payload.lineId),
            qty:Number(payload&&payload.qty),
          });
      });
      await refresh();
      return {data:pickedLine,meta:{}};
    }
    if(key==='warehouse/picks'&&name==='complete'){
      var completedPick = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.completeWarehousePickWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:completedPick,meta:{}};
    }
    if(key==='manufacturing/work-orders'&&name==='release'){
      var releasedWorkOrder = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.releaseWorkOrderWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:releasedWorkOrder,meta:{}};
    }
    if(key==='manufacturing/work-orders'&&name==='issue-materials'){
      var issuedWorkOrderMaterials = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.issueWorkOrderMaterialsWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:issuedWorkOrderMaterials,meta:{}};
    }
    if(key==='manufacturing/work-orders'&&name==='report-operation'){
      var reportedWorkOrderOperation = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.reportWorkOrderOperationWithin(
          state.runtime.createOrm(tx), SCOPE, {
            workOrderId:Number(id),
            operationId:Number(payload&&payload.operationId),
            hours:payload&&payload.hours,
            complete:!!(payload&&payload.complete),
          });
      });
      await refresh();
      return {data:reportedWorkOrderOperation,meta:{}};
    }
    if(key==='manufacturing/work-orders'&&name==='complete'){
      var completedWorkOrder = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.completeWorkOrderWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:completedWorkOrder,meta:{}};
    }
    if(key==='quality/inspections'&&name==='complete'){
      var completedInspection = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.completeInspectionWithin(
          state.runtime.createOrm(tx), SCOPE, {
            inspectionId:Number(id),
            results:(payload&&payload.results)||[],
          });
      });
      await refresh();
      return {data:completedInspection,meta:{}};
    }
    if(key==='quality/ncrs'&&(name==='release'||name==='reject')){
      var disposedNcr = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.disposeNcrWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id),
          name==='release'?'release':'scrap');
      });
      await refresh();
      return {data:disposedNcr,meta:{}};
    }
    if(key==='sales/enquiries'&&name==='convert-to-quotation'){
      var convertedEnquiry = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.convertEnquiryToQuotationWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload);
      });
      await refresh();
      return {data:convertedEnquiry,meta:{}};
    }
    if(key==='sales/enquiries'&&name==='replace-lines'){
      var replacedEnquiryLines = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.replaceSalesEnquiryLinesWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload);
      });
      await refresh();
      return {data:replacedEnquiryLines,meta:{}};
    }
    if(key==='sales/enquiries'&&name==='save-draft'){
      var savedEnquiryDraft = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.saveSalesEnquiryDraftWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload);
      });
      await refresh();
      return {data:savedEnquiryDraft,meta:{}};
    }
    if(key==='sales/quotations'&&(name==='issue'||name==='accept')){
      var transitionedQuotation = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.transitionQuotationWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), name, payload?.version);
      });
      await refresh();
      return {data:transitionedQuotation,meta:{}};
    }
    if(key==='sales/quotations'&&name==='revise'){
      if(!userHasAnyPermission(['sales.write'])) throw new Error('Permission denied');
      var revisedQuotation = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.reviseSalesQuotationWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload);
      });
      await refresh();
      return {data:revisedQuotation,meta:{}};
    }
    if(key==='sales/quotations'&&name==='convert-to-order'){
      var convertedQuotation = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.convertQuotationToOrderWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload);
      });
      await refresh();
      return {data:convertedQuotation,meta:{}};
    }
    if(key==='sales/returns'&&name==='receive-and-credit'){
      var creditedReturn = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.receiveAndCreditSalesReturnWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload);
      });
      await refresh();
      return {data:creditedReturn,meta:{}};
    }
    if(key==='sales/returns'&&name==='reject'){
      var rejectedReturn = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.rejectSalesReturnWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:rejectedReturn,meta:{}};
    }
    if(key==='sales/debit-notes'&&name==='post'){
      var postedDebitNote = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.postSalesDebitNoteWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:postedDebitNote,meta:{}};
    }
    if(key==='sales/price-lists'&&name==='activate'){
      var activePriceList = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.activatePriceListWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:activePriceList,meta:{}};
    }
    if(key==='purchasing/supplier-price-lists'&&name==='activate'){
      var activeSupplierPriceList = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.activateSupplierPriceListWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:activeSupplierPriceList,meta:{}};
    }
    if(key==='sales/discount-rules'&&name==='activate'){
      var activeDiscountRule = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.activateDiscountRuleWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:activeDiscountRule,meta:{}};
    }
    if(key==='sales/credit-profiles'&&name==='hold'){
      var heldCredit = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.placeCreditHoldWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload.reason);
      });
      await refresh();
      return {data:heldCredit,meta:{}};
    }
    if(key==='sales/credit-profiles'&&name==='release'){
      var releasedCredit = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.releaseCreditHoldWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:releasedCredit,meta:{}};
    }
    if(key==='sales/commission-plans'&&name==='activate'){
      var activatedCommissionPlan = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.activateCommissionPlanWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:activatedCommissionPlan,meta:{}};
    }
    if(key==='sales/commission-runs'&&name==='approve'){
      var approvedCommissionRun = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.approveCommissionRunWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), {
            note:payload&&payload.note,
            actorUserId:Number(state.activeUserId),
          });
      });
      await refresh();
      return {data:approvedCommissionRun,meta:{}};
    }
    if(key==='assets/depreciation-runs'&&name==='post'){
      var postedDepreciationRun = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.postDepreciationRunWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:postedDepreciationRun,meta:{}};
    }
    if(key==='payroll/runs'&&name==='post'){
      var postedPayrollRun = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.postPayrollRunWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:postedPayrollRun,meta:{}};
    }
    if(key==='hr/leave-requests'&&name==='approve'){
      var approvedLeave = await requireDemoDb().transaction(function(tx){
        return decideDemoHrLeaveRequest(tx,Number(id),'approved',payload);
      });
      await refresh();
      return {data:approvedLeave,meta:{}};
    }
    if(key==='hr/leave-requests'&&name==='reject'){
      var rejectedLeave = await requireDemoDb().transaction(function(tx){
        return decideDemoHrLeaveRequest(tx,Number(id),'rejected',payload);
      });
      await refresh();
      return {data:rejectedLeave,meta:{}};
    }
    if(key==='project/progress-claims'&&name==='post'){
      var postedProgressClaim = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.postProgressClaimWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:postedProgressClaim,meta:{}};
    }
    if(key==='project/time-entries'&&name==='void'){
      var voidedTimeEntry = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.voidProjectTimeEntryWithin(
          state.runtime.createOrm(tx), SCOPE, Number(state.activeUserId),
          Number(id), payload&&payload.reason);
      });
      await refresh();
      return {data:voidedTimeEntry,meta:{}};
    }
    if(key==='service/tickets'&&name==='assign'){
      var assignedServiceTicket = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.assignServiceTicketWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload&&payload.technicianName);
      });
      await refresh();
      return {data:assignedServiceTicket,meta:{}};
    }
    if(key==='service/tickets'&&name==='resolve'){
      var resolvedServiceTicket = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.resolveServiceTicketWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload&&payload.diagnosis);
      });
      await refresh();
      return {data:resolvedServiceTicket,meta:{}};
    }
    if(key==='purchasing/purchase-requisitions'&&name==='approve'){
      var approvedRequisition = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.decidePurchaseRequisitionWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), {
            decision:'approved', actorUserId:myActorUserId(),
          });
      });
      await refresh();
      return {data:approvedRequisition,meta:{}};
    }
    if(key==='purchasing/purchase-requisitions'&&name==='reject'){
      var rejectedRequisition = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.decidePurchaseRequisitionWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), {
            decision:'rejected', actorUserId:myActorUserId(),
            rejectionReason:payload&&payload.rejectionReason,
          });
      });
      await refresh();
      return {data:rejectedRequisition,meta:{}};
    }
    if(key==='purchasing/rfqs'&&(name==='issue'||name==='close')){
      var transitionedRfq = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.transitionPurchaseRfqWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), name);
      });
      await refresh();
      return {data:transitionedRfq,meta:{}};
    }
    if(key==='purchasing/supplier-quotations'&&name==='convert-to-purchase-order'){
      payload=payload||{};
      var convertedSupplierQuotation = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.convertSupplierQuotationToPurchaseOrderWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), {
            docNo:payload.docNo,
            orderDate:payload.orderDate,
          });
      });
      await refresh();
      return {data:convertedSupplierQuotation,meta:{}};
    }
    if(key==='purchasing/purchase-orders'&&(name==='approve'||name==='reject')){
      payload=payload||{};
      var decidedPurchaseOrder = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.decidePurchaseOrderWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), {
            decision:name==='approve'?'approve':'reject',
            note:payload.note,
            actorUserId:Number(state.activeUserId),
          });
      });
      await refresh();
      return {data:decidedPurchaseOrder,meta:{}};
    }
    if(key==='sales/orders'&&name==='confirm'){
      if(Number.isSafeInteger(Number(id))){
        var confirmedOrder = await requireDemoDb().transaction(function(tx){
          return state.runtime.commands.confirmDraftSalesOrderWithin(
            state.runtime.createOrm(tx), SCOPE, {
              salesOrderId:Number(id),
              warehouseId:payload?.warehouseId,
            });
        });
        await refresh();
        return {data:confirmedOrder,meta:{}};
      }
      return {data:await confirmOrder(id),meta:{}};
    }
    if(key==='sales/orders'&&(name==='approve'||name==='reject')){
      payload=payload||{};
      var decidedSalesOrder = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.decideSalesOrderWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), {
            decision:name==='approve'?'approve':'reject',
            note:payload.note,
            actorUserId:Number(state.activeUserId),
          });
      });
      await refresh();
      return {data:decidedSalesOrder,meta:{}};
    }
    if((key==='purchasing/orders'||key==='purchasing/purchase-orders')&&name==='receive'){
      if(Number.isSafeInteger(Number(id))&&payload?.docNo){
        var canonicalReceipt = await requireDemoDb().transaction(function(tx){
          return state.runtime.commands.receiveGoodsWithin(
            state.runtime.createOrm(tx), SCOPE, {
              purchaseOrderId:Number(id),
              warehouseId:payload.warehouseId,
              docNo:payload.docNo,
              receivedDate:payload.receivedDate,
            });
        });
        await refresh();
        return {data:Object.assign({docNo:payload.docNo},canonicalReceipt),meta:{}};
      }
      return {data:await receiveGoods(id),meta:{}};
    }
    if((key==='purchasing/orders'||key==='purchasing/purchase-orders')&&name==='post-invoice'){
      if(!userHasAnyPermission(['purchasing.write'])) throw new Error('Permission denied');
      if(payload&&payload.docNo){
        var scope={...SCOPE}, invoiceActorUserId=Number(state.activeUserId);
        var canonicalInvoice;
        try{
          canonicalInvoice = await requireDemoDb().transaction(async function(tx){
            var db=state.runtime.createOrm(tx);
            var posted=await state.runtime.commands.postSupplierInvoiceWithin(db,scope,{
                purchaseOrderId:Number(id),
                docNo:payload.docNo,
                invoiceDate:payload.invoiceDate,
                evidence:payload.evidence,
              });
            await state.runtime.commands.appendDemoAudit(db,scope,invoiceActorUserId,'purchasing/purchase-orders',
              Number(id),'post-invoice',undefined,posted);
            return posted;
          });
        }catch(error){
          await state.runtime.commands.recordSupplierInvoiceMatchFailure(
            state.orm,scope,invoiceActorUserId,Number(id),payload.docNo,error);
          throw error;
        }
        await refresh();
        return {data:Object.assign({docNo:payload.docNo},canonicalInvoice),meta:{}};
      }
      return {data:await postSupplierInvoice(id,payload?.evidence),meta:{}};
    }
    if(key==='purchasing/purchase-returns'&&name==='ship-and-credit'){
      payload=payload||{};
      var creditedPurchaseReturn = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.shipAndCreditPurchaseReturnWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload);
      });
      await refresh();
      return {data:creditedPurchaseReturn,meta:{}};
    }
    if(key==='purchasing/purchase-returns'&&name==='reject'){
      var rejectedPurchaseReturn = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.rejectPurchaseReturnWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:rejectedPurchaseReturn,meta:{}};
    }
    if(key==='purchasing/supplier-debit-notes'&&name==='post'){
      var postedSupplierDebitNote = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.postSupplierDebitNoteWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:postedSupplierDebitNote,meta:{}};
    }
    if(key==='purchasing/landed-costs'&&name==='allocate'){
      var allocatedLandedCost = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.allocateLandedCostWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id));
      });
      await refresh();
      return {data:allocatedLandedCost,meta:{}};
    }
    if(key==='crm/opportunities'&&name==='convert'){
      payload=payload||{};
      var convertedOpportunity = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.convertOpportunityToSalesOrderWithin(
          state.runtime.createOrm(tx), SCOPE, {
            opportunityId:Number(id),
            docNo:payload.docNo,
            orderDate:payload.orderDate,
            lines:payload.lines,
          });
      });
      await refresh();
      return {data:convertedOpportunity,meta:{}};
    }
    if(key==='crm/opportunities'&&name==='mark-lost'){
      payload=payload||{};
      var lostOpportunity = await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.markOpportunityLostWithin(
          state.runtime.createOrm(tx), SCOPE, Number(id), payload.reason);
      });
      await refresh();
      return {data:lostOpportunity,meta:{}};
    }
    if(key==='crm/opportunities'&&name==='convert-to-sales-order'){
      payload=payload||{};
      return {data:await convertOpportunityToSalesOrder(id,payload.sku,payload.qty,payload.unitPrice),meta:{}};
    }
    throw new Error('Action is not implemented: '+key+'/'+id+'/'+name);
  }
  async function session(){
    return {
      user:DB.user||null,
      scope:{masterFn:SCOPE.masterFn,companyFn:SCOPE.companyFn},
      mode:state.mode,
    };
  }

  function reportActorUserId(){
    var actorUserId=Number(state.activeUserId);
    if(!Number.isSafeInteger(actorUserId)||actorUserId<=0){
      throw new Error('An authenticated demo user is required.');
    }
    return actorUserId;
  }
  async function profitLossOptions(){
    return {
      data:await state.runtime.commands.getProfitLossOptions(state.orm,{
        masterFn:SCOPE.masterFn,
        activeCompanyFn:SCOPE.companyFn,
        actorUserId:reportActorUserId(),
      }).then(function(data){
        return Object.assign({},data,{capabilities:{
          manageBudget:true,approveBudget:true,exportReport:true,
        }});
      }),
      meta:{},
    };
  }
  async function arAgingOptions(){
    return {
      data:await state.runtime.commands.getArAgingOptions(state.orm,{
        masterFn:SCOPE.masterFn,
        activeCompanyFn:SCOPE.companyFn,
        actorUserId:reportActorUserId(),
      }),
      meta:{},
    };
  }
  async function customerStatement(query){
    requireEffectiveModuleForResource('finance/receivable-settlements');
    await assertReceivableRead('finance/receivable-settlements');
    return state.runtime.commands.buildCustomerStatement(state.orm,{
      masterFn:SCOPE.masterFn,activeCompanyFn:SCOPE.companyFn,actorUserId:reportActorUserId(),
      customerId:Number(query.customerId),offset:query.offset,
    });
  }
  async function arAging(query){
    query=query||{};
    return state.runtime.commands.buildArAgingReport(state.orm,{
      masterFn:SCOPE.masterFn,
      activeCompanyFn:SCOPE.companyFn,
      actorUserId:reportActorUserId(),
      customerId:query.customerId==null||query.customerId===''?undefined:Number(query.customerId),
      cursor:query.cursor||undefined,
      limit:query.limit==null?undefined:Number(query.limit),
    });
  }
  async function profitLoss(query){
    query=query||{};
    return state.runtime.commands.buildProfitLossReport(state.orm,{
      masterFn:SCOPE.masterFn,
      activeCompanyFn:SCOPE.companyFn,
      actorUserId:reportActorUserId(),
      periodId:query.periodId==null?undefined:Number(query.periodId),
      companyFns:Array.isArray(query.companyFns)?query.companyFns:undefined,
      presentationCurrency:query.presentationCurrency,
      comparison:query.comparison,
    });
  }
  async function listBudgets(fiscalYear){
    var data=await requireDemoDb().transaction(function(tx){
      return state.runtime.commands.listBudgetVersionsWithin(
        state.runtime.createOrm(tx),SCOPE,fiscalYear==null?undefined:Number(fiscalYear));
    });
    return {data:data,meta:{}};
  }
  async function budgetLines(id){
    var data=await requireDemoDb().transaction(function(tx){
      return state.runtime.commands.listBudgetLinesWithin(
        state.runtime.createOrm(tx),SCOPE,Number(id));
    });
    return {data:data,meta:{}};
  }
  async function createBudget(payload){
    var data=await requireDemoDb().transaction(function(tx){
      return state.runtime.commands.createBudgetVersionWithin(
        state.runtime.createOrm(tx),SCOPE,payload||{});
    });
    return {data:data,meta:{}};
  }
  async function budgetAction(id,name,payload){
    var data=await requireDemoDb().transaction(function(tx){
      var orm=state.runtime.createOrm(tx);
      if(name==='import') return state.runtime.commands.importBudgetLinesWithin(
        orm,SCOPE,Number(id),Array.isArray(payload&&payload.rows)?payload.rows:[]);
      if(name==='approve') return state.runtime.commands.approveBudgetWithin(
        orm,SCOPE,Number(id),reportActorUserId());
      throw new Error('Unknown budget action.');
    });
    return {data:data,meta:{}};
  }
  async function exportProfitLoss(payload){
    payload=payload||{};
    var report=await profitLoss(payload.filters||{});
    if(payload.format==='xlsx'){
      var bytes=await state.runtime.commands.buildProfitLossXlsx(report);
      var url=URL.createObjectURL(new Blob([bytes],{
        type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }));
      return {data:{status:'succeeded',format:'xlsx',downloadUrl:url,
        fileName:'profit-loss-'+report.data.period.fiscalYear+'-'+report.data.period.periodNo+'.xlsx'},meta:{}};
    }
    return {data:{status:'print-ready',format:'pdf',report:report},meta:{}};
  }
  var financeReports={
    arAgingOptions:arAgingOptions,
    customerStatement:customerStatement,
    arAging:arAging,
    options:profitLossOptions,
    profitLoss:profitLoss,
    listBudgets:listBudgets,
    budgetLines:budgetLines,
    createBudget:createBudget,
    budgetAction:budgetAction,
    exportProfitLoss:exportProfitLoss,
    reportJob:function(){return Promise.reject(new Error('Demo exports complete immediately.'));},
    artifactUrl:function(id){return String(id||'');},
  };
  function myActorUserId(){
    var actorUserId=Number(state.activeUserId);
    if(!Number.isSafeInteger(actorUserId)||actorUserId<=0){
      throw new Error('An authenticated demo user is required.');
    }
    return actorUserId;
  }
  async function withMyActor(work){
    var data=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx);
      var canReadSelf=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,myActorUserId(),'employee.self.read');
      if(!canReadSelf) throw new Error('You cannot access Employee Self Service.');
      var actor=await state.runtime.commands.resolveActorEmployeeWithin(
        orm,SCOPE,myActorUserId());
      return work(orm,actor);
    });
    return data;
  }
  async function companyReceipts(query){
    requireEffectiveModuleForResource('expenses/company-receipts');
    query=query||{};
    var requestedLimit=Number(query.limit==null?25:query.limit);
    var limit=Number.isSafeInteger(requestedLimit)
      ?Math.max(1,Math.min(100,requestedLimit)):25;
    var afterId=query.afterId==null||query.afterId===''?null:Number(query.afterId);
    if(afterId!=null&&(!Number.isSafeInteger(afterId)||afterId<=0)){
      throw new Error('Company Receipt cursor must be a positive integer.');
    }
    return requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx);
      var canReadCompany=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,myActorUserId(),'expenses.company_receipts.read_company');
      var canReadOwn=canReadCompany||await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,myActorUserId(),'expenses.company_receipts.read_own');
      if(!canReadOwn) throw new Error('You cannot read Company Receipts.');
      var canCreate=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,myActorUserId(),'expenses.company_receipts.create');
      var canEdit=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,myActorUserId(),'expenses.company_receipts.edit');
      var canVoid=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,myActorUserId(),'expenses.company_receipts.void');
      var params=[SCOPE.masterFn,SCOPE.companyFn];
      var predicates=['r.master_fn=$1','r.company_fn=$2'];
      if(!canReadCompany){
        params.push(myActorUserId());
        predicates.push('r.uploader_user_id=$'+params.length);
      }
      if(afterId!=null){
        params.push(afterId);
        predicates.push('r.id<$'+params.length);
      }
      var search=String(query.search||'').trim();
      if(search.length>200) throw new Error('Search must be 200 characters or fewer.');
      if(search){
        params.push('%'+search+'%');
        predicates.push(`(r.merchant ilike $${params.length} or r.receipt_number ilike $${params.length} or r.notes ilike $${params.length} or r.category ilike $${params.length})`);
      }
      var datePattern=/^\d{4}-\d{2}-\d{2}$/;
      var dateFrom=query.dateFrom?String(query.dateFrom):null;
      var dateTo=query.dateTo?String(query.dateTo):null;
      var validDate=function(value){
        if(!datePattern.test(value)) return false;
        var parsed=new Date(value+'T00:00:00.000Z');
        return !Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
      };
      if((dateFrom&&!validDate(dateFrom))||(dateTo&&!validDate(dateTo))||(dateFrom&&dateTo&&dateFrom>dateTo)){
        throw new Error('Select a valid inclusive date range.');
      }
      if(dateFrom){params.push(dateFrom);predicates.push('r.transaction_date>=$'+params.length);}
      if(dateTo){params.push(dateTo);predicates.push('r.transaction_date<=$'+params.length);}
      params.push(limit+1);
      var result=await tx.query(
        `select r.id,r.receipt_key,r.transaction_date,r.merchant,r.receipt_number,
                r.category,r.amount,r.currency_code,r.uploader_user_id,r.status,
                r.version,r.created_at,r.updated_at,u.full_name as uploader_name
         from company_receipt r
         join app_user u on u.master_fn=r.master_fn and u.user_id=r.uploader_user_id
         where ${predicates.join(' and ')}
         order by r.id desc limit $${params.length}`,
        params);
      var hasMore=result.rows.length>limit;
      var rows=result.rows.slice(0,limit).map(function(row){return {
        id:Number(row.id),receiptKey:row.receipt_key,transactionDate:row.transaction_date,
        merchant:row.merchant,receiptNumber:row.receipt_number,category:row.category,
        amount:String(row.amount),currency:row.currency_code,
        uploaderUserId:Number(row.uploader_user_id),uploaderName:row.uploader_name,
        status:row.status,version:Number(row.version),createdAt:row.created_at,updatedAt:row.updated_at,
      };});
      return {data:rows,meta:{scope:canReadCompany?'company':'own',actorUserId:myActorUserId(),limit:limit,
        nextCursor:hasMore&&rows.length?rows[rows.length-1].id:null,
        filters:{search:search,dateFrom:dateFrom,dateTo:dateTo},
        actions:{create:canCreate,edit:canEdit,void:canVoid}}};
    });
  }
  async function companyReceiptEvidence(query){
    requireEffectiveModuleForResource('expenses/company-receipts');
    query=query||{};
    var requestedLimit=Number(query.limit==null?25:query.limit);
    var limit=Number.isSafeInteger(requestedLimit)
      ?Math.max(1,Math.min(100,requestedLimit)):25;
    var afterId=query.afterId==null||query.afterId===''?null:Number(query.afterId);
    if(afterId!=null&&(!Number.isSafeInteger(afterId)||afterId<=0)){
      throw new Error('Company Receipt evidence cursor must be a positive integer.');
    }
    var search=String(query.search||'').trim();
    if(search.length>200) throw new Error('Search must be 200 characters or fewer.');
    return requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var permitted=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.create');
      if(!permitted) throw new Error('You cannot select Company Receipt evidence.');
      var rows=await state.runtime.commands.listCompanyReceiptEvidenceWithin(
        orm,SCOPE,actorId,{limit:limit,afterId:afterId,search:search});
      var hasMore=rows.length>limit;
      var data=rows.slice(0,limit).map(function(row){return {
        id:Number(row.id),documentId:Number(row.documentId),
        documentVersionId:Number(row.documentVersionId),documentKey:row.documentKey,
        originalFileName:row.originalFileName,sha256:row.sha256,mimeType:row.mimeType,
        sizeBytes:Number(row.sizeBytes),pageCount:Number(row.pageCount),
        recordStatus:row.recordStatus,scanStatus:row.scanStatus,
        extractionStatus:row.extractionStatus||null,inboxStatus:row.inboxStatus||null,
        createdAt:row.createdAt,
      };});
      return {data:data,meta:{scope:'uploader',employeeIndependent:true,eligibleOnly:true,
        limit:limit,nextCursor:hasMore&&data.length?data[data.length-1].id:null,
        filters:{search:search}}};
    });
  }
  async function documentContent(documentId,versionNo){
    if(!Number.isSafeInteger(documentId)||documentId<=0||!Number.isSafeInteger(versionNo)||versionNo<=0) throw new Error('Document identity is invalid.');
    var scope={masterFn:SCOPE.masterFn,companyFn:SCOPE.companyFn},actorId=myActorUserId();
    var stored=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx);
      var canManage=await state.runtime.commands.hasPermissionWithin(orm,scope,actorId,'documents.governance.manage');
      if(!canManage&&!await state.runtime.commands.hasPermissionWithin(orm,scope,actorId,'employee.self.read')) throw new Error('You cannot access document content.');
      var result=await state.runtime.commands.accessDemoDocument(orm,scope,{userId:actorId,canManage:canManage},documentId,versionNo);
      if(SCOPE.masterFn!==scope.masterFn||SCOPE.companyFn!==scope.companyFn||myActorUserId()!==actorId) throw new Error('The active document context changed.');
      return result;
    });
    return {data:{content:stored.content,contentType:stored.version.mimeType,versionNo:stored.version.versionNo,sha256:stored.version.sha256}};
  }
  async function companyReceipt(receiptId){
    requireEffectiveModuleForResource('expenses/company-receipts');
    var id=Number(receiptId);
    if(!Number.isSafeInteger(id)||id<=0) throw new Error('Company Receipt id is invalid.');
    return requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var canReadCompany=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.read_company');
      var canReadOwn=canReadCompany||await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.read_own');
      if(!canReadOwn) throw new Error('You cannot read Company Receipts.');
      var visibility=canReadCompany?'company':'own';
      var data=await state.runtime.commands.readCompanyReceiptWithin(
        orm,SCOPE,actorId,id,visibility);
      return {data:data,meta:{scope:visibility}};
    });
  }
  async function companyReceiptConfirmation(documentVersionId){
    requireEffectiveModuleForResource('expenses/company-receipts');
    var versionId=Number(documentVersionId);
    if(!Number.isSafeInteger(versionId)||versionId<=0){
      throw new Error('Company Receipt document version is invalid.');
    }
    var data=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var permitted=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.create');
      if(!permitted) throw new Error('You cannot confirm Company Receipts.');
      return state.runtime.commands.readCompanyReceiptConfirmationWithin(
        orm,SCOPE,actorId,versionId);
    });
    return {data:data,meta:{scope:'uploader',ocrIsSuggestionOnly:true,originalPreserved:true}};
  }
  async function createCompanyReceipt(payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    var data=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var permitted=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.create');
      if(!permitted) throw new Error('You cannot create Company Receipts.');
      return state.runtime.commands.createCompanyReceiptWithin(orm,SCOPE,actorId,payload||{});
    });
    await recordDemoAudit('company_receipt',data.id,'created',null,data);
    return {data:data,meta:{scope:'uploader',evidenceImmutable:true}};
  }
  async function updateCompanyReceipt(receiptId,payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    var id=Number(receiptId),body=payload||{};
    if(!Number.isSafeInteger(id)||id<=0) throw new Error('Company Receipt id is invalid.');
    var changed=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var permitted=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.edit');
      if(!permitted) throw new Error('You cannot edit Company Receipts.');
      return state.runtime.commands.updateCompanyReceiptWithin(
        orm,SCOPE,actorId,id,body.expectedVersion,body);
    });
    await recordDemoAudit('company_receipt',id,'updated',changed.before,changed.after);
    return {data:changed.after,meta:{scope:'uploader',evidenceImmutable:true}};
  }
  async function voidCompanyReceipt(receiptId,payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    var id=Number(receiptId),body=payload||{};
    if(!Number.isSafeInteger(id)||id<=0) throw new Error('Company Receipt id is invalid.');
    var changed=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var permitted=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.void');
      if(!permitted) throw new Error('You cannot void Company Receipts.');
      return state.runtime.commands.voidCompanyReceiptWithin(
        orm,SCOPE,actorId,id,body.expectedVersion,body.reason);
    });
    await recordDemoAudit('company_receipt',id,'voided',changed.before,changed.after);
    return {data:changed.after,meta:{scope:'uploader',tombstone:true}};
  }
  async function companyReceiptPack(payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    payload=payload||{};
    var expectedDigest=payload.selectionDigest;
    if(expectedDigest!==undefined&&(typeof expectedDigest!=='string'||!/^[a-f0-9]{64}$/.test(expectedDigest))) throw new Error('A valid reviewed selection digest is required.');
    function verifyReviewedDigest(actual){
      if(expectedDigest!==undefined&&expectedDigest!==actual) throw Object.assign(new Error('The Receipt Pack selection changed. Review the latest preview before confirming.'),{code:'company_receipt_pack_selection_changed'});
    }
    var packKey=String(payload.packKey||'').trim();
    if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(packKey)) throw new Error('A valid Receipt Pack key is required.');
    var search=String(payload.search||'').trim();
    var dateFrom=String(payload.dateFrom||''),dateTo=String(payload.dateTo||'');
    var datePattern=/^\d{4}-\d{2}-\d{2}$/;
    var validDate=function(value){
      if(!datePattern.test(value)) return false;
      var parsed=new Date(value+'T00:00:00.000Z');
      return !Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
    };
    if(search.length>200||!validDate(dateFrom)||!validDate(dateTo)||dateFrom>dateTo){
      throw new Error('Select a valid inclusive Receipt Pack date range.');
    }
    var locale=['en','ms','zh','ja','vi'].includes(String(payload.locale))?String(payload.locale):'en';
    var response=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var canReadCompany=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.read_company');
      var canReadOwn=canReadCompany||await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.read_own');
      if(!canReadOwn) throw new Error('You cannot create a Company Receipt Pack.');
      var visibility=canReadCompany?'company':'own';
      var filters={search:search,dateFrom:dateFrom,dateTo:dateTo};
      var packCommands=state.runtime.commands.companyReceiptPackCommands;
      var existing=await packCommands.readCompanyReceiptPackByKeyWithin(
        orm,SCOPE,actorId,visibility,{packKey:packKey,locale:locale,filters:filters});
      var result;
      if(existing){
        verifyReviewedDigest(existing.pack.sourceSha256);
        result=existing;
      }else{
        var selection=await packCommands.selectCompanyReceiptPackWithin(
          orm,SCOPE,actorId,visibility,filters);
        verifyReviewedDigest(selection.sourceSha256);
        result=await packCommands.createCompanyReceiptPackFromSelectionWithin(
          orm,SCOPE,actorId,visibility,{packKey:packKey,locale:locale,selection:selection});
      }
      return {data:result,meta:{immutableSnapshot:true,completeResult:true,missingDatesExcluded:true,currencyTotalsSeparated:true}};
    });
    if(!response.data.replayed){
      var createdPack=response.data.pack;
      await recordDemoAudit('company_receipt_pack',createdPack.id,'created',null,{
        filters:createdPack.filters,visibility:createdPack.visibility,
        sourceSha256:createdPack.sourceSha256,rowCount:createdPack.rowCount,
        documentCount:createdPack.documentCount,totals:createdPack.totals,
      });
    }
    return response;
  }
  async function companyReceiptPackPrepare(payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    payload=payload||{};
    return requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var canReadCompany=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.read_company');
      var canReadOwn=canReadCompany||await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.read_own');
      if(!canReadOwn) throw new Error('You cannot prepare a Company Receipt Pack.');
      var visibility=canReadCompany?'company':'own';
      var selection=await state.runtime.commands.selectCompanyReceiptPackWithin(
        orm,SCOPE,actorId,visibility,payload);
      return {data:{selectionDigest:selection.sourceSha256,visibility:visibility,
        filters:selection.filters,rows:selection.rows,totals:selection.totals,
        rowCount:selection.rowCount,documentCount:selection.documentCount,
        preparedAt:new Date().toISOString()},meta:{preparationOnly:true,
        authorizationRequired:true,completeResult:true}};
    });
  }
  function assistantAbortError(){
    var error=new Error('The Receipt assistant run was cancelled.');
    error.code='assistant_cancelled';
    return error;
  }
  function assertAssistantActive(signal){
    if(signal&&signal.aborted) throw assistantAbortError();
  }
  function assistantSources(rows){
    return (Array.isArray(rows)?rows:[]).slice(0,50).map(function(row){return {
      sourceType:'receipt',
      sourceId:'company-receipt:'+String(row.receiptId||row.id||'unknown')+':v'+String(row.receiptVersion||row.version||'unknown'),
      recordId:Number(row.receiptId||row.id)||null,
      recordVersion:Number(row.receiptVersion||row.version)||null,
      sourceSha256:row.documentSha256||row.evidenceSha256||null,
      artifactSha256:null,
      asOf:new Date().toISOString(),
    };});
  }
  async function withDemoReceiptAssistant(callback){
    requireEffectiveModuleForResource('expenses/company-receipts');
    var scope={masterFn:SCOPE.masterFn,companyFn:SCOPE.companyFn},actorId=myActorUserId();
    function assertContext(){
      if(scope.masterFn!==SCOPE.masterFn||scope.companyFn!==SCOPE.companyFn||actorId!==myActorUserId()) throw Object.assign(new Error('The active Company or user changed.'),{code:'assistant_scope_changed'});
    }
    return requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx);
      var canReadCompany=await state.runtime.commands.hasPermissionWithin(orm,scope,actorId,'expenses.company_receipts.read_company');
      var canReadOwn=canReadCompany||await state.runtime.commands.hasPermissionWithin(orm,scope,actorId,'expenses.company_receipts.read_own');
      if(!canReadOwn) throw new Error('You cannot use the Receipt assistant.');
      assertContext();
      var result=await callback(state.runtime.commands.receiptAssistantCommands,orm,scope,actorId,canReadCompany?'company':'own');
      assertContext();
      return result;
    });
  }
  async function receiptAssistant(payload,options){
    requireEffectiveModuleForResource('expenses/company-receipts');
    payload=payload||{};options=options||{};
    var message=String(payload.message||'').trim();
    if(!message) throw new Error('Describe the Receipt Pack you want to review.');
    var dateFrom=String(payload.dateFrom||''),dateTo=String(payload.dateTo||'');
    if(!dateFrom||!dateTo||dateFrom>dateTo) throw new Error('Select a valid inclusive Receipt Pack date range.');
    assertAssistantActive(options.signal);
    if(!globalThis.ReceiptDemoGateway) throw new Error('The Demo AI gateway is unavailable.');
    var initialScope=SCOPE.masterFn+'|'+SCOPE.companyFn+'|'+myActorUserId();
    var proposal=await globalThis.ReceiptDemoGateway.propose(payload,options);
    if(initialScope!==SCOPE.masterFn+'|'+SCOPE.companyFn+'|'+myActorUserId()) throw Object.assign(new Error('The active Company or user changed.'),{code:'assistant_scope_changed'});
    assertAssistantActive(options.signal);
    var search=String(payload.search||'').trim()||proposal.search;
    var packKey='assistant-demo-'+crypto.randomUUID().replace(/-/g,'');
    var intentKey='intent-demo-'+crypto.randomUUID().replace(/-/g,'');
    var locale=['en','ms','zh','ja','vi'].includes(String(payload.locale))?String(payload.locale):'en';
    var prepared=await withDemoReceiptAssistant(async function(commands,orm,scope,actorId,visibility){
      assertAssistantActive(options.signal);
      var result=await commands.prepare(orm,scope,actorId,visibility,{packKey:packKey,intentKey:intentKey,search:search,dateFrom:dateFrom,dateTo:dateTo,locale:locale});
      assertAssistantActive(options.signal);
      return result;
    });
    var intent=prepared.intent;
    var preview={selectionDigest:intent.selectionDigest,visibility:intent.visibility,
      filters:intent.filters,rows:intent.reviewedFacts.rows,totals:intent.reviewedFacts.totals,
      rowCount:intent.reviewedFacts.rowCount,documentCount:intent.reviewedFacts.documentCount,
      preparedAt:intent.createdAt.toISOString()};
    return {data:{
      runId:'assistant-demo-'+crypto.randomUUID(),state:'waiting',
      stateHistory:['draft','running','waiting'],provider:proposal.provider,model:proposal.model,
      providerCalls:proposal.providerCalls,retries:0,spentCostMicros:null,
      message:'The exact Receipt Pack contents are ready for your confirmation.',
      authoritativeCompletion:false,sources:assistantSources(preview.rows),toolResults:[],preview:preview,
      confirmation:{required:true,available:true,reason:'human_confirmation_required',intentId:intent.id,intentVersion:intent.version,
        intentKey:intentKey,packKey:packKey,filters:{search:search,dateFrom:dateFrom,dateTo:dateTo},
        locale:['en','ms','zh','ja','vi'].includes(String(payload.locale))?String(payload.locale):'en',
        visibility:preview.visibility||null,selectionDigest:preview.selectionDigest,payloadDigest:intent.payloadDigest,
        expiresAt:intent.expiresAt.toISOString()},
    },meta:{fixture:false,demo:true,costAvailable:false,tenantScope:'demo_adapter_derived',confirmationIsSeparate:true}};
  }
  async function receiptAssistantDecision(decision,payload){
    var data=await withDemoReceiptAssistant(function(commands,orm,scope,actorId){
      return commands.decide(orm,scope,actorId,String(decision||''),payload||{});
    });
    return {data:data,meta:{demo:true,persistedDecision:true}};
  }
  async function receiptAssistantExecute(payload,options){
    requireEffectiveModuleForResource('expenses/company-receipts');
    payload=payload||{};options=options||{};
    assertAssistantActive(options.signal);
    if(typeof payload.selectionDigest!=='string'||!/^[a-f0-9]{64}$/.test(payload.selectionDigest)) throw new Error('A valid reviewed selection digest is required.');
    var executed=await withDemoReceiptAssistant(async function(commands,orm,scope,actorId,visibility){
      assertAssistantActive(options.signal);
      var result=await commands.execute(orm,scope,actorId,visibility,payload);
      assertAssistantActive(options.signal);
      return result;
    });
    var response={data:executed};
    assertAssistantActive(options.signal);
    var pack=response&&response.data&&response.data.pack;
    if(!pack) throw new Error('The Receipt assistant did not receive a persisted Pack.');
    var pdf=await companyReceiptPackPdf(pack.id,'view');
    assertAssistantActive(options.signal);
    var content=pdf&&pdf.data&&pdf.data.content;
    var artifactSha256=null;
    if(content&&typeof crypto!=='undefined'&&crypto.subtle){
      var digest=await crypto.subtle.digest('SHA-256',content);
      artifactSha256=Array.from(new Uint8Array(digest)).map(function(byte){return byte.toString(16).padStart(2,'0');}).join('');
    }
    if(!artifactSha256) throw new Error('The Receipt assistant could not verify the PDF artifact.');
    return {data:{state:'succeeded',action:'receipt_pack.create',pack:pack,replayed:Boolean(response.data.replayed),verification:{
      pack:pack,artifact:{contentType:'application/pdf',byteLength:content.byteLength,artifactSha256:artifactSha256,
        sourceSha256:pack.sourceSha256,accessPurpose:'assistant_verified_receipt_pack'},
    }},meta:{demo:true,governedExecutor:'shared_g06_commands',persistedPackReadBack:true,artifactHashVerified:true}};
  }
  async function companyReceiptPacks(params){
    requireEffectiveModuleForResource('expenses/company-receipts');
    params=params||{};
    var limit=Number(params.limit==null?25:params.limit);
    var afterId=params.afterId==null?null:Number(params.afterId);
    if(!Number.isSafeInteger(limit)||limit<1||limit>100||
      (afterId!=null&&(!Number.isSafeInteger(afterId)||afterId<=0))){
      throw new Error('Receipt Pack history query is invalid.');
    }
    var response=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var canReadCompany=await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.read_company');
      var canReadOwn=canReadCompany||await state.runtime.commands.hasPermissionWithin(
        orm,SCOPE,actorId,'expenses.company_receipts.read_own');
      if(!canReadOwn) throw new Error('You cannot access Company Receipt Packs.');
      var paramsSql=[SCOPE.masterFn,SCOPE.companyFn,actorId];
      var visibility=canReadCompany?"p.visibility in ('own','company')":"p.visibility='own'";
      var cursor='';
      if(afterId!=null){paramsSql.push(afterId);cursor=' and p.id < $'+paramsSql.length;}
      var queryText='select p.* from company_receipt_pack p'
        +' where p.master_fn=$1 and p.company_fn=$2 and p.created_by_user_id=$3'
        +' and '+visibility+cursor
        +' order by p.created_at desc,p.id desc limit '+(limit+1);
      var result=await tx.query(queryText,paramsSql);
      var rows=result.rows.map(function(row){return {
        id:Number(row.id),packKey:row.pack_key,visibility:row.visibility,locale:row.locale,
        filters:row.filters,rows:row.rows,totals:row.totals,sourceSha256:row.source_sha256,
        rowCount:Number(row.row_count),documentCount:Number(row.document_count),
        retentionUntil:row.retention_until,legalHold:Boolean(row.legal_hold),recordVersion:Number(row.record_version),
        createdByUserId:Number(row.created_by_user_id),createdAt:row.created_at,
      };});
      return {data:rows,meta:{
        scope:'actor',accessVisibility:canReadCompany?'company':'own',immutableSnapshot:true,
        limit,nextCursor:rows.length>limit?rows[limit-1].id:null,
      }};
    });
    response.data=response.data.slice(0,limit);
    return response;
  }
  async function companyReceiptPackGet(packId){
    requireEffectiveModuleForResource('expenses/company-receipts');
    var id=Number(packId);
    if(!Number.isSafeInteger(id)||id<=0) throw new Error('Receipt Pack id is invalid.');
    var response=await companyReceiptPacks({limit:100});
    var pack=(response.data||[]).find(function(row){return Number(row.id)===id;});
    if(!pack) throw new Error('Receipt Pack is unavailable for the signed-in user and active Company.');
    return {data:pack,meta:{immutableSnapshot:true,completeResult:true,
      accessVisibility:response.meta&&response.meta.accessVisibility||'own'}};
  }
  async function companyReceiptPackLegalHold(packId,payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    payload=payload||{};
    var response=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var allowed=await state.runtime.commands.hasPermissionWithin(orm,SCOPE,actorId,'documents.governance.manage');
      if(!allowed) throw new Error('Receipt Pack governance permission is required.');
      return state.runtime.commands.setCompanyReceiptPackLegalHoldWithin(
        orm,SCOPE,actorId,Number(packId),Number(payload.expectedVersion),payload.legalHold,payload.reason);
    });
    await recordDemoAudit('company_receipt_pack',Number(packId),payload.legalHold?'legal_hold_set':'legal_hold_released',null,response);
    return {data:response,meta:{governed:true,appendOnly:true}};
  }
  async function companyReceiptPackInitiatePurge(packId,payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    payload=payload||{};
    var response=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var allowed=await state.runtime.commands.hasPermissionWithin(orm,SCOPE,actorId,'documents.records.manage');
      if(!allowed) throw new Error('Records-manager permission is required.');
      return state.runtime.commands.initiateCompanyReceiptPackPurgeWithin(
        orm,SCOPE,actorId,Number(packId),payload.reason);
    });
    await recordDemoAudit('company_receipt_pack',Number(packId),'purge_requested',null,response);
    return {data:response,meta:{governed:true,twoPersonReview:true}};
  }
  async function companyReceiptPackReviewPurge(requestId,payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    payload=payload||{};
    var response=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var allowed=await state.runtime.commands.hasPermissionWithin(orm,SCOPE,actorId,'documents.finance.review');
      if(!allowed) throw new Error('Finance review permission is required.');
      return state.runtime.commands.reviewCompanyReceiptPackPurgeWithin(
        orm,SCOPE,actorId,Number(requestId),Number(payload.expectedVersion),payload.decision,payload.reason);
    });
    await recordDemoAudit('company_receipt_pack_purge_request',Number(requestId),payload.decision==='approve'?'purge_approved':'purge_rejected',null,response);
    return {data:response,meta:{governed:true,twoPersonReview:true}};
  }
  async function companyReceiptPackExecutePurge(packId,payload){
    requireEffectiveModuleForResource('expenses/company-receipts');
    payload=payload||{};
    var rootOrm=state.runtime.createOrm(requireDemoDb());
    var actorId=myActorUserId();
    var allowed=await requireDemoDb().transaction(async function(tx){
      return state.runtime.commands.hasPermissionWithin(
        state.runtime.createOrm(tx),SCOPE,actorId,'documents.records.manage');
    });
    if(!allowed) throw new Error('Records-manager permission is required.');
    var response=await state.runtime.commands.executeCompanyReceiptPackPurge(
      rootOrm,SCOPE,actorId,Number(packId),Number(payload.requestId),Number(payload.expectedVersion));
    await recordDemoAudit('company_receipt_pack',Number(packId),'purge_executed',null,response);
    return {data:response,meta:{governed:true,tombstone:true}};
  }
  async function companyReceiptPackPdf(packId,action){
    requireEffectiveModuleForResource('expenses/company-receipts');
    action=String(action||'view');
    if(!['view','download','print'].includes(action)) throw new Error('Receipt Pack PDF action is invalid.');
    var response=await requireDemoDb().transaction(async function(tx){
      var orm=state.runtime.createOrm(tx),actorId=myActorUserId();
      var canReadCompany=await state.runtime.commands.hasPermissionWithin(orm,SCOPE,actorId,'expenses.company_receipts.read_company');
      var canReadOwn=canReadCompany||await state.runtime.commands.hasPermissionWithin(orm,SCOPE,actorId,'expenses.company_receipts.read_own');
      if(!canReadOwn) throw new Error('You cannot access a Company Receipt Pack.');
      var stored=(await tx.query(
        'select * from company_receipt_pack where master_fn=$1 and company_fn=$2 and id=$3 and created_by_user_id=$4 limit 1',
        [SCOPE.masterFn,SCOPE.companyFn,Number(packId),actorId])).rows[0];
      if(!stored) throw new Error('Receipt Pack is unavailable for the signed-in user and active Company.');
      var pack={id:Number(stored.id),packKey:stored.pack_key,locale:stored.locale,filters:stored.filters,
        rows:stored.rows,totals:stored.totals,sourceSha256:stored.source_sha256,rowCount:Number(stored.row_count),
        documentCount:Number(stored.document_count),retentionUntil:stored.retention_until,
        legalHold:Boolean(stored.legal_hold),recordVersion:Number(stored.record_version),createdAt:stored.created_at};
      var documents=[],totalSourceBytes=0,maxSourceBytes=250*1024*1024;
      for(var row of pack.rows){
        var version=(await tx.query(
          `select v.*,b.content,(select status from document_scan_job j where j.master_fn=v.master_fn and j.company_fn=v.company_fn and j.version_id=v.id order by j.id desc limit 1) as scan_status
           from document_version v join document_blob b on b.master_fn=v.master_fn and b.company_fn=v.company_fn and b.version_id=v.id
           where v.master_fn=$1 and v.company_fn=$2 and v.id=$3 limit 1`,
          [SCOPE.masterFn,SCOPE.companyFn,row.documentVersionId])).rows[0];
        if(!version||Number(version.document_id)!==Number(row.documentId)||version.sha256!==row.documentSha256||version.scan_status!=='clean'){
          throw new Error('Frozen Receipt Pack evidence is unavailable or not clean.');
        }
        var content=version.content instanceof Uint8Array?version.content:new Uint8Array(version.content||[]);
        totalSourceBytes+=content.byteLength;
        if(totalSourceBytes>maxSourceBytes) throw new Error('Receipt Pack source files exceed the 250 MB rendering limit.');
        var digest=await crypto.subtle.digest('SHA-256',content);
        var contentSha256=Array.from(new Uint8Array(digest)).map(function(byte){return byte.toString(16).padStart(2,'0');}).join('');
        if(contentSha256!==row.documentSha256) throw new Error('Frozen Receipt Pack evidence failed integrity verification.');
        documents.push({fileName:row.originalFileName,mimeType:version.mime_type,sha256:version.sha256,content:content});
      }
      var pdfContent=await state.runtime.commands.renderCompanyReceiptPackPdf(pack,documents);
      return {data:{content:pdfContent,mimeType:'application/pdf',sourceSha256:pack.sourceSha256,
        fileName:`company-receipt-pack-${pack.filters.dateFrom}-${pack.filters.dateTo}.pdf`,
        packId:Number(packId),rowCount:pack.rowCount,documentCount:pack.documentCount},
        meta:{immutableSnapshot:true,cacheControl:'no-store'}};
    });
    await recordDemoAudit('company_receipt_pack',Number(packId),'pdf_'+action,null,{
      sourceSha256:response.data.sourceSha256,rowCount:response.data.rowCount,
      documentCount:response.data.documentCount,
    });
    return response;
  }
  var my={
    context:async function(){
      var data=await withMyActor(async function(orm,actor){
        var canReadTeam=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.team.read');
        var canWriteLeave=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.leave.write');
        var canWriteReceipts=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.receipts.write');
        var canWriteClaims=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.claims.write');
        var canManagePayout=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.payout.manage');
        var teamEmployeeIds=canReadTeam
          ?await state.runtime.commands.resolveTeamEmployeeIdsWithin(orm,SCOPE,actor.id)
          :[];
        var leaveTypes=await state.runtime.commands.listAvailableLeaveTypesWithin(orm,SCOPE);
        var annualLeaveBalance=await state.runtime.commands.projectEmployeeAnnualLeaveWithin(
          orm,SCOPE,actor.id);
        return {
          company:{
            companyFn:SCOPE.companyFn,
            name:DB.company&&DB.company.name||SCOPE.companyFn,
            country:DB.company&&DB.company.country||'',
            currency:DB.company&&DB.company.currency||'',
            taxRegime:DB.company&&DB.company.taxRegime||'',
            locale:typeof getLang==='function'?getLang():'en',
          },
          employee:actor,
          leaveTypes:leaveTypes,
          annualLeaveBalance:annualLeaveBalance,
          capabilities:{
            leave:{available:true,writable:canWriteLeave},
            claims:{available:true,writable:canWriteClaims},
            receipts:{available:true,writable:canWriteReceipts},
            payout:{available:true,writable:canManagePayout},
            team:{available:canReadTeam,employeeCount:teamEmployeeIds.length},
          },
        };
      });
      return {data:data,meta:{actorDerived:true}};
    },
    leaveRequests:async function(){
      var data=await withMyActor(function(orm,actor){
        return state.runtime.commands.listActorLeaveWithin(orm,SCOPE,actor.id);
      });
      return {data:data,meta:{actorDerived:true,limit:100}};
    },
    leaveApplication:async function(id){
      var data=await withMyActor(function(orm,actor){
        return state.runtime.commands.readGovernedLeaveWithin(orm,SCOPE,{
          userId:myActorUserId(),employeeId:actor.id,
        },Number(id));
      });
      return {data:data,meta:{actorDerived:true,privacy:'owner_private'}};
    },
    createLeaveDraft:async function(payload){
      var data=await withMyActor(async function(orm,actor){
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.leave.write');
        if(!canWrite) throw new Error('You cannot maintain your leave applications.');
        return state.runtime.commands.createLeaveDraftWithin(orm,SCOPE,{
          userId:myActorUserId(),employeeId:actor.id,
        },actor.id,payload||{});
      });
      return {data:data,meta:{actorDerived:true}};
    },
    leaveAction:async function(id,name,payload){
      payload=payload||{};
      var data=await withMyActor(async function(orm,actor){
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.leave.write');
        if(!canWrite) throw new Error('You cannot maintain your leave applications.');
        var requestId=Number(id);
        var version=Number(payload.expectedVersion);
        var leaveActor={userId:myActorUserId(),employeeId:actor.id};
        if(name==='amend'){
          return state.runtime.commands.amendLeaveApplicationWithin(
            orm,SCOPE,leaveActor,requestId,version,payload);
        }
        if(name==='submit'){
          return state.runtime.commands.submitLeaveApplicationWithin(
            orm,SCOPE,leaveActor,requestId,version);
        }
        if(name==='withdraw'){
          return state.runtime.commands.withdrawLeaveApplicationWithin(
            orm,SCOPE,leaveActor,requestId,version,String(payload.reason||''));
        }
        if(name==='void'){
          return state.runtime.commands.voidOwnLeaveApplicationWithin(
            orm,SCOPE,leaveActor,requestId,version,String(payload.reason||''));
        }
        if(name==='request-cancellation'){
          return state.runtime.commands.requestApprovedLeaveCancellationWithin(
            orm,SCOPE,leaveActor,requestId,version,String(payload.reason||''));
        }
        throw new Error('Unsupported leave action.');
      });
      return {data:data,meta:{actorDerived:true}};
    },
    claims:async function(){
      var data=await withMyActor(function(orm){
        return state.runtime.commands.listEmployeeExpenseClaimsWithin(
          orm,SCOPE,myActorUserId());
      });
      return {data:data,meta:{actorDerived:true,availability:'canonical',ownership:'employee',limit:100}};
    },
    claim:async function(id){
      var data=await withMyActor(function(orm){
        return state.runtime.commands.readEmployeeExpenseClaimWithin(
          orm,SCOPE,myActorUserId(),Number(id));
      });
      return {data:data,meta:{
        actorDerived:true,ownership:'employee',
        privacy:'owner_only_duplicate_evidence_redacted',
      }};
    },
    payoutProfile:async function(){
      var data=await withMyActor(function(orm){
        return state.runtime.commands.readOwnMaskedPayoutProfileWithin(
          orm,SCOPE,myActorUserId());
      });
      return {data:data,meta:{
        actorDerived:true,ownership:'employee',sensitiveFields:'masked',
      }};
    },
    savePayoutProfile:async function(payload){
      payload=payload||{};
      var data=await withMyActor(async function(orm){
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.payout.manage');
        if(!canWrite) throw new Error('You cannot maintain your payout profile.');
        return state.runtime.commands.upsertOwnPayoutProfileWithin(
          orm,SCOPE,myActorUserId(),
          payload.expectedVersion==null?null:Number(payload.expectedVersion),
          payload,
          encryptDemoCredential);
      });
      return {data:data,meta:{
        actorDerived:true,ownership:'employee',sensitiveFields:'masked',
      }};
    },
    revealPayoutProfile:async function(purpose){
      var data=await withMyActor(async function(orm,actor){
        var canReveal=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.payout.manage');
        if(!canReveal) throw new Error('You cannot reveal your payout profile.');
        return state.runtime.commands.revealPayoutProfileWithin(
          orm,SCOPE,myActorUserId(),actor.id,String(purpose||''),
          decryptDemoCredential);
      });
      return {data:data,meta:{
        actorDerived:true,ownership:'employee',sensitiveAccess:'audited',
      }};
    },
    payoutProfiles:async function(){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payout.verify');
        if(!allowed) throw new Error('Payout profile verification permission is required.');
        return state.runtime.commands.listMaskedPayoutProfilesWithin(orm,SCOPE);
      });
      return {data:data,meta:{sensitiveFields:'masked',limit:200}};
    },
    verifyPayoutProfile:async function(employeeId,expectedVersion,reason){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payout.verify');
        if(!allowed) throw new Error('Payout profile verification permission is required.');
        return state.runtime.commands.verifyPayoutProfileWithin(
          orm,SCOPE,myActorUserId(),Number(employeeId),Number(expectedVersion),
          String(reason||''));
      });
      return {data:data,meta:{sensitiveFields:'masked'}};
    },
    revealEmployeePayoutProfile:async function(employeeId,purpose){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payout.reveal');
        if(!allowed) throw new Error('Payout profile reveal permission is required.');
        return state.runtime.commands.revealPayoutProfileWithin(
          orm,SCOPE,myActorUserId(),Number(employeeId),String(purpose||''),
          decryptDemoCredential);
      });
      return {data:data,meta:{sensitiveAccess:'audited'}};
    },
    reimbursementCandidates:async function(currency){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canPrepare=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.prepare');
        var canRelease=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.release');
        if(!canPrepare&&!canRelease){
          throw new Error('Reimbursement payment permission is required.');
        }
        return state.runtime.commands.listOpenReimbursementPayablesWithin(
          orm,SCOPE,String(currency||''));
      });
      return {data:data,meta:{
        onlyOpenPostedEmployeePayables:true,payoutProfiles:'verified_masked',limit:500,
      }};
    },
    reimbursementBatches:async function(){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canPrepare=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.prepare');
        var canRelease=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.release');
        if(!canPrepare&&!canRelease){
          throw new Error('Reimbursement payment permission is required.');
        }
        return state.runtime.commands.listReimbursementBatchesWithin(orm,SCOPE);
      });
      return {data:data,meta:{
        sensitiveFields:'masked',releaseSnapshot:'encrypted',limit:200,
      }};
    },
    createReimbursementBatch:async function(payload){
      payload=payload||{};
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.prepare');
        if(!allowed) throw new Error('Reimbursement preparation permission is required.');
        return state.runtime.commands.createReimbursementBatchWithin(
          orm,SCOPE,myActorUserId(),payload);
      });
      return {data:data,meta:{makerChecker:true,sensitiveFields:'masked'}};
    },
    replaceReimbursementBatchLines:async function(batchId,expectedVersion,postingIds){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.prepare');
        if(!allowed) throw new Error('Reimbursement preparation permission is required.');
        return state.runtime.commands.replaceReimbursementBatchLinesWithin(
          orm,SCOPE,myActorUserId(),Number(batchId),Number(expectedVersion),
          Array.isArray(postingIds)?postingIds.map(Number):[]);
      });
      return {data:data,meta:{makerChecker:true,sensitiveFields:'masked'}};
    },
    releaseReimbursementBatch:async function(batchId,expectedVersion,reason){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.release');
        if(!allowed) throw new Error('Reimbursement release permission is required.');
        return state.runtime.commands.releaseReimbursementBatchWithin(
          orm,SCOPE,myActorUserId(),Number(batchId),Number(expectedVersion),
          String(reason||''));
      });
      return {data:data,meta:{
        makerChecker:true,membership:'immutable_after_release',sensitiveFields:'masked',
      }};
    },
    reimbursementPaymentEvidence:async function(){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.export');
        if(!allowed) throw new Error('Reimbursement bank export permission is required.');
        return state.runtime.commands.listReimbursementPaymentEvidenceWithin(orm,SCOPE);
      });
      return {data:data,meta:{
        artifactContent:'encrypted_omitted',resultEvidence:'immutable',limit:500,
      }};
    },
    configureReimbursementBankTemplate:async function(payload){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.template.manage');
        if(!allowed) throw new Error('Bank template permission is required.');
        return state.runtime.commands.configureReimbursementBankTemplateWithin(
          orm,SCOPE,myActorUserId(),payload||{});
      });
      return {data:data,meta:{versioned:true,status:'confirmed'}};
    },
    generateReimbursementBankExport:async function(payload){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.export');
        if(!allowed) throw new Error('Reimbursement bank export permission is required.');
        return state.runtime.commands.generateReimbursementBankExportWithin(
          orm,SCOPE,myActorUserId(),payload||{},{
            encrypt:encryptDemoCredential,
            decrypt:decryptDemoCredential,
            hash:function(value){return state.runtime.sha256Hex(value);},
          });
      });
      return {data:data,meta:{artifactContent:'encrypted_omitted',integrity:'sha256'}};
    },
    downloadReimbursementBankExport:async function(exportId,accessKey,purpose){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.artifact.download');
        if(!allowed) throw new Error('Bank artifact download permission is required.');
        return state.runtime.commands.accessReimbursementBankExportWithin(
          orm,SCOPE,myActorUserId(),Number(exportId),String(accessKey||''),
          String(purpose||''),{
            encrypt:encryptDemoCredential,
            decrypt:decryptDemoCredential,
            hash:function(value){return state.runtime.sha256Hex(value);},
          });
      });
      return {data:data,meta:{sensitiveAccess:'audited',cacheControl:'no-store'}};
    },
    importReimbursementBankResults:async function(payload){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var allowed=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'expenses.payment.result.import');
        if(!allowed) throw new Error('Bank result import permission is required.');
        return state.runtime.commands.importReimbursementBankResultsWithin(
          orm,SCOPE,myActorUserId(),payload||{});
      });
      return {data:data,meta:{settlementPosting:'successful_lines_only',idempotent:true}};
    },
    createTaxEvidenceSnapshot:async function(payload){
      var filters=payload&&payload.filters||{};
      var startDate=String(filters.startDate||'');
      var endDate=String(filters.endDate||'');
      var result=await requireDemoDb().query(
        `select ep.id as posting_id,ep.posting_date,ep.journal_ref,ep.claim_version,
                ep.payment_source,ep.functional_currency,ep.base_expense,
                ep.base_input_tax,ep.base_gross,c.id as claim_id,c.claim_no,
                c.owner_user_id,l.id as line_id,l.line_no,l.merchant,
                l.merchant_tax_number,l.transaction_date,l.purpose,l.category_code,
                l.original_currency,l.original_gross,p.tax_treatment,p.tax_code,
                p.tax_rate,p.input_tax_recoverable_pct,e.id as employee_id,
                e.employee_no,e.full_name as employee_name,e.department as employee_department,
                d.id as evidence_document_id,d.original_file_name as evidence_file_name,d.record_status,
                d.paper_custody_status,d.paper_original_reference,d.retention_until,d.legal_hold,
                v.id as evidence_version_id,v.sha256 as evidence_sha256,s.status as scan_status,
                coalesce((select jsonb_agg(a.dimension_key order by a.allocation_no)
                  from expense_allocation a where a.master_fn=l.master_fn
                    and a.company_fn=l.company_fn and a.line_id=l.id
                    and a.dimension_type='project'),'[]'::jsonb) as project_keys,
                coalesce((select jsonb_agg(jsonb_build_object(
                  'fieldKey',f.field_key,'value',f.value_text,
                  'normalizedValue',f.normalized_value,'confidence',f.confidence,
                  'reviewState',f.review_state,'model',f.model) order by f.field_key,f.candidate_no)
                  from document_extraction_field f where f.master_fn=l.master_fn
                    and f.company_fn=l.company_fn and f.extraction_id=i.extraction_id),'[]'::jsonb) as ocr_fields
         from expense_posting ep
         join expense_claim c on c.master_fn=ep.master_fn and c.company_fn=ep.company_fn and c.id=ep.claim_id
         join expense_claim_line l on l.master_fn=ep.master_fn and l.company_fn=ep.company_fn and l.id=ep.line_id
         join expense_line_policy_snapshot p on p.master_fn=ep.master_fn and p.company_fn=ep.company_fn and p.id=ep.policy_snapshot_id
         left join employee e on e.master_fn=ep.master_fn and e.company_fn=ep.company_fn and e.user_id=c.owner_user_id
         left join receipt_inbox_item i on i.master_fn=ep.master_fn and i.company_fn=ep.company_fn and i.id=l.receipt_inbox_item_id
         left join document_version v on v.master_fn=ep.master_fn and v.company_fn=ep.company_fn and v.id=i.version_id
         left join managed_document d on d.master_fn=ep.master_fn and d.company_fn=ep.company_fn and d.id=v.document_id
         left join document_scan_job s on s.master_fn=ep.master_fn and s.company_fn=ep.company_fn and s.version_id=v.id
         where ep.master_fn=$1 and ep.company_fn=$2 and ep.posting_date >= $3 and ep.posting_date <= $4
         order by ep.posting_date,ep.id limit 5001`,
        [SCOPE.masterFn,SCOPE.companyFn,startDate,endDate]);
      var selectedEmployees=(filters.employeeIds||[]).map(Number);
      var categories=filters.categoryCodes||[],projects=filters.projectKeys||[];
      var currencies=filters.currencyCodes||[],taxStates=filters.taxStates||[];
      var completenessStates=filters.completeness||[],paperStates=filters.paperCustodyStatuses||[];
      var facts=result.rows.map(function(row){
        var ocrFields=Array.isArray(row.ocr_fields)?row.ocr_fields:[];
        var completeness=!row.evidence_version_id?'missing_receipt':
          row.scan_status==='clean'&&row.evidence_document_id
            &&row.record_status!=='voided'&&row.record_status!=='draft'
            ?'complete':'unverified_receipt';
        var confidences=ocrFields.map(function(field){return Number(field.confidence);}).filter(Number.isFinite);
        return {
          postingId:Number(row.posting_id),postingDate:row.posting_date,journalRef:row.journal_ref,
          claimId:Number(row.claim_id),claimNo:row.claim_no,claimVersion:Number(row.claim_version),
          ownerUserId:Number(row.owner_user_id),employeeId:row.employee_id==null?null:Number(row.employee_id),
          employeeNo:row.employee_no,employeeName:row.employee_name,employeeDepartment:row.employee_department,
          lineId:Number(row.line_id),lineNo:Number(row.line_no),merchant:row.merchant,
          merchantTaxNumber:row.merchant_tax_number,transactionDate:row.transaction_date,purpose:row.purpose,
          categoryCode:row.category_code,projectKeys:row.project_keys||[],paymentSource:row.payment_source,
          originalCurrency:row.original_currency,originalGross:String(row.original_gross),
          functionalCurrency:row.functional_currency,baseExpense:String(row.base_expense),
          baseInputTax:String(row.base_input_tax),baseGross:String(row.base_gross),
          taxTreatment:row.tax_treatment,taxCode:row.tax_code,taxRate:String(row.tax_rate),
          inputTaxRecoverablePct:String(row.input_tax_recoverable_pct),completeness:completeness,
          ocrMinConfidence:confidences.length?String(Math.min.apply(Math,confidences)):null,
          ocrReviewState:ocrFields.some(function(field){return field.reviewState!=='accepted';})?'review_required':(ocrFields.length?'accepted':null),
          ocrFields:ocrFields,evidenceDocumentId:row.evidence_document_id==null?null:Number(row.evidence_document_id),
          evidenceVersionId:row.evidence_version_id==null?null:Number(row.evidence_version_id),
          evidenceSha256:row.evidence_sha256,evidenceFileName:row.evidence_file_name,
          paperCustodyStatus:row.paper_custody_status,paperOriginalReference:row.paper_original_reference,
          retentionUntil:row.retention_until,legalHold:Boolean(row.legal_hold),
        };
      }).filter(function(row){
        return (!selectedEmployees.length||selectedEmployees.indexOf(row.employeeId)!==-1)
          &&(!categories.length||categories.indexOf(row.categoryCode)!==-1)
          &&(!projects.length||row.projectKeys.some(function(key){return projects.indexOf(key)!==-1;}))
          &&(!currencies.length||currencies.indexOf(row.originalCurrency)!==-1)
          &&(!taxStates.length||taxStates.indexOf(row.taxTreatment)!==-1)
          &&(!completenessStates.length||completenessStates.indexOf(row.completeness)!==-1)
          &&(!paperStates.length||paperStates.indexOf(row.paperCustodyStatus)!==-1);
      });
      if(!facts.length) throw new Error('No posted expense evidence matches the selected filters.');
      var sourceSha256=await state.runtime.sha256Hex(JSON.stringify({filters:filters,lines:facts}));
      var sum=function(key){return facts.reduce(function(total,row){return total+Number(row[key]||0);},0).toFixed(2);};
      return {data:{snapshot:{
        id:'demo-'+sourceSha256.slice(0,12),snapshotKey:String(payload&&payload.snapshotKey||''),
        filters:filters,sourceSha256:sourceSha256,rowCount:facts.length,
        documentCount:new Set(facts.map(function(row){return row.evidenceVersionId;}).filter(Boolean)).size,
        originalGross:sum('originalGross'),baseExpense:sum('baseExpense'),
        baseInputTax:sum('baseInputTax'),baseGross:sum('baseGross'),
        createdByUserId:myActorUserId(),createdAt:new Date().toISOString(),
      },lines:facts.map(function(facts,index){return {id:index+1,ordinal:index+1,facts:facts};}),replayed:false},
      meta:{demo:true,sourceSnapshot:'ephemeral-read-only',packageGeneration:'api-worker'}};
    },
    createTaxEvidenceJob:async function(){
      throw new Error(
        'Tax evidence package generation uses the production report worker in API mode.');
    },
    taxEvidenceJob:async function(){
      throw new Error(
        'Tax evidence report jobs are available through the production API.');
    },
    documentProcessingPolicy:async function(){
      var data=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.getDocumentProcessingPolicyWithin(
          state.runtime.createOrm(tx),SCOPE);
      });
      return {data:data,meta:{localOcrDefault:true,demo:true}};
    },
    updateDocumentProcessingPolicy:async function(payload){
      var input=payload||{};
      var data=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.configureDocumentProcessingPolicyWithin(
          state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),input);
      });
      return {data:data,meta:{demo:true,credentialsPersisted:false}};
    },
    documentGovernance:async function(){
      throw new Error('Document governance details are available through the production API.');
    },
    setDocumentPaperCustody:async function(){
      throw new Error('Paper custody updates are available through the production API.');
    },
    configureTaxEvidenceRetention:async function(){
      throw new Error(
        'Tax evidence retention governance is available through the production API.');
    },
    sealTaxEvidencePack:async function(){
      throw new Error(
        'Tax evidence pack sealing is available through the production API.');
    },
    taxEvidencePack:async function(){
      throw new Error(
        'Tax evidence sealed packs are available through the production API.');
    },
    taxEvidencePackLegalHold:async function(){
      throw new Error(
        'Tax evidence legal holds are available through the production API.');
    },
    accessTaxEvidenceArtifact:async function(){
      throw new Error(
        'Tax evidence artifact access is available through the production API.');
    },
    expenseApprovals:async function(){
      await withMyActor(function(){return null;});
      return {data:[],meta:{
        actorDerived:true,privacy:'employee_facts_read_only',
        availability:'api_write_commands',
      }};
    },
    expenseApprovalAction:async function(){
      throw new Error('Expense approval write commands require API mode.');
    },
    expenseDuplicateOverride:async function(){
      throw new Error('Expense duplicate override requires API mode.');
    },
    receipts:async function(){
      await withMyActor(function(){ return null; });
      var result=await requireDemoDb().query(
        `select d.id,d.document_key,d.original_file_name,d.current_version_no,
                v.id as document_version_id,
                d.retention_until,d.legal_hold,d.record_status,d.record_version,
                d.void_reason,d.paper_custody_status,d.created_at,
                v.sha256,v.mime_type,v.size_bytes,v.page_count,v.storage_backend,
                s.status as scan_status,s.result_code as scan_result_code,
                x.status as extraction_status,x.provider as extraction_provider,
                i.status as inbox_status,i.review_reasons,i.duplicate_of_version_id,
                i.submission_kind,i.submitted_at,
                a.auto_submit_authorized
         from managed_document d
         join document_version v
           on v.master_fn=d.master_fn and v.company_fn=d.company_fn
          and v.document_id=d.id and v.version_no=d.current_version_no
         left join document_scan_job s
           on s.master_fn=v.master_fn and s.company_fn=v.company_fn and s.version_id=v.id
         left join document_extraction x
           on x.master_fn=v.master_fn and x.company_fn=v.company_fn
          and x.version_id=v.id and x.extraction_version=1
         left join receipt_inbox_item i
           on i.master_fn=v.master_fn and i.company_fn=v.company_fn and i.version_id=v.id
         left join receipt_upload_authorization a
           on a.master_fn=v.master_fn and a.company_fn=v.company_fn and a.version_id=v.id
         where d.master_fn=$1 and d.company_fn=$2 and d.owner_user_id=$3
           and d.purpose='receipt'
         order by d.created_at desc,d.id desc limit 100`,
        [SCOPE.masterFn,SCOPE.companyFn,myActorUserId()]);
      return {data:result.rows.map(function(row){return {
        id:Number(row.id),documentVersionId:Number(row.document_version_id),documentKey:row.document_key,
        originalFileName:row.original_file_name,currentVersionNo:Number(row.current_version_no),
        retentionUntil:row.retention_until,legalHold:Boolean(row.legal_hold),createdAt:row.created_at,
        recordStatus:row.record_status,recordVersion:Number(row.record_version),
        voidReason:row.void_reason,paperCustodyStatus:row.paper_custody_status,
        sha256:row.sha256,mimeType:row.mime_type,sizeBytes:Number(row.size_bytes),
        pageCount:Number(row.page_count),storageBackend:row.storage_backend,
        scanStatus:row.scan_status,scanResultCode:row.scan_result_code,
        extractionStatus:row.extraction_status,extractionProvider:row.extraction_provider,
        inboxStatus:row.inbox_status,reviewReasons:row.review_reasons||[],
        duplicateOfVersionId:row.duplicate_of_version_id==null?null:Number(row.duplicate_of_version_id),
        submissionKind:row.submission_kind,submittedAt:row.submitted_at,
        autoSubmitAuthorized:Boolean(row.auto_submit_authorized),
      };}),meta:{actorDerived:true,availability:'capture',scanning:'fail_closed',
        receiptInbox:'confidence_governed',limit:100}};
    },
    uploadReceipt:async function(draft){
      draft=draft||{};
      var content=new Uint8Array(await draft.blob.arrayBuffer());
      var validated=await state.runtime.commands.validateReceiptUpload({
        fileName:String(draft.name||''),declaredMimeType:String(draft.type||''),content:content,
      });
      var draftId=String(draft.id||'');
      if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{7,127}$/.test(draftId)){
        var idError=new Error('A stable client draft identifier is required.');
        idError.code='receipt_draft_id_invalid';throw idError;
      }
      var digest=new Uint8Array(await crypto.subtle.digest('SHA-256',validated.content));
      var hash=Array.from(digest).map(function(value){return value.toString(16).padStart(2,'0');}).join('');
      var result=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canRead=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.self.read');
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.receipts.write');
        if(!canRead||!canWrite) throw new Error('You cannot upload receipt evidence.');
        await state.runtime.commands.resolveActorEmployeeWithin(orm,SCOPE,myActorUserId());
        var key='receipt:'+myActorUserId()+':'+draftId;
        var existing=await tx.query(
          `select d.*,v.id as version_id,v.sha256,v.mime_type,v.size_bytes,
                  v.page_count,v.storage_backend
           from managed_document d join document_version v
             on v.master_fn=d.master_fn and v.company_fn=d.company_fn
            and v.document_id=d.id and v.version_no=1
           where d.master_fn=$1 and d.company_fn=$2 and d.document_key=$3 limit 1`,
          [SCOPE.masterFn,SCOPE.companyFn,key]);
        if(existing.rows[0]){
          var row=existing.rows[0];
          if(row.sha256!==hash||row.mime_type!==validated.mimeType
            ||Number(row.size_bytes)!==validated.content.byteLength
            ||Number(row.page_count)!==validated.pageCount){
            var conflict=new Error('This receipt draft key is already used by different content.');
            conflict.code='document_key_conflict';throw conflict;
          }
          await tx.query(
            `insert into receipt_upload_authorization
               (master_fn,company_fn,version_id,uploader_user_id,auto_submit_authorized,
                authorized_at,statement_version)
             values ($1,$2,$3,$4,$5,$6,'receipt-auto-submit-v1')
             on conflict (master_fn,company_fn,version_id) do nothing`,
            [SCOPE.masterFn,SCOPE.companyFn,row.version_id,myActorUserId(),
             Boolean(draft.autoSubmitAuthorized),
             draft.autoSubmitAuthorized?new Date():null]);
          var existingAuthorization=await tx.query(
            `select auto_submit_authorized from receipt_upload_authorization
             where master_fn=$1 and company_fn=$2 and version_id=$3 limit 1`,
            [SCOPE.masterFn,SCOPE.companyFn,row.version_id]);
          await tx.query(
            `insert into document_scan_job
               (master_fn,company_fn,version_id,status,last_error)
             values ($1,$2,$3,'unavailable','Static Demo has no malware scanner.')
             on conflict (master_fn,company_fn,version_id) do update
             set status=case when document_scan_job.status='queued' then 'unavailable'
                 else document_scan_job.status end,
                 last_error=case when document_scan_job.status='queued'
                   then 'Static Demo has no malware scanner.' else document_scan_job.last_error end`,
            [SCOPE.masterFn,SCOPE.companyFn,row.version_id]);
          await tx.query(
            `insert into outbox_event
               (master_fn,company_fn,topic,aggregate_type,aggregate_id,payload)
             values ($1,$2,'document.scan.requested','document_version',$3,$4)
             on conflict do nothing`,
            [SCOPE.masterFn,SCOPE.companyFn,String(row.version_id),
             JSON.stringify({versionId:Number(row.version_id)})]);
          return {row:row,replayed:true,
            autoSubmitAuthorized:Boolean(existingAuthorization.rows[0].auto_submit_authorized)};
        }
        var retention=new Date();retention.setUTCFullYear(retention.getUTCFullYear()+7);
        var inserted=await tx.query(
          `insert into managed_document
             (master_fn,company_fn,document_key,purpose,owner_user_id,original_file_name,
              current_version_no,retention_until,legal_hold,created_by_user_id)
           values ($1,$2,$3,'receipt',$4,$5,1,$6,false,$4) returning *`,
          [SCOPE.masterFn,SCOPE.companyFn,key,myActorUserId(),validated.fileName,retention]);
        var documentRow=inserted.rows[0];
        var version=await tx.query(
          `insert into document_version
             (master_fn,company_fn,document_id,version_no,sha256,mime_type,size_bytes,
              page_count,storage_backend,created_by_user_id)
           values ($1,$2,$3,1,$4,$5,$6,$7,'database',$8) returning *`,
          [SCOPE.masterFn,SCOPE.companyFn,documentRow.id,hash,validated.mimeType,
           validated.content.byteLength,validated.pageCount,myActorUserId()]);
        await tx.query(
          `insert into document_blob (master_fn,company_fn,version_id,content)
           values ($1,$2,$3,$4)`,
          [SCOPE.masterFn,SCOPE.companyFn,version.rows[0].id,validated.content]);
        await tx.query(
          `insert into receipt_upload_authorization
             (master_fn,company_fn,version_id,uploader_user_id,auto_submit_authorized,
              authorized_at,statement_version)
           values ($1,$2,$3,$4,$5,$6,'receipt-auto-submit-v1')
           on conflict (master_fn,company_fn,version_id) do nothing`,
          [SCOPE.masterFn,SCOPE.companyFn,version.rows[0].id,myActorUserId(),
           Boolean(draft.autoSubmitAuthorized),
           draft.autoSubmitAuthorized?new Date():null]);
        await tx.query(
          `insert into document_scan_job
             (master_fn,company_fn,version_id,status,last_error)
           values ($1,$2,$3,'unavailable','Static Demo has no malware scanner.')
           on conflict (master_fn,company_fn,version_id) do nothing`,
          [SCOPE.masterFn,SCOPE.companyFn,version.rows[0].id]);
        await tx.query(
          `insert into outbox_event
             (master_fn,company_fn,topic,aggregate_type,aggregate_id,payload)
           values ($1,$2,'document.scan.requested','document_version',$3,$4)
           on conflict do nothing`,
          [SCOPE.masterFn,SCOPE.companyFn,String(version.rows[0].id),
           JSON.stringify({versionId:Number(version.rows[0].id)})]);
        return {row:Object.assign({},documentRow,version.rows[0]),replayed:false,
          autoSubmitAuthorized:Boolean(draft.autoSubmitAuthorized)};
      });
      return {data:{
        id:Number(result.row.document_id||result.row.id),
        documentKey:result.row.document_key,
        originalFileName:result.row.original_file_name||validated.fileName,
        versionNo:1,sha256:hash,mimeType:validated.mimeType,
        sizeBytes:validated.content.byteLength,pageCount:validated.pageCount,
        storageBackend:'database',scanStatus:'unavailable',extractionStatus:null,
        inboxStatus:null,autoSubmitAuthorized:result.autoSubmitAuthorized,
        recordStatus:'draft',recordVersion:1,
        createdAt:result.row.created_at,
      },meta:{actorDerived:true,replayed:result.replayed,scanning:'fail_closed',
        receiptInbox:'confidence_governed'}};
    },
    deleteStoredReceipt:async function(id){
      var documentId=Number(id);
      if(!Number.isSafeInteger(documentId)||documentId<=0) throw new Error('Document id is invalid.');
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.receipts.write');
        if(!canWrite) throw new Error('You cannot delete receipt drafts.');
        await state.runtime.commands.resolveActorEmployeeWithin(orm,SCOPE,myActorUserId());
        var selected=await tx.query(
          `select id,owner_user_id,record_status from managed_document
           where master_fn=$1 and company_fn=$2 and id=$3 and purpose='receipt'
           for update`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        var documentRow=selected.rows[0];
        if(!documentRow||Number(documentRow.owner_user_id)!==myActorUserId()){
          var missing=new Error('Managed document is unavailable.');
          missing.code='document_missing';throw missing;
        }
        if(documentRow.record_status!=='draft'){
          var locked=new Error('Only an unsubmitted draft may be directly deleted.');
          locked.code='document_direct_delete_forbidden';throw locked;
        }
        await tx.query(`select set_config('app.document_governance_delete','on',true)`);
        var versionIds=`select id from document_version
          where master_fn=$1 and company_fn=$2 and document_id=$3`;
        await tx.query(
          `delete from outbox_event where master_fn=$1 and company_fn=$2 and (
             (aggregate_type='document_version' and aggregate_id in
               (select id::text from document_version
                where master_fn=$1 and company_fn=$2 and document_id=$3))
             or (aggregate_type='receipt_inbox_item' and aggregate_id in
               (select i.id::text from receipt_inbox_item i
                join document_version v on v.id=i.version_id
                where v.master_fn=$1 and v.company_fn=$2 and v.document_id=$3)))`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        await tx.query(
          `delete from document_extraction_field where master_fn=$1 and company_fn=$2
           and extraction_id in (select x.id from document_extraction x
             join document_version v on v.id=x.version_id
             where v.master_fn=$1 and v.company_fn=$2 and v.document_id=$3)`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        await tx.query(
          `update receipt_inbox_item set duplicate_of_version_id=null
           where master_fn=$1 and company_fn=$2
             and duplicate_of_version_id in (${versionIds})`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        for(const table of ['receipt_inbox_item','receipt_upload_authorization',
          'document_extraction','document_scan_job']){
          await tx.query(
            `delete from ${table} where master_fn=$1 and company_fn=$2
             and version_id in (${versionIds})`,
            [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        }
        await tx.query(
          `delete from document_correction where master_fn=$1 and company_fn=$2 and document_id=$3`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        await tx.query(
          `delete from document_governance_event where master_fn=$1 and company_fn=$2 and document_id=$3`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        await tx.query(
          `delete from document_blob where master_fn=$1 and company_fn=$2
             and version_id in (${versionIds})`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        await tx.query(
          `delete from document_version where master_fn=$1 and company_fn=$2 and document_id=$3`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        await tx.query(
          `delete from managed_document where master_fn=$1 and company_fn=$2 and id=$3`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        return {id:documentId,deleted:true};
      });
      return {data:data,meta:{}};
    },
    voidStoredReceipt:async function(item,reason){
      item=item||{};
      var documentId=Number(item.id);
      var expectedVersion=Number(item.recordVersion);
      var reasonText=String(reason||'').trim();
      if(!Number.isSafeInteger(documentId)||documentId<=0) throw new Error('Document id is invalid.');
      if(!Number.isSafeInteger(expectedVersion)||expectedVersion<=0){
        var versionError=new Error('Document governance version is required.');
        versionError.code='document_record_version_invalid';throw versionError;
      }
      if(reasonText.length<3||reasonText.length>1000){
        var reasonError=new Error('A Void reason of 3–1000 characters is required.');
        reasonError.code='document_void_reason_invalid';throw reasonError;
      }
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.receipts.write');
        if(!canWrite) throw new Error('You cannot Void receipt records.');
        await state.runtime.commands.resolveActorEmployeeWithin(orm,SCOPE,myActorUserId());
        var selected=await tx.query(
          `select id,owner_user_id,record_status,record_version from managed_document
           where master_fn=$1 and company_fn=$2 and id=$3 and purpose='receipt'
           for update`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId]);
        var documentRow=selected.rows[0];
        if(!documentRow||Number(documentRow.owner_user_id)!==myActorUserId()){
          var missing=new Error('Managed document is unavailable.');
          missing.code='document_missing';throw missing;
        }
        if(Number(documentRow.record_version)!==expectedVersion){
          var conflict=new Error('Document governance state changed before this action.');
          conflict.code='document_record_version_conflict';throw conflict;
        }
        if(!['submitted','approved'].includes(documentRow.record_status)){
          var locked=new Error(documentRow.record_status==='draft'
            ?'An unsubmitted draft must be directly deleted.'
            :'Posted or sealed evidence requires a correction or reversal version.');
          locked.code='document_void_forbidden';throw locked;
        }
        var now=new Date();
        var updated=await tx.query(
          `update managed_document set record_status='voided',record_version=record_version+1,
             void_reason=$4,voided_by_user_id=$5,voided_at=$6,updated_at=$6
           where master_fn=$1 and company_fn=$2 and id=$3 and record_version=$7
           returning *`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId,reasonText,myActorUserId(),now,expectedVersion]);
        if(!updated.rows[0]){
          var raced=new Error('Document governance state changed before this action.');
          raced.code='document_record_version_conflict';throw raced;
        }
        await tx.query(
          `insert into document_governance_event
             (master_fn,company_fn,document_id,event_type,from_status,to_status,reason,
              actor_user_id,record_version)
           values ($1,$2,$3,'voided',$4,'voided',$5,$6,$7)`,
          [SCOPE.masterFn,SCOPE.companyFn,documentId,documentRow.record_status,reasonText,
           myActorUserId(),Number(updated.rows[0].record_version)]);
        return {id:documentId,status:'voided',
          recordVersion:Number(updated.rows[0].record_version),voidReason:reasonText};
      });
      return {data:data,meta:{}};
    },
    hrCalendarHolidays:async function(query){
      query=query||{};
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canReadHr=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.read');
        if(!canReadHr) throw new Error('You cannot read the HR calendar.');
        return state.runtime.commands.listCalendarHolidaysWithin(orm,SCOPE,{
          from:String(query.from||''),to:String(query.to||''),
        });
      });
      return {data:data,meta:{tenantScoped:true,source:'calendar_holiday',limit:366}};
    },
    staffCalendar:async function(query){
      query=query||{};
      var response=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canRead=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.read');
        if(!canRead) throw new Error('You cannot read the Staff Calendar.');
        var employeeIds=await state.runtime.commands.resolveCompanyEmployeeIdsWithin(orm,SCOPE);
        var data=await state.runtime.commands.listStaffCalendarWithin(orm,SCOPE,employeeIds,{
          from:String(query.from||''),to:String(query.to||''),
          employeeId:query.employeeId==null||query.employeeId===''?null:Number(query.employeeId),
          department:query.department||null,status:query.status||'all',
        });
        var canManage=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        return {data:data,canManage:canManage};
      });
      return {data:response.data,meta:{tenantScoped:true,canManage:response.canManage,limit:300}};
    },
    createStaffAppointment:async function(payload){
      payload=payload||{};
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        if(!canWrite) throw new Error('You cannot manage Staff Calendar appointments.');
        var created=await state.runtime.commands.createStaffAppointmentWithin(
          orm,SCOPE,payload,myActorUserId());
        if(created.syncToExternal){
          await state.runtime.commands.enqueueStaffAppointmentCalendarSyncWithin(
            orm,SCOPE,{appointmentId:created.id,eventType:'created'});
        }
        return created;
      });
      await recordDemoAudit('hr/staff-appointments',data.id,'create',null,data);
      return {data:data,meta:{tenantScoped:true}};
    },
    updateStaffAppointment:async function(id,payload){
      payload=payload||{};
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        if(!canWrite) throw new Error('You cannot manage Staff Calendar appointments.');
        var result=await state.runtime.commands.updateStaffAppointmentWithin(
          orm,SCOPE,Number(id),Number(payload.expectedVersion),payload,myActorUserId());
        var syncEvent=result.after.syncToExternal
          ?result.before.syncToExternal?'changed':'created'
          :result.before.syncToExternal?'cancelled':null;
        if(syncEvent){
          await state.runtime.commands.enqueueStaffAppointmentCalendarSyncWithin(
            orm,SCOPE,{appointmentId:Number(id),eventType:syncEvent});
        }
        return result;
      });
      await recordDemoAudit('hr/staff-appointments',Number(id),'update',data.before,data.after);
      return {data:data.after,meta:{tenantScoped:true,concurrency:'integer'}};
    },
    cancelStaffAppointment:async function(id,payload){
      payload=payload||{};
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        if(!canWrite) throw new Error('You cannot manage Staff Calendar appointments.');
        var cancelled=await state.runtime.commands.cancelStaffAppointmentWithin(
          orm,SCOPE,Number(id),Number(payload.expectedVersion),myActorUserId());
        if(cancelled.syncToExternal){
          await state.runtime.commands.enqueueStaffAppointmentCalendarSyncWithin(
            orm,SCOPE,{appointmentId:Number(id),eventType:'cancelled'});
        }
        return cancelled;
      });
      await recordDemoAudit('hr/staff-appointments',Number(id),'cancel',null,data);
      return {data:data,meta:{tenantScoped:true,concurrency:'integer'}};
    },
    createHrCalendarHoliday:async function(payload){
      payload=payload||{};
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        if(!canWrite) throw new Error('You cannot manage the HR calendar.');
        return state.runtime.commands.createCalendarHolidayDraftWithin(
          orm,SCOPE,payload);
      });
      return {data:data,meta:{}};
    },
    updateHrCalendarHoliday:async function(id,payload){
      payload=payload||{};
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        if(!canWrite) throw new Error('You cannot manage the HR calendar.');
        return state.runtime.commands.updateCalendarHolidayDraftWithin(
          orm,SCOPE,Number(id),Number(payload.expectedVersion),payload);
      });
      return {data:data,meta:{}};
    },
    hrCalendarHolidayAction:async function(id,action,payload){
      payload=payload||{};
      var actionName=String(action||'');
      if(['submit','approve','reject'].indexOf(actionName)<0) throw new Error('Unsupported HR calendar action.');
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWrite=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        if(!canWrite) throw new Error('You cannot manage the HR calendar.');
        if(actionName==='submit'){
          return state.runtime.commands.submitCalendarHolidayWithin(
            orm,SCOPE,Number(id),Number(payload.expectedVersion),myActorUserId());
        }
        return state.runtime.commands.decideCalendarHolidayWithin(
          orm,SCOPE,Number(id),Number(payload.expectedVersion),actionName,
          myActorUserId(),String(payload.reason||''));
      });
      return {data:data,meta:{}};
    },
    teamLeaveRequests:async function(){
      var data=await withMyActor(async function(orm,actor){
        var canReadTeam=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.team.read');
        if(!canReadTeam) throw new Error('You cannot read team leave.');
        var ids=await state.runtime.commands.resolveTeamEmployeeIdsWithin(orm,SCOPE,actor.id);
        return state.runtime.commands.listTeamLeaveWithin(orm,SCOPE,ids);
      });
      return {data:data,meta:{
        actorDerived:true,privacy:'reason_and_evidence_redacted',limit:100,
      }};
    },
    teamCalendar:async function(query){
      query=query||{};
      var response=await withMyActor(async function(orm,actor){
        var canReadTeam=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'employee.team.read');
        if(!canReadTeam) throw new Error('You cannot read the team calendar.');
        var directIds=await state.runtime.commands.resolveDirectReportEmployeeIdsWithin(
          orm,SCOPE,actor.id);
        var expandedIds=await state.runtime.commands.resolveTeamEmployeeIdsWithin(
          orm,SCOPE,actor.id);
        var canCompany=Boolean(DB.user&&DB.user.is_company_owner);
        var directSet=new Set(directIds);
        var canExpand=expandedIds.some(function(id){return !directSet.has(id);});
        if(query.scope==='company'&&!canCompany){
          var companyScopeError=new Error('Company-wide calendar scope is reserved for the Company Owner.');
          companyScopeError.code='calendar_scope_not_authorized';
          throw companyScopeError;
        }
        if(query.scope==='expanded'&&!canExpand){
          var scopeError=new Error('No active hierarchy grant authorizes an expanded reporting tree.');
          scopeError.code='calendar_scope_not_authorized';
          throw scopeError;
        }
        var employeeIds=query.scope==='company'
          ?await state.runtime.commands.resolveCompanyEmployeeIdsWithin(orm,SCOPE)
          :query.scope==='expanded'?expandedIds:directIds;
        var data=await state.runtime.commands.listTeamCalendarWithin(
          orm,SCOPE,employeeIds,{
            from:String(query.from||''),to:String(query.to||''),
            department:query.department||null,status:query.status||'all',
          });
        return {data:data,canExpand:canExpand,canCompany:canCompany,directCount:directIds.length};
      });
      return {data:response.data,meta:{
        actorDerived:true,privacy:'reason_and_evidence_redacted',
        scope:query.scope==='company'?'company':query.scope==='expanded'?'expanded':'direct',
        canExpand:response.canExpand,canCompany:response.canCompany,
        directReportCount:response.directCount,limit:300,
      }};
    },
    approvalQueue:async function(){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canReadHr=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.read');
        if(!canReadHr) throw new Error('You cannot read the HR approval queue.');
        return state.runtime.commands.listMyLeaveApprovalsWithin(
          orm,SCOPE,myActorUserId(),new Date());
      });
      return {data:data,meta:{actorDerived:true,actionableOnly:true,
        privacy:'reason_and_evidence_redacted',decisionCommands:true,limit:100}};
    },
    leaveApprovalWorkflows:async function(){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canReadHr=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.read');
        if(!canReadHr) throw new Error('You cannot read leave approval workflows.');
        return state.runtime.commands.listLeaveApprovalWorkflowsWithin(orm,SCOPE);
      });
      return {data:data,meta:{companyScoped:true,domain:'leave',immutableConfirmedVersions:true}};
    },
    createLeaveApprovalWorkflow:async function(payload){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWriteHr=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        if(!canWriteHr) throw new Error('You cannot manage leave approval workflows.');
        return state.runtime.commands.createLeaveApprovalWorkflowDraftWithin(
          orm,SCOPE,payload||{});
      });
      await refresh();
      return {data:data,meta:{companyScoped:true,domain:'leave'}};
    },
    leaveApprovalWorkflowAction:async function(id,name){
      var data=await requireDemoDb().transaction(async function(tx){
        var orm=state.runtime.createOrm(tx);
        var canWriteHr=await state.runtime.commands.hasPermissionWithin(
          orm,SCOPE,myActorUserId(),'hr.write');
        if(!canWriteHr) throw new Error('You cannot manage leave approval workflows.');
        return name==='confirm'
          ?state.runtime.commands.confirmLeaveApprovalWorkflowWithin(orm,SCOPE,Number(id),myActorUserId())
          :name==='retire'
            ?state.runtime.commands.retireLeaveApprovalWorkflowWithin(orm,SCOPE,Number(id))
            :Promise.reject(new Error('Unsupported leave workflow action.'));
      });
      await refresh();
      return {data:data,meta:{companyScoped:true,domain:'leave'}};
    },
    approvals:async function(){
      var data=await withMyActor(function(orm){
        return state.runtime.commands.listMyLeaveApprovalsWithin(
          orm,SCOPE,myActorUserId());
      });
      return {data:data,meta:{
        actorDerived:true,privacy:'reason_and_evidence_redacted',
        decisionCommands:true,limit:100,
      }};
    },
    approval:async function(id){
      var data=await withMyActor(function(orm){
        return state.runtime.commands.readMyLeaveApprovalWithin(
          orm,SCOPE,myActorUserId(),Number(id));
      });
      return {data:data,meta:{
        actorDerived:true,privacy:'reason_and_evidence_redacted',
      }};
    },
    approvalAction:async function(id,name,payload){
      payload=payload||{};
      var data=await withMyActor(function(orm,actor){
        return state.runtime.commands.decideGovernedLeaveWithin(
          orm,SCOPE,{userId:myActorUserId(),employeeId:actor.id},
          Number(id),Number(payload.expectedVersion),
          name==='approve'?'approved':'rejected',String(payload.reason||''));
      });
      return {data:data,meta:{actorDerived:true}};
    },
    approvalDelegations:async function(){
      var data=await withMyActor(function(orm,actor){
        return state.runtime.commands.listApprovalDelegationsWithin(
          orm,SCOPE,actor.id);
      });
      return {data:data,meta:{actorDerived:true,maximumDays:90}};
    },
    approvalDelegationCandidates:async function(){
      var data=await withMyActor(function(orm,actor){
        return state.runtime.commands.listApprovalDelegationCandidatesWithin(
          orm,SCOPE,actor.id);
      });
      return {data:data,meta:{actorDerived:true,fields:'business_identity_only'}};
    },
    createApprovalDelegation:async function(payload){
      payload=payload||{};
      var data=await withMyActor(function(orm,actor){
        return state.runtime.commands.createApprovalDelegationWithin(orm,SCOPE,{
          domain:String(payload.domain||'leave'),
          authorityEmployeeId:actor.id,
          delegateEmployeeId:Number(payload.delegateId),
          validFrom:new Date(String(payload.validFrom||'')),
          validTo:new Date(String(payload.validTo||'')),
          reason:String(payload.reason||''),
          createdByUserId:myActorUserId(),
        });
      });
      return {data:data,meta:{actorDerived:true}};
    },
    revokeApprovalDelegation:async function(id){
      var data=await withMyActor(function(orm,actor){
        return state.runtime.commands.revokeApprovalDelegationWithin(orm,SCOPE,{
          delegationId:Number(id),
          authorityEmployeeId:actor.id,
          actorUserId:myActorUserId(),
        });
      });
      return {data:data,meta:{actorDerived:true}};
    },
  };

  function feedbackSession(){
    requireDemoDb();
    var config=window.PomeloConfig;
    return {
      localUserId:Number(state.activeUserId),issuer:config.ISSUER,token:window.PomeloSession.getToken(),
      template:config.COMPANY_MCP_URL,fixedCompanyId:config.COMPANY_MCP_COMPANY_ID,
    };
  }

  var adapter = {
    feedbackDraftScope:function(){
      return [SCOPE.masterFn,SCOPE.companyFn,state.activeUserId];
    },
    submitFeedback:async function(input,key){
      var session=feedbackSession();
      var db=state.db;
      var result=await state.runtime.feedback.submit(state.orm,{...SCOPE},session,input,key);
      // PGlite transaction commits become durable in IndexedDB after a filesystem sync.
      await db.syncToFs();
      return result;
    },
    listFeedback:function(before){
      var session=feedbackSession();
      return state.runtime.feedback.list(state.orm,{...SCOPE},session,before);
    },
    ready: ready,
    reset: reset,
    refresh: refresh,
    list: list,
    get: get,
    getSalesEnquiryAggregate: getSalesEnquiryAggregate,
    async getPurchaseOrderTax(orderDate){
      requireEffectiveModuleForResource('purchasing/purchase-orders');
      var scope={...SCOPE};
      var data=await requireDemoDb().transaction(function(tx){
        return state.runtime.commands.getPurchaseOrderTax(state.runtime.createOrm(tx),scope,orderDate);
      });
      return {data:data,meta:{}};
    },
    create: create,
    update: update,
    action: action,
    session: session,
    financeReports:financeReports,
    dashboardWidget:function(widget,period){
      requireDemoDb();
      return state.runtime.commands.readHomeWidget(state.orm,{...SCOPE},Number(state.activeUserId),widget,period.month,period.months);
    },
    companyReceipts:companyReceipts,
    documentContent:documentContent,
    companyReceipt:companyReceipt,
    companyReceiptEvidence:companyReceiptEvidence,
    companyReceiptConfirmation:companyReceiptConfirmation,
    createCompanyReceipt:createCompanyReceipt,
    updateCompanyReceipt:updateCompanyReceipt,
    voidCompanyReceipt:voidCompanyReceipt,
    companyReceiptPack:companyReceiptPack,
    companyReceiptPackPrepare:companyReceiptPackPrepare,
    receiptAssistant:receiptAssistant,
    receiptAssistantDecision:receiptAssistantDecision,
    receiptAssistantExecute:receiptAssistantExecute,
    companyReceiptPacks:companyReceiptPacks,
    companyReceiptPackGet:companyReceiptPackGet,
    companyReceiptPackLegalHold:companyReceiptPackLegalHold,
    companyReceiptPackInitiatePurge:companyReceiptPackInitiatePurge,
    companyReceiptPackReviewPurge:companyReceiptPackReviewPurge,
    companyReceiptPackExecutePurge:companyReceiptPackExecutePurge,
    companyReceiptPackPdf:companyReceiptPackPdf,
    my:my,
    confirmOrder: confirmOrder,
    createPurchaseOrder: createPurchaseOrder,
    receiveGoods: receiveGoods,
    postSupplierInvoice: postSupplierInvoice,
    createOpportunity: createOpportunity,
    convertOpportunityToSalesOrder: convertOpportunityToSalesOrder,
    setupModuleCatalog: setupModuleCatalog,
    completeSetup: completeSetup,
    createStaffAccount:createStaffAccount,
    cloneRoleTemplate:cloneRoleTemplate,
    onboardingStatus:onboardingStatus,
    switchCompany: switchCompany,
    impersonateUser: impersonateUser,
    employeeWorkspaceTargets: employeeWorkspaceTargets,
    employeeHistory: employeeHistory,
    returnToAdmin: returnToAdmin,
    needsSetup: needsSetup,
    isSignedIn: isSignedIn,
    login: login,
    logout: logout,
    openShowcase: openShowcase,
    getPomeloSetupBlock: getPomeloSetupBlock,
    canUseDemoWorkspace: canUseDemoWorkspace,
    switchUser: switchUser,
    auth: {
      needsSetup:needsSetup,
      isSignedIn:isSignedIn,
      login:login,
      logout:logout,
    },
    get demoOneClickAvailable(){ return DEMO_ONE_CLICK_EMAILS.has(String(DB.user&&DB.user.email||'').toLowerCase()); },
    get databaseReady(){ return state.initialized&&state.mode==='pglite'&&!!state.db; },
    get mode(){ return state.mode; },
    get db(){ return state.db; },
  };
  adapter.organizationList=async function(kind){return {data:await requireDemoDb().transaction(function(tx){return state.runtime.commands.organizationList(state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),kind);}),meta:{}};};
  adapter.organizationSave=async function(kind,input){var result=await requireDemoDb().transaction(function(tx){return state.runtime.commands.organizationSave(state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),kind,input);});await refresh();return {data:result,meta:{}};};
  adapter.organizationAssign=async function(employeeId,input){var result=await requireDemoDb().transaction(function(tx){return state.runtime.commands.organizationAssign(state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),Object.assign({},input,{employeeId:Number(employeeId)}));});await refresh();return {data:result,meta:{}};};
  async function scopedDemoHr(resource,permission,record){
    if(resource!=='hr/employees'&&resource!=='hr/leave-requests')return null;
    var ids=await requireDemoDb().transaction(function(tx){return state.runtime.commands.hrEmployeeAccessWithin(state.runtime.createOrm(tx),SCOPE,Number(state.activeUserId),resource,permission);});
    if(record!=null&&ids!==null){
      var employeeId=resource==='hr/employees'?Number(record):Number((await requireDemoDb().query('select employee_id from leave_request where master_fn=$1 and company_fn=$2 and id=$3',[SCOPE.masterFn,SCOPE.companyFn,Number(record)])).rows[0]?.employee_id);
      if(!ids.includes(employeeId)){var error=new Error('Current staff scope does not include this record.');error.code='data_scope_denied';throw error;}
    }
    return ids;
  }
  var originalHrList=adapter.list,originalHrGet=adapter.get,originalHrUpdate=adapter.update,originalHrAction=adapter.action,originalHrCreate=adapter.create;
  adapter.list=async function(resource,query){var key=normalizeResource(resource);var ids=await scopedDemoHr(key,'hr.read');var result=await originalHrList(resource,query);if(ids!==null)result.data=result.data.filter(function(row){return ids.includes(Number(key==='hr/employees'?row.id:row.employeeId));});return result;};
  adapter.get=async function(resource,id){await scopedDemoHr(normalizeResource(resource),'hr.read',id);return originalHrGet(resource,id);};
  adapter.update=async function(resource,id,payload,version){await scopedDemoHr(normalizeResource(resource),'hr.write',id);return originalHrUpdate(resource,id,payload,version);};
  adapter.action=async function(resource,id,name,payload,idempotencyKey){await scopedDemoHr(normalizeResource(resource),'hr.write',id);return originalHrAction(resource,id,name,payload,idempotencyKey);};
  adapter.create=async function(resource,payload,idempotencyKey){var ids=await scopedDemoHr(normalizeResource(resource),'hr.write');if(ids!==null)throw new Error('Company staff scope is required to create staff or company Leave.');return originalHrCreate(resource,payload,idempotencyKey);};
  window.ErpSystemData = adapter;
  window.ErpSystemDemo = adapter;
  window.ErpSystemDataReady = ready;
  window.ErpSystemDemoReady = ready;
})();
