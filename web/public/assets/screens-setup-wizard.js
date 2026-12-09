/* ============================================================
   ARIA ERP — First-run Setup Wizard (TASK-009, TASK-010, EPIC-004)

   Collects language / organization / company / admin user / initial module
   activation / AI-provider (BYOK, optional — never persisted) choices, shows a
   summary, then on Finish calls the active ErpSystemData-compatible
   adapter to write the organization, company, starter chart of
   accounts, tax rule, admin app_user and user<->company link in one
   PGlite or PostgreSQL transaction. Production setup is allowed only
   against an empty database and needs no deployment token. Only then does it
   mark setup complete in localStorage and move into the normal
   login/dashboard flow — a failed write leaves the wizard open so
   the user can retry.

   Gated in app.js's boot(): needsSetupWizard() runs BEFORE the
   sign-in check, mirroring docs/SETUP_WIZARD.md's "no master ->
   wizard; master exists -> normal login" rule. Rendered outside
   the normal #app shell, the same way renderLogin() works, so it
   is not part of the SCREENS router registry.
   ============================================================ */

var SETUP_WIZARD_KEY = 'aria-setup-wizard-complete';
var SETUP_ORGANIZATION_CODE_MAX_LENGTH = 32;

function derivePomeloOrganizationCode(companyName, companyId, companySlug){
  function asciiCode(value){
    return String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
  }
  var code=asciiCode(companySlug)||asciiCode(companyName);
  if(!code) code='CO'+(asciiCode(String(companyId||'').slice(0,6))||'0');
  if(code.length<3) code='CO'+code;
  return code.slice(0,SETUP_ORGANIZATION_CODE_MAX_LENGTH);
}

function pomeloSetupPrefill(account){
  function text(value){ return typeof value==='string'?value.trim():''; }
  var pomeloCompanyId=text(account?.company_id);
  var companyName=text(account?.company_name);
  if(!pomeloCompanyId||!companyName) return null;

  var organizationCode=derivePomeloOrganizationCode(companyName,pomeloCompanyId,account.company_slug);
  var country=text(account.company_country).toUpperCase();
  if(country!=='MY'&&country!=='SG'){
    country=text(account.company_currency).toUpperCase()==='SGD'?'SG':'MY';
  }
  var username=text(account.username).toLowerCase();
  return {
    pomeloCompanyId:pomeloCompanyId,
    masterName:companyName,
    companyName:companyName,
    organizationCode:organizationCode,
    country:country,
    adminName:text(account.name),
    adminUsername:/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username)?username:'admin.'+organizationCode.toLowerCase(),
    adminEmail:'',
    adminPassword:'',
    adminPasswordConfirm:'',
  };
}

function needsSetupWizard(){
  try{ return localStorage.getItem(SETUP_WIZARD_KEY) !== '1'; }catch{ return false; }
}
function markSetupWizardComplete(){
  try{ localStorage.setItem(SETUP_WIZARD_KEY,'1'); }catch{}
}
function clearSetupWizardFlag(){
  try{ localStorage.removeItem(SETUP_WIZARD_KEY); }catch{}
}

function demoStartupCopy(languageOverride){
  var messages={
    en:{opening:'Opening the sample workspace…',saving:'Saving your workspace…',entry:'Open the complete sample demo',denied:'The sample account no longer has access to the sample Company.',waiting:'Preparing the local demo database. Setup will become available when it is ready.',failed:'The local demo could not finish starting. Your existing data has not been reset. Reload to retry.',ready:'The sample demo uses fictional data stored only in this browser.'},
    zh:{opening:'正在打开示例工作区…',saving:'正在保存工作区…',entry:'打开完整示例演示',denied:'示例账户已无权访问示例公司。',waiting:'正在准备本地演示数据库。准备完成后才能保存设置。',failed:'本地演示未能完成启动。现有数据未被重置，请重新加载以重试。',ready:'示例演示使用虚构数据，仅存储于此浏览器。'},
    ms:{opening:'Membuka ruang kerja contoh…',saving:'Menyimpan ruang kerja anda…',entry:'Buka demo contoh lengkap',denied:'Akaun contoh tidak lagi mempunyai akses kepada syarikat contoh.',waiting:'Menyediakan pangkalan data demo setempat. Persediaan tersedia apabila ia sedia.',failed:'Demo setempat tidak dapat selesai dimulakan. Data sedia ada tidak ditetapkan semula. Muat semula untuk mencuba lagi.',ready:'Demo contoh menggunakan data rekaan yang disimpan dalam pelayar ini sahaja.'},
    ja:{opening:'サンプルワークスペースを開いています…',saving:'ワークスペースを保存しています…',entry:'完全なサンプルデモを開く',denied:'サンプルアカウントはサンプル会社にアクセスできません。',waiting:'ローカルのデモデータベースを準備中です。準備完了後に設定を保存できます。',failed:'ローカルデモの起動を完了できませんでした。既存のデータはリセットされていません。再読み込みして再試行してください。',ready:'サンプルデモの架空データは、このブラウザーにのみ保存されます。'},
    vi:{opening:'Đang mở không gian làm việc mẫu…',saving:'Đang lưu không gian làm việc của bạn…',entry:'Mở bản demo mẫu đầy đủ',denied:'Tài khoản mẫu không còn quyền truy cập công ty mẫu.',waiting:'Đang chuẩn bị cơ sở dữ liệu demo cục bộ. Có thể lưu thiết lập khi đã sẵn sàng.',failed:'Không thể hoàn tất khởi động demo cục bộ. Dữ liệu hiện có chưa bị đặt lại. Hãy tải lại để thử lại.',ready:'Demo mẫu dùng dữ liệu giả định chỉ lưu trong trình duyệt này.'},
  };
  i18nLegacy(messages);
  var language=languageOverride||(typeof getLang==='function'?getLang():'en');
  return messages[language]||messages.en;
}

function updateDemoStartupControls(){
  if(window.ErpDemoDiagnostics)window.ErpDemoDiagnostics.render();
  var ready=window.ErpSystemData&&window.ErpSystemData.databaseReady===true;
  var wizard=document.getElementById('setupWizardView');
  var language=wizard&&wizard.getAttribute('lang');
  var copy=demoStartupCopy(language==='zh-Hans'?'zh':language);
  var status=document.getElementById('demoStartupStatus');
  if(status)status.textContent=ready?copy.ready:window.__ERP_DEMO_PROGRESS__&&window.__ERP_DEMO_PROGRESS__.phase==='failed'?copy.failed:copy.waiting;
  ['wizardShowcase','loginShowcase','wizFinish'].forEach(function(id){
    var button=document.getElementById(id);
    if(button&&typeof window.erpDataMode==='function'&&window.erpDataMode()==='demo')button.disabled=!ready;
  });
}
window.addEventListener('erp:demo-progress',updateDemoStartupControls);

function renderSetupWizard(options={}){
  setAuthShell(true);
  if(typeof closeAllPops==='function') closeAllPops();
  if(typeof closePalette==='function') closePalette();
  if(typeof closeModal==='function') closeModal();
  document.getElementById('authView')?.remove();

  var host=document.getElementById('setupWizardView');
  if(!host){
    host=document.createElement('main');
    host.id='setupWizardView';
    host.className='auth-view';
    host.setAttribute('aria-label','First-run setup');
    document.body.insertBefore(host, document.getElementById('app'));
  }

  var COUNTRY_META = {
    SG:{ currency:'SGD', symbol:'S$', taxRegime:'GST', taxLabel:'GST 9%' },
    MY:{ currency:'MYR', symbol:'RM', taxRegime:'SST', taxLabel:'SST 8%' },
  };
  var IS_API = typeof window.erpDataMode === 'function' && window.erpDataMode() === 'api';
  var pomeloSession=window.PomeloSession;
  var pomeloSupported=!IS_API&&document.querySelector('meta[name="erp-host"]')?.content!=='github-pages';
  // This public Browser Demo is deliberately separate from governed server
  // providers. It can only run on the registered ERP Demo origin and keeps its
  // short-lived session capability in this page's memory.
  var DEMO_GATEWAY_ORIGIN = 'https://gmb01.xyz';
  var DEMO_GATEWAY_BASE_URL = 'https://gpt.yapweijun1996.com';
  var DEMO_GATEWAY_PROJECT_ID = 'erp-demo';

  function browserDemoGatewayAvailable(){
    return !IS_API && window.location.origin === DEMO_GATEWAY_ORIGIN && typeof window.fetch === 'function';
  }

  var PROVIDERS = [
    ...(browserDemoGatewayAvailable() ? [['demo_gateway', 'Demo Gateway (recommended)']] : []),
    ['', 'None — skip for now'],
    ['openai', 'OpenAI'],
    ['gemini', 'Google Gemini'],
    ['deepseek', 'DeepSeek'],
    ['lmstudio', 'LM Studio (local)'],
  ];
  // The static Demo build is a click-through showcase. These are non-secret
  // values only; API mode stays blank so production setup still requires input.
  var DEMO_DEFAULTS = {
    masterName:'Acme Group',
    organizationCode:'ACME',
    companyName:'Acme Singapore',
    country:'SG',
    adminName:'Demo Administrator',
    adminUsername:'admin.acme',
    adminEmail:'admin.acme@acme.co',
    adminPassword:'demo1234',
    adminPasswordConfirm:'demo1234',
    aiProvider:browserDemoGatewayAvailable() ? 'demo_gateway' : '',
    aiKey:'',
  };

  var COPY = {
    en:{
      brand:'First-run setup', back:'Back', cont:'Continue', finish:'Finish setup',
      s0:'Language', s1:'Organization', s2:'Company', s3:'Admin user', s4:'AI (optional)', s5:'Finish',
      s0h:'Choose your language', s0p:'You can change this later from the top bar.',
      s0note:'You can change your language anytime in System Settings after setup.',
      s1h:'Name your organization', s1p:'The top-level group or holding entity. Every company you add belongs to it.',
      s1lbl:'Organization name', s1ph:'e.g. Acme Group', s1code:'Organization login code', s1codeph:'e.g. ACME',
      s2h:'Add your first company', s2p:'One legal entity per country. Country sets currency and tax regime automatically.',
      s2lbl:'Company name', s2ph:'e.g. Acme Singapore', s2country:'Country',
      s3h:'Create the first admin user', s3p:'This account will have full access once setup is applied.',
      s3name:'Full name', s3nameph:'e.g. Alex Tan', s3username:'Username', s3email:'Work email', s3emailph:'e.g. admin@acme.co',
      s3password:'Password', s3passwordph:'At least 8 characters', s3passwordConfirm:'Confirm password',
      s3generatePassword:'Generate secure password', s3copyCredentials:'Copy credentials', s3downloadCredentials:'Download credentials',
      s3credentialNotice:'The download contains a plaintext password. Keep it safe and delete it after first sign-in.',
      s3passwordGenerated:'A secure password was generated.', s3credentialsCopied:'Credentials copied to this device.', s3credentialsCopyFailed:'Could not copy credentials. Use Download credentials instead.', s3credentialsMissing:'Enter a password before copying or downloading credentials.',
      s4h:'Connect an AI provider (optional)', s4p:'Bring Your Own Key — your key is never stored or sent to us; this preview does not persist it.',
      s4provider:'Provider', s4key:'API key', s4keyph:'Not required for this preview',
      s4note:'This key is kept only in this step’s memory and is discarded on Finish/Back — nothing is saved.',
      demoGatewayIntro:'Use the browser Demo Gateway. No API key is required; it does not configure server AI.',
      demoGatewayConnecting:'Connecting to the Demo Gateway…', demoGatewayReady:'Demo session ready for this page. It is not saved and expires automatically.',
      demoGatewayUnavailable:'The Demo Gateway is unavailable. You can skip it and continue; server AI settings are unchanged.',
      demoGatewayNote:'This is a public browser demo only. It never enables a production provider or stores a credential.',
      providerTest:'Test connection', providerTesting:'Testing provider connection…', providerTestReady:'Connection successful.', providerTestFailed:'Connection failed. Check the provider and credential.', providerTestSelectProvider:'Select a provider before testing.', providerTestCredentialRequired:'Enter an API key before testing this provider.', providerTestLocal:'For LM Studio, start the local server before testing.',
      s5h:'Review and finish', s5p:'Finishing writes the company, tax rule, chart of accounts and admin user to this browser’s demo database (PGlite/IndexedDB).',
      s5pProd:'Finishing securely creates the organization, company, tax rule, chart of accounts and first administrator in PostgreSQL.',
      sumLang:'Language', sumOrg:'Organization', sumOrgCode:'Login code', sumCompany:'Company', sumCountry:'Country', sumCurrency:'Currency', sumTax:'Tax regime',
      sumAdmin:'Admin user', sumAi:'AI provider', none:'None selected',
      errMaster:'Enter an organization name to continue.',
      errOrgCode:'Use 3–32 letters, numbers or hyphens for the organization code.',
      errCompany:'Enter a company name to continue.',
      errAdminName:'Enter the admin user’s full name to continue.',
      errAdminUsername:'Use 3–64 lowercase letters, numbers, dots, underscores or hyphens for the username.',
      errAdminEmail:'Enter a valid email address to continue.',
      errAdminPassword:'Password must be at least 8 characters.',
      errAdminPasswordMismatch:'Passwords do not match.',
      errAdminUsernameTaken:'This username is already assigned to a different email address.',
      errAdminEmailTaken:'This email address is already assigned to a different username.',
      finished:'Setup complete.',
    },
    ms:{
      brand:'Persediaan pertama', back:'Kembali', cont:'Teruskan', finish:'Selesai persediaan',
      s0:'Bahasa', s1:'Organisasi', s2:'Syarikat', s3:'Pengguna admin', s4:'AI (pilihan)', s5:'Selesai',
      s0h:'Pilih bahasa anda', s0p:'Anda boleh menukarnya kemudian dari bar atas.',
      s0note:'Anda boleh menukar bahasa pada bila-bila masa dalam Tetapan Sistem selepas persediaan.',
      s1h:'Namakan organisasi anda', s1p:'Kumpulan induk peringkat atas. Setiap syarikat yang anda tambah tergolong dalamnya.',
      s1lbl:'Nama organisasi', s1ph:'cth. Acme Group', s1code:'Kod log masuk organisasi', s1codeph:'cth. ACME',
      s2h:'Tambah syarikat pertama anda', s2p:'Satu entiti sah bagi setiap negara. Negara menetapkan mata wang dan rejim cukai secara automatik.',
      s2lbl:'Nama syarikat', s2ph:'cth. Acme Malaysia', s2country:'Negara',
      s3h:'Cipta pengguna admin pertama', s3p:'Akaun ini akan mempunyai akses penuh selepas persediaan digunakan.',
      s3name:'Nama penuh', s3nameph:'cth. Aina Rahman', s3username:'Nama pengguna', s3email:'E-mel kerja', s3emailph:'cth. admin@acme.co',
      s3password:'Kata laluan', s3passwordph:'Sekurang-kurangnya 8 aksara', s3passwordConfirm:'Sahkan kata laluan',
      s3generatePassword:'Jana kata laluan selamat', s3copyCredentials:'Salin kelayakan', s3downloadCredentials:'Muat turun kelayakan',
      s3credentialNotice:'Muat turun mengandungi kata laluan teks biasa. Simpan dengan selamat dan padam selepas log masuk pertama.',
      s3passwordGenerated:'Kata laluan selamat telah dijana.', s3credentialsCopied:'Kelayakan disalin ke peranti ini.', s3credentialsCopyFailed:'Tidak dapat menyalin kelayakan. Gunakan Muat turun kelayakan.', s3credentialsMissing:'Masukkan kata laluan sebelum menyalin atau memuat turun kelayakan.',
      s4h:'Sambungkan pembekal AI (pilihan)', s4p:'Bawa Kunci Anda Sendiri — kunci anda tidak disimpan atau dihantar kepada kami; pratonton ini tidak menyimpannya.',
      s4provider:'Pembekal', s4key:'Kunci API', s4keyph:'Tidak diperlukan untuk pratonton ini',
      s4note:'Kunci ini hanya disimpan dalam memori langkah ini dan dibuang apabila Selesai/Kembali — tiada apa yang disimpan.',
      demoGatewayIntro:'Gunakan Demo Gateway dalam pelayar. Kunci API tidak diperlukan; ia tidak mengkonfigurasi AI pelayan.', demoGatewayConnecting:'Menyambung ke Demo Gateway…', demoGatewayReady:'Sesi demo sedia untuk halaman ini. Ia tidak disimpan dan tamat secara automatik.', demoGatewayUnavailable:'Demo Gateway tidak tersedia. Anda boleh melangkaunya dan meneruskan; tetapan AI pelayan tidak berubah.', demoGatewayNote:'Ini hanyalah demo pelayar awam. Ia tidak pernah mengaktifkan pembekal produksi atau menyimpan kelayakan.',
      providerTest:'Uji sambungan', providerTesting:'Menguji sambungan pembekal…', providerTestReady:'Sambungan berjaya.', providerTestFailed:'Sambungan gagal. Semak pembekal dan kelayakan.', providerTestSelectProvider:'Pilih pembekal sebelum menguji.', providerTestCredentialRequired:'Masukkan kunci API sebelum menguji pembekal ini.', providerTestLocal:'Untuk LM Studio, mulakan pelayan tempatan sebelum menguji.',
      s5h:'Semak dan selesai', s5p:'Selesai akan menulis syarikat, peraturan cukai, carta akaun dan pengguna admin ke pangkalan data demo pelayar ini (PGlite/IndexedDB).',
      s5pProd:'Selesai akan mencipta organisasi, syarikat, peraturan cukai, carta akaun dan pentadbir pertama dengan selamat dalam PostgreSQL.',
      sumLang:'Bahasa', sumOrg:'Organisasi', sumOrgCode:'Kod log masuk', sumCompany:'Syarikat', sumCountry:'Negara', sumCurrency:'Mata wang', sumTax:'Rejim cukai',
      sumAdmin:'Pengguna admin', sumAi:'Pembekal AI', none:'Tiada dipilih',
      errMaster:'Masukkan nama organisasi untuk teruskan.',
      errOrgCode:'Gunakan 3–32 huruf, nombor atau tanda sempang untuk kod organisasi.',
      errCompany:'Masukkan nama syarikat untuk teruskan.',
      errAdminName:'Masukkan nama penuh pengguna admin untuk teruskan.',
      errAdminUsername:'Gunakan 3–64 huruf kecil, nombor, titik, garis bawah atau tanda sempang untuk nama pengguna.',
      errAdminEmail:'Masukkan alamat e-mel yang sah untuk teruskan.',
      errAdminPassword:'Kata laluan mestilah sekurang-kurangnya 8 aksara.',
      errAdminPasswordMismatch:'Kata laluan tidak sepadan.',
      errAdminUsernameTaken:'Nama pengguna ini telah dipadankan dengan alamat e-mel lain.',
      errAdminEmailTaken:'Alamat e-mel ini telah dipadankan dengan nama pengguna lain.',
      finished:'Persediaan selesai.',
    },
    zh:{
      brand:'首次设置', back:'上一步', cont:'继续', finish:'完成设置',
      s0:'语言', s1:'组织', s2:'公司', s3:'管理员账户', s4:'AI(可选)', s5:'完成',
      s0h:'选择您的语言', s0p:'您稍后可以从顶部栏更改。',
      s0note:'完成设置后，您可以随时在系统设置中更改语言。',
      s1h:'为您的组织命名', s1p:'顶层集团/控股实体。您添加的每家公司都属于它。',
      s1lbl:'组织名称', s1ph:'例如 Acme Group', s1code:'组织登录代码', s1codeph:'例如 ACME',
      s2h:'添加您的第一家公司', s2p:'每个国家一个法人实体。国家会自动设置货币和税制。',
      s2lbl:'公司名称', s2ph:'例如 Acme Singapore', s2country:'国家',
      s3h:'创建第一个管理员账户', s3p:'设置生效后,此账户将拥有完整权限。',
      s3name:'姓名', s3nameph:'例如 陈晓明', s3username:'用户名', s3email:'工作邮箱', s3emailph:'例如 admin@acme.co',
      s3password:'密码', s3passwordph:'至少 8 个字符', s3passwordConfirm:'确认密码',
      s3generatePassword:'生成安全密码', s3copyCredentials:'复制凭据', s3downloadCredentials:'下载凭据',
      s3credentialNotice:'下载内容包含明文密码。请妥善保管，并在首次登录后删除。',
      s3passwordGenerated:'已生成安全密码。', s3credentialsCopied:'凭据已复制到此设备。', s3credentialsCopyFailed:'无法复制凭据。请改用下载凭据。', s3credentialsMissing:'复制或下载凭据前请输入密码。',
      s4h:'连接 AI 提供商(可选)', s4p:'自带密钥 — 您的密钥不会被存储或发送给我们;此预览不会保存它。',
      s4provider:'提供商', s4key:'API 密钥', s4keyph:'此预览不需要',
      s4note:'此密钥仅保留在本步骤的内存中,点击完成/上一步后即被丢弃 — 不会被保存。',
      demoGatewayIntro:'使用浏览器 Demo Gateway。无需 API 密钥；它不会配置服务器 AI。', demoGatewayConnecting:'正在连接 Demo Gateway…', demoGatewayReady:'此页面的演示会话已准备就绪。不会保存，并会自动过期。', demoGatewayUnavailable:'Demo Gateway 不可用。您可以跳过并继续；服务器 AI 设置不会改变。', demoGatewayNote:'这只是公开的浏览器演示。它不会启用生产提供商或存储凭据。',
      providerTest:'测试连接', providerTesting:'正在测试提供商连接…', providerTestReady:'连接成功。', providerTestFailed:'连接失败。请检查提供商和凭据。', providerTestSelectProvider:'请先选择提供商再测试。', providerTestCredentialRequired:'测试此提供商前请输入 API 密钥。', providerTestLocal:'对于 LM Studio，请先启动本地服务器再测试。',
      s5h:'检查并完成', s5p:'点击完成后,公司、税务规则、会计科目表和管理员账户将写入此浏览器的演示数据库(PGlite/IndexedDB)。',
      s5pProd:'点击完成后,组织、公司、税务规则、会计科目表和首位管理员将安全地创建到 PostgreSQL。',
      sumLang:'语言', sumOrg:'组织', sumOrgCode:'登录代码', sumCompany:'公司', sumCountry:'国家', sumCurrency:'货币', sumTax:'税制',
      sumAdmin:'管理员账户', sumAi:'AI 提供商', none:'未选择',
      errMaster:'请输入组织名称以继续。',
      errOrgCode:'组织代码须为 3–32 个字母、数字或连字符。',
      errCompany:'请输入公司名称以继续。',
      errAdminName:'请输入管理员姓名以继续。',
      errAdminUsername:'用户名须为 3–64 个小写字母、数字、句点、下划线或连字符。',
      errAdminEmail:'请输入有效的电子邮箱地址以继续。',
      errAdminPassword:'密码至少需要 8 个字符。',
      errAdminPasswordMismatch:'两次输入的密码不一致。',
      errAdminUsernameTaken:'此用户名已关联其他电子邮箱。',
      errAdminEmailTaken:'此电子邮箱已关联其他用户名。',
      finished:'设置完成。',
    },

    "ja":{
      "brand": "初回実行時のセットアップ",
      "back": "戻る",
      "cont": "続く",
      "finish": "セットアップを完了する",
      "s0": "言語",
      "s1": "組織",
      "s2": "会社",
      "s3": "管理者ユーザー",
      "s4": "AI（オプション）",
      "s5": "仕上げる",
      "s0h": "言語を選択してください",
      "s0p": "これは後で上部のバーから変更できます。",
      "s0note": "セットアップ後は、システム設定からいつでも言語を変更できます。",
      "s1h": "組織に名前を付けます",
      "s1p": "最上位のグループまたは保持エンティティ。追加したすべての会社はそれに属します。",
      "s1lbl": "組織名",
      "s1ph": "例えばアクメグループ",
      "s1code": "組織のログインコード",
      "s1codeph": "例えばアクメ",
      "s2h": "最初の会社を追加する",
      "s2p": "国ごとに 1 つの法人。通貨と税制は国が自動的に設定します。",
      "s2lbl": "会社名",
      "s2ph": "例えばアクメ シンガポール",
      "s2country": "国",
      "s3h": "最初の管理者ユーザーを作成する",
      "s3p": "セットアップが適用されると、このアカウントには完全なアクセス権が付与されます。",
      "s3name": "フルネーム",
      "s3nameph": "例えばアレックス・タン",
      "s3username": "ユーザー名",
      "s3email": "仕事用メール",
      "s3emailph": "例えばadmin@acme.co",
      "s3password": "パスワード",
      "s3passwordph": "少なくとも 8 文字",
      "s3passwordConfirm": "パスワードを認証する",
      "s3generatePassword": "安全なパスワードを生成",
      "s3copyCredentials": "認証情報をコピー",
      "s3downloadCredentials": "認証情報をダウンロード",
      "s3credentialNotice": "ダウンロードには平文のパスワードが含まれます。安全に保管し、初回サインイン後に削除してください。",
      "s3passwordGenerated": "安全なパスワードを生成しました。",
      "s3credentialsCopied": "認証情報をこのデバイスにコピーしました。",
      "s3credentialsCopyFailed": "認証情報をコピーできませんでした。代わりに認証情報をダウンロードしてください。",
      "s3credentialsMissing": "コピーまたはダウンロードする前にパスワードを入力してください。",
      "s4h": "AI プロバイダーに接続する (オプション)",
      "s4p": "自分のキーを持参する — あなたのキーが保管されたり、当社に送信されたりすることはありません。このプレビューはそれを保持しません。",
      "s4provider": "プロバイダー",
      "s4key": "APIキー",
      "s4keyph": "このプレビューには必要ありません",
      "s4note": "このキーはこのステップのメモリ内にのみ保持され、「終了」/「戻る」時に破棄され、何も保存されません。",
      "demoGatewayIntro": "ブラウザの Demo Gateway を使用します。API キーは不要で、サーバー AI は設定しません。",
      "demoGatewayConnecting": "Demo Gateway に接続しています…",
      "demoGatewayReady": "このページのデモセッションの準備ができました。保存されず、自動的に期限切れになります。",
      "demoGatewayUnavailable": "Demo Gateway を利用できません。スキップして続行できます。サーバー AI 設定は変更されません。",
      "demoGatewayNote": "これは公開ブラウザデモのみです。本番プロバイダーを有効にしたり、認証情報を保存したりすることはありません。",
      "providerTest": "接続をテスト",
      "providerTesting": "プロバイダー接続をテストしています…",
      "providerTestReady": "接続に成功しました。",
      "providerTestFailed": "接続に失敗しました。プロバイダーと認証情報を確認してください。",
      "providerTestSelectProvider": "テストする前にプロバイダーを選択してください。",
      "providerTestCredentialRequired": "このプロバイダーをテストする前に API キーを入力してください。",
      "providerTestLocal": "LM Studio の場合は、テストする前にローカルサーバーを起動してください。",
      "s5h": "確認して終了",
      "s5p": "完了すると、会社、税規則、勘定科目表、および管理者ユーザーがこのブラウザのデモ データベース (PGlite/IndexedDB) に書き込まれます。",
      "s5pProd": "安全に完了すると、PostgreSQL に組織、会社、税法、勘定科目表、および最初の管理者が作成されます。",
      "sumLang": "言語",
      "sumOrg": "組織",
      "sumOrgCode": "ログインコード",
      "sumCompany": "会社",
      "sumCountry": "国",
      "sumCurrency": "通貨",
      "sumTax": "税制",
      "sumAdmin": "管理者ユーザー",
      "sumAi": "AIプロバイダー",
      "none": "何も選択されていません",
      "errMaster": "続行するには組織名を入力してください。",
      "errOrgCode": "組織コードには 3 ～ 32 文字の文字、数字、またはハイフンを使用します。",
      "errCompany": "続行するには会社名を入力してください。",
      "errAdminName": "続行するには、管理者ユーザーのフルネームを入力します。",
      "errAdminUsername": "ユーザー名には 3 ～ 64 文字の小文字、数字、ドット、アンダースコア、またはハイフンを使用します。",
      "errAdminEmail": "続行するには、有効な電子メール アドレスを入力してください。",
      "errAdminPassword": "パスワードは 8 文字以上である必要があります。",
      "errAdminPasswordMismatch": "パスワードが一致しません。",
      "errAdminUsernameTaken": "このユーザー名は別のメールアドレスに割り当てられています。",
      "errAdminEmailTaken": "このメールアドレスは別のユーザー名に割り当てられています。",
      "finished": "セットアップが完了しました。"
    },
    "vi":{
      "brand": "Thiết lập lần chạy đầu tiên",
      "back": "Mặt sau",
      "cont": "Tiếp tục",
      "finish": "Hoàn tất thiết lập",
      "s0": "Ngôn ngữ",
      "s1": "Tổ chức",
      "s2": "Công ty",
      "s3": "Người dùng quản trị",
      "s4": "AI (tùy chọn)",
      "s5": "Hoàn thành",
      "s0h": "Chọn ngôn ngữ của bạn",
      "s0p": "Bạn có thể thay đổi điều này sau từ thanh trên cùng.",
      "s0note": "Sau khi thiết lập, bạn có thể thay đổi ngôn ngữ bất cứ lúc nào trong Cài đặt hệ thống.",
      "s1h": "Đặt tên cho tổ chức của bạn",
      "s1p": "Nhóm cấp cao nhất hoặc tổ chức nắm giữ. Mọi công ty bạn thêm đều thuộc về nó.",
      "s1lbl": "Tên tổ chức",
      "s1ph": "ví dụ. Tập đoàn Acme",
      "s1code": "Mã đăng nhập tổ chức",
      "s1codeph": "ví dụ. ACME",
      "s2h": "Thêm công ty đầu tiên của bạn",
      "s2p": "Một pháp nhân cho mỗi quốc gia. Quốc gia tự động thiết lập chế độ tiền tệ và thuế.",
      "s2lbl": "Tên công ty",
      "s2ph": "ví dụ. Acme Singapore",
      "s2country": "Quốc gia",
      "s3h": "Tạo người dùng quản trị đầu tiên",
      "s3p": "Tài khoản này sẽ có toàn quyền truy cập sau khi áp dụng thiết lập.",
      "s3name": "Tên đầy đủ",
      "s3nameph": "ví dụ. Alex Tân",
      "s3username": "Tên người dùng",
      "s3email": "Email công việc",
      "s3emailph": "ví dụ. quản trị@acme.co",
      "s3password": "Mật khẩu",
      "s3passwordph": "Ít nhất 8 ký tự",
      "s3passwordConfirm": "Xác nhận mật khẩu",
      "s3generatePassword": "Tạo mật khẩu an toàn",
      "s3copyCredentials": "Sao chép thông tin đăng nhập",
      "s3downloadCredentials": "Tải thông tin đăng nhập",
      "s3credentialNotice": "Tệp tải xuống chứa mật khẩu dạng văn bản thuần. Hãy giữ an toàn và xóa sau lần đăng nhập đầu tiên.",
      "s3passwordGenerated": "Đã tạo mật khẩu an toàn.",
      "s3credentialsCopied": "Đã sao chép thông tin đăng nhập vào thiết bị này.",
      "s3credentialsCopyFailed": "Không thể sao chép thông tin đăng nhập. Thay vào đó, hãy tải xuống.",
      "s3credentialsMissing": "Nhập mật khẩu trước khi sao chép hoặc tải xuống thông tin đăng nhập.",
      "s4h": "Kết nối nhà cung cấp AI (tùy chọn)",
      "s4p": "Mang theo chìa khóa riêng của bạn - chìa khóa của bạn không bao giờ được lưu trữ hoặc gửi cho chúng tôi; bản xem trước này không tồn tại.",
      "s4provider": "nhà cung cấp",
      "s4key": "Khóa API",
      "s4keyph": "Không bắt buộc đối với bản xem trước này",
      "s4note": "Khóa này chỉ được lưu trong bộ nhớ của bước này và bị loại bỏ khi Hoàn tất/Quay lại - không có gì được lưu.",
      "demoGatewayIntro": "Sử dụng Demo Gateway trong trình duyệt. Không cần khóa API; dịch vụ này không cấu hình AI máy chủ.",
      "demoGatewayConnecting": "Đang kết nối với Demo Gateway…",
      "demoGatewayReady": "Phiên demo của trang này đã sẵn sàng. Phiên không được lưu và tự động hết hạn.",
      "demoGatewayUnavailable": "Demo Gateway không khả dụng. Bạn có thể bỏ qua và tiếp tục; cài đặt AI máy chủ không thay đổi.",
      "demoGatewayNote": "Đây chỉ là bản demo trình duyệt công khai. Bản demo không bật nhà cung cấp sản xuất hoặc lưu thông tin đăng nhập.",
      "providerTest": "Kiểm tra kết nối",
      "providerTesting": "Đang kiểm tra kết nối nhà cung cấp…",
      "providerTestReady": "Kết nối thành công.",
      "providerTestFailed": "Kết nối thất bại. Kiểm tra nhà cung cấp và thông tin đăng nhập.",
      "providerTestSelectProvider": "Chọn nhà cung cấp trước khi kiểm tra.",
      "providerTestCredentialRequired": "Nhập khóa API trước khi kiểm tra nhà cung cấp này.",
      "providerTestLocal": "Với LM Studio, hãy khởi động máy chủ cục bộ trước khi kiểm tra.",
      "s5h": "Xem xét và kết thúc",
      "s5p": "Hoàn tất ghi công ty, quy tắc thuế, biểu đồ tài khoản và người dùng quản trị vào cơ sở dữ liệu demo của trình duyệt này (PGlite/IndexedDB).",
      "s5pProd": "Việc hoàn tất một cách an toàn sẽ tạo ra tổ chức, công ty, quy tắc thuế, sơ đồ tài khoản và quản trị viên đầu tiên trong PostgreSQL.",
      "sumLang": "Ngôn ngữ",
      "sumOrg": "Tổ chức",
      "sumOrgCode": "Mã đăng nhập",
      "sumCompany": "Công ty",
      "sumCountry": "Quốc gia",
      "sumCurrency": "Tiền tệ",
      "sumTax": "Chế độ thuế",
      "sumAdmin": "Người dùng quản trị",
      "sumAi": "nhà cung cấp AI",
      "none": "Không có lựa chọn nào",
      "errMaster": "Nhập tên tổ chức để tiếp tục.",
      "errOrgCode": "Sử dụng 3–32 chữ cái, số hoặc dấu gạch nối cho mã tổ chức.",
      "errCompany": "Nhập tên công ty để tiếp tục.",
      "errAdminName": "Nhập tên đầy đủ của người dùng quản trị để tiếp tục.",
      "errAdminUsername": "Sử dụng 3–64 chữ cái viết thường, số, dấu chấm, dấu gạch dưới hoặc dấu gạch nối cho tên người dùng.",
      "errAdminEmail": "Nhập địa chỉ email hợp lệ để tiếp tục.",
      "errAdminPassword": "Mật khẩu phải có ít nhất 8 ký tự.",
      "errAdminPasswordMismatch": "Mật khẩu không khớp.",
      "errAdminUsernameTaken": "Tên người dùng này đã được gán cho một địa chỉ email khác.",
      "errAdminEmailTaken": "Địa chỉ email này đã được gán cho một tên người dùng khác.",
      "finished": "Thiết lập hoàn tất."
    },};

  var MODULE_STEP_COPY = {
    en:{
      s4:'Modules', s4h:'Activate company modules', s4p:'Choose what this company needs first. You can adjust Company allocation later from the Platform workspace.',
      modulesRecommended:'Recommended', modulesSelected:'Selected', modulesDetails:'Details', modulesDependencies:'Includes: {modules}', modulesNoDependencies:'No additional dependencies.',
      modulesUnavailable:'Requires Platform activation for this organization or its dependencies.',
      moduleExpenses:'Company receipts, tax evidence packs and print/download.',
      moduleHr:'Staff directory, employee accounts, calendar and leave applications.',
      moduleRoles:'Roles and permissions remain available in Admin Settings.',
      modulePlannedTitle:'Time & attendance (planned)', modulePlanned:'Clock in/out and Face ID are not available yet, so they cannot be enabled here.',
      sumModules:'Active modules', modulesNone:'No commercial modules selected',
    },
    ms:{
      s4:'Modul', s4h:'Aktifkan modul syarikat', s4p:'Pilih perkara yang diperlukan syarikat ini dahulu. Peruntukan Syarikat boleh dilaras kemudian dalam ruang kerja Platform.',
      modulesRecommended:'Disyorkan', modulesSelected:'Dipilih', modulesDetails:'Butiran', modulesDependencies:'Termasuk: {modules}', modulesNoDependencies:'Tiada kebergantungan tambahan.',
      modulesUnavailable:'Memerlukan pengaktifan Platform untuk organisasi ini atau kebergantungannya.',
      moduleExpenses:'Resit syarikat, pek bukti cukai dan cetak/muat turun.',
      moduleHr:'Direktori staf, akaun pekerja, kalendar dan permohonan cuti.',
      moduleRoles:'Peranan dan kebenaran kekal tersedia dalam Tetapan Admin.',
      modulePlannedTitle:'Masa & kehadiran (dirancang)', modulePlanned:'Masuk/keluar dan Face ID belum tersedia, jadi ia tidak boleh diaktifkan di sini.',
      sumModules:'Modul aktif', modulesNone:'Tiada modul komersial dipilih',
    },
    zh:{
      s4:'模块', s4h:'启用公司模块', s4p:'先选择这家公司需要的功能。以后可在平台工作区调整公司的模块分配。',
      modulesRecommended:'推荐', modulesSelected:'已选择', modulesDetails:'详情', modulesDependencies:'包含：{modules}', modulesNoDependencies:'无额外依赖项。',
      modulesUnavailable:'需要平台管理员为此组织启用该模块及其依赖模块。',
      moduleExpenses:'公司收据、税务证据包，以及打印/下载。',
      moduleHr:'员工名录、员工账户、日历和请假申请。',
      moduleRoles:'角色和权限仍可在管理员设置中管理。',
      modulePlannedTitle:'考勤（规划中）', modulePlanned:'打卡上下班和人脸识别尚未提供，因此暂时不能在这里启用。',
      sumModules:'已启用模块', modulesNone:'未选择商业模块',
    },
    ja:{
      s4:'モジュール', s4h:'会社モジュールを有効にする', s4p:'この会社が最初に必要とする機能を選択します。会社への割り当ては後で Platform ワークスペースで変更できます。',
      modulesRecommended:'推奨', modulesSelected:'選択済み', modulesDetails:'詳細', modulesDependencies:'含まれるもの: {modules}', modulesNoDependencies:'追加の依存関係はありません。',
      modulesUnavailable:'この組織のモジュールまたは依存モジュールをプラットフォームで有効にする必要があります。',
      moduleExpenses:'会社領収書、税務証跡パック、印刷/ダウンロード。',
      moduleHr:'従業員名簿、従業員アカウント、カレンダー、休暇申請。',
      moduleRoles:'ロールと権限は管理設定で引き続き利用できます。',
      modulePlannedTitle:'勤怠管理（予定）', modulePlanned:'出退勤打刻と Face ID は未提供のため、ここでは有効にできません。',
      sumModules:'有効なモジュール', modulesNone:'商用モジュールが選択されていません',
    },
    vi:{
      s4:'Mô-đun', s4h:'Kích hoạt mô-đun công ty', s4p:'Chọn những gì công ty này cần trước. Bạn có thể điều chỉnh phân bổ Công ty sau trong không gian làm việc Platform.',
      modulesRecommended:'Đề xuất', modulesSelected:'Đã chọn', modulesDetails:'Chi tiết', modulesDependencies:'Bao gồm: {modules}', modulesNoDependencies:'Không có phần phụ thuộc bổ sung.',
      modulesUnavailable:'Cần kích hoạt trên nền tảng cho tổ chức này hoặc các mô-đun phụ thuộc.',
      moduleExpenses:'Biên lai công ty, gói bằng chứng thuế và in/tải xuống.',
      moduleHr:'Danh bạ nhân viên, tài khoản nhân viên, lịch và đơn xin nghỉ.',
      moduleRoles:'Vai trò và quyền vẫn có trong Cài đặt quản trị.',
      modulePlannedTitle:'Chấm công (đã lên kế hoạch)', modulePlanned:'Vào/ra và Face ID chưa có, nên không thể bật tại đây.',
      sumModules:'Mô-đun đang hoạt động', modulesNone:'Không có mô-đun thương mại nào được chọn',
    },
  };

  Object.keys(COPY).forEach(function(locale){
    var current=COPY[locale];
    Object.assign(current, {
      s6:current.s5, s6h:current.s5h, s6p:current.s5p, s6pProd:current.s5pProd,
      s5:current.s4, s5h:current.s4h, s5p:current.s4p,
      s5provider:current.s4provider, s5key:current.s4key, s5keyph:current.s4keyph, s5note:current.s4note,
    }, MODULE_STEP_COPY[locale]);
  });

  var BACKGROUND_COPY = {
    en:{title:'Choose a background style',body:'Use the same visual style on sign-in, setup and this workspace. You can change it later in Settings.',sumBackground:'Background style',aurora:'Blue and violet ambient orbs',mist:'Soft cyan haze with a light canvas',paper:'Quiet neutral surface with no artwork',nightSky:'Deep indigo with teal accents'},
    ms:{title:'Pilih gaya latar belakang',body:'Gunakan gaya visual yang sama pada daftar masuk, persediaan dan ruang kerja ini. Anda boleh menukarnya kemudian dalam Tetapan.',sumBackground:'Gaya latar belakang',aurora:'Bola cahaya biru dan ungu',mist:'Kabut sian lembut dengan kanvas cerah',paper:'Permukaan neutral tanpa karya seni',nightSky:'Indigo gelap dengan aksen teal'},
    zh:{title:'选择背景样式',body:'登录页、设置向导和工作区会使用相同的视觉样式。您稍后可以在设置中更改。',sumBackground:'背景样式',aurora:'蓝紫色环境光球',mist:'浅色画布与柔和青色雾气',paper:'无装饰的安静中性背景',nightSky:'深靛蓝与青绿色点缀'},
    ja:{title:'背景スタイルを選択',body:'サインイン、セットアップ、このワークスペースで同じ表示スタイルを使用します。後で設定から変更できます。',sumBackground:'背景スタイル',aurora:'青と紫のアンビエントオーブ',mist:'明るいキャンバスと柔らかなシアンの霧',paper:'アートワークのないニュートラルな背景',nightSky:'ティールのアクセントを持つ濃いインディゴ'},
    vi:{title:'Chọn kiểu nền',body:'Sử dụng cùng một kiểu hiển thị khi đăng nhập, thiết lập và trong không gian làm việc này. Bạn có thể đổi sau trong Cài đặt.',sumBackground:'Kiểu nền',aurora:'Quầng sáng xanh lam và tím',mist:'Sương xanh lơ nhẹ trên nền sáng',paper:'Bề mặt trung tính yên tĩnh không hình nền',nightSky:'Chàm đậm với điểm nhấn xanh ngọc'},
  };
  Object.keys(COPY).forEach(function(locale){ Object.assign(COPY[locale], BACKGROUND_COPY[locale]||BACKGROUND_COPY.en); });

  var COLOR_PALETTE_COPY = {
    en:{paletteTitle:'Choose a colour palette',paletteBody:'Use the same accent family across this device. You can change it later in Settings.',sumPalette:'Colour palette',aria:'Aria Blue',royal:'Royal Purple',ruby:'Ruby Red',sunflower:'Sunflower Amber',forest:'Forest Green',ocean:'Ocean Teal'},
    ms:{paletteTitle:'Pilih palet warna',paletteBody:'Gunakan warna aksen yang sama pada peranti ini. Anda boleh menukarnya kemudian dalam Tetapan.',sumPalette:'Palet warna',aria:'Aria Biru',royal:'Ungu Diraja',ruby:'Merah Delima',sunflower:'Ambar Matahari',forest:'Hijau Hutan',ocean:'Teal Laut'},
    zh:{paletteTitle:'选择配色方案',paletteBody:'在此设备统一使用强调色。您稍后可以在设置中更改。',sumPalette:'配色方案',aria:'Aria 蓝',royal:'皇家紫',ruby:'红宝石红',sunflower:'向日葵琥珀',forest:'森林绿',ocean:'海洋青'},
    ja:{paletteTitle:'カラーパレットを選択',paletteBody:'このデバイスで同じアクセントカラーを使用します。後で設定から変更できます。',sumPalette:'カラーパレット',aria:'Aria ブルー',royal:'ロイヤルパープル',ruby:'ルビーレッド',sunflower:'サンフラワーアンバー',forest:'フォレストグリーン',ocean:'オーシャンティール'},
    vi:{paletteTitle:'Chọn bảng màu',paletteBody:'Dùng cùng nhóm màu nhấn trên thiết bị này. Bạn có thể đổi sau trong Cài đặt.',sumPalette:'Bảng màu',aria:'Xanh Aria',royal:'Tím Hoàng gia',ruby:'Đỏ Ruby',sunflower:'Hổ phách hướng dương',forest:'Xanh rừng',ocean:'Xanh đại dương'},
  };
  Object.keys(COPY).forEach(function(locale){ Object.assign(COPY[locale], COLOR_PALETTE_COPY[locale]||COLOR_PALETTE_COPY.en); });

  var POMELO_COPY = {
    en:{
      signInTitle:'Set up your ERP workspace', signIn:'Sign in with Pomelo', signInIntro:'Use your Pomelo company details to get started.',
      demo:'Try the sample in this browser only', confirm:'Confirm company details', confirmIntro:'These details come from Pomelo. You can edit them before continuing.',
      mismatchTitle:'This workspace is linked to another company', mismatch:'The Pomelo company you signed in with differs from the company linked to this browser’s ERP workspace. You can open the sample demo instead.',
      accountTitle:'Load your Pomelo company', accountIntro:'ERP needs your Pomelo company details before it can continue.', retry:'Load company details',
      accountFailed:'Could not load your Pomelo company details. Try again.', signInFailed:'Pomelo sign-in failed. Try again.',
      usernameTaken:'This username is already in use. Choose a different username.',
      countrySG:'Singapore', countryMY:'Malaysia',
    },
    zh:{
      signInTitle:'设置 ERP 工作区', signIn:'使用 Pomelo 登录', signInIntro:'使用您的 Pomelo 公司资料开始设置。',
      demo:'仅在此浏览器试用示例', confirm:'确认公司资料', confirmIntro:'以下资料来自 Pomelo，您可以修改后继续。',
      mismatchTitle:'此工作区已关联其他公司', mismatch:'您当前登录的 Pomelo 公司与此浏览器中 ERP 工作区关联的公司不同。您可以打开示例演示。',
      accountTitle:'加载 Pomelo 公司资料', accountIntro:'ERP 需要获取您的 Pomelo 公司资料才能继续。', retry:'加载公司资料',
      accountFailed:'无法加载 Pomelo 公司资料，请重试。', signInFailed:'Pomelo 登录失败，请重试。',
      usernameTaken:'此用户名已被使用，请选择其他用户名。', countrySG:'新加坡', countryMY:'马来西亚',
    },
    ms:{
      signInTitle:'Sediakan ruang kerja ERP anda', signIn:'Daftar masuk dengan Pomelo', signInIntro:'Gunakan maklumat syarikat Pomelo anda untuk bermula.',
      demo:'Cuba contoh dalam pelayar ini sahaja', confirm:'Sahkan maklumat syarikat', confirmIntro:'Maklumat ini datang daripada Pomelo. Anda boleh menyuntingnya sebelum meneruskan.',
      mismatchTitle:'Ruang kerja ini dipautkan kepada syarikat lain', mismatch:'Syarikat Pomelo yang anda gunakan berbeza daripada syarikat yang dipautkan kepada ruang kerja ERP dalam pelayar ini. Anda boleh membuka demo contoh.',
      accountTitle:'Muatkan maklumat syarikat Pomelo anda', accountIntro:'ERP memerlukan maklumat syarikat Pomelo anda untuk meneruskan.', retry:'Muatkan maklumat syarikat',
      accountFailed:'Maklumat syarikat Pomelo tidak dapat dimuatkan. Cuba lagi.', signInFailed:'Daftar masuk Pomelo gagal. Cuba lagi.',
      usernameTaken:'Nama pengguna ini sudah digunakan. Pilih nama pengguna lain.', countrySG:'Singapura', countryMY:'Malaysia',
    },
    ja:{
      signInTitle:'ERP ワークスペースを設定', signIn:'Pomelo でサインイン', signInIntro:'Pomelo の会社情報を使って設定を始めます。',
      demo:'このブラウザー内だけでサンプルを試す', confirm:'会社情報を確認', confirmIntro:'Pomelo の会社情報が入力されています。続行する前に編集できます。',
      mismatchTitle:'このワークスペースは別の会社に連携されています', mismatch:'サインインした Pomelo の会社は、このブラウザーの ERP ワークスペースに連携された会社と異なります。サンプルデモを開くことができます。',
      accountTitle:'Pomelo の会社情報を読み込む', accountIntro:'続行するには Pomelo の会社情報が必要です。', retry:'会社情報を読み込む',
      accountFailed:'Pomelo の会社情報を読み込めませんでした。もう一度お試しください。', signInFailed:'Pomelo へのサインインに失敗しました。もう一度お試しください。',
      usernameTaken:'このユーザー名はすでに使用されています。別のユーザー名を選んでください。', countrySG:'シンガポール', countryMY:'マレーシア',
    },
    vi:{
      signInTitle:'Thiết lập không gian làm việc ERP', signIn:'Đăng nhập bằng Pomelo', signInIntro:'Dùng thông tin công ty trên Pomelo để bắt đầu.',
      demo:'Chỉ dùng thử mẫu trong trình duyệt này', confirm:'Xác nhận thông tin công ty', confirmIntro:'Thông tin này được lấy từ Pomelo. Bạn có thể chỉnh sửa trước khi tiếp tục.',
      mismatchTitle:'Không gian làm việc này đã liên kết với một công ty khác', mismatch:'Công ty Pomelo bạn đăng nhập khác với công ty đã liên kết với không gian làm việc ERP trong trình duyệt này. Bạn có thể mở bản demo mẫu.',
      accountTitle:'Tải thông tin công ty Pomelo', accountIntro:'ERP cần thông tin công ty Pomelo của bạn để tiếp tục.', retry:'Tải thông tin công ty',
      accountFailed:'Không thể tải thông tin công ty Pomelo. Hãy thử lại.', signInFailed:'Không thể đăng nhập Pomelo. Hãy thử lại.',
      usernameTaken:'Tên người dùng này đã được sử dụng. Hãy chọn tên khác.', countrySG:'Singapore', countryMY:'Malaysia',
    },
  };
  i18nLegacy(POMELO_COPY);

  var S = {
    step:0, reached:0,
    lang:(typeof getLang==='function'?getLang():'en'),
    masterName:IS_API?'':DEMO_DEFAULTS.masterName,
    organizationCode:IS_API?'':DEMO_DEFAULTS.organizationCode,
    companyName:IS_API?'':DEMO_DEFAULTS.companyName,
    country:IS_API?'SG':DEMO_DEFAULTS.country,
    adminName:IS_API?'':DEMO_DEFAULTS.adminName,
    adminUsername:IS_API?'admin':DEMO_DEFAULTS.adminUsername,
    adminEmail:IS_API?'':DEMO_DEFAULTS.adminEmail,
    adminPassword:IS_API?'':DEMO_DEFAULTS.adminPassword,
    adminPasswordConfirm:IS_API?'':DEMO_DEFAULTS.adminPasswordConfirm,
    aiProvider:IS_API?'':DEMO_DEFAULTS.aiProvider,
    aiKey:IS_API?'':DEMO_DEFAULTS.aiKey,
    demoGatewaySessionToken:null,
    demoGatewayStatus:'idle',
    demoGatewayRequest:null,
    moduleKeys:[],
    modulesInitialized:false,
  };

  var STEP_KEYS = ['s0','s1','s2','s3','s4','s5','s6'];
  var pomeloEntry='';
  var pomeloError=options.signInError?'signInFailed':'';
  var busy=false;

  function copy(){ i18nLegacy(COPY); return COPY[S.lang]||COPY.en; }
  function s(k){ var c=copy(); return c[k]!=null?c[k]:(COPY.en[k]!=null?COPY.en[k]:k); }
  function p(k){ return (POMELO_COPY[S.lang]||POMELO_COPY.en)[k]; }

  function syncPomeloSetup(){
    if(!pomeloSupported) return false;
    var prefill=pomeloSetupPrefill(pomeloSession.getAccount());
    var entry=options.boundWorkspace?demoPomeloSetupBlock()
      :pomeloSession.isSignedIn()?(prefill?'':'account')
      :pomeloSession.signInOpen?'signin':'';
    if(prefill&&!options.boundWorkspace&&prefill.pomeloCompanyId!==S.pomeloCompanyId){
      Object.assign(S,prefill,{step:2,reached:2});
      pomeloEntry='';
      pomeloError='';
      return true;
    }
    var lostAccount=S.pomeloCompanyId&&!prefill;
    if(entry===pomeloEntry&&!lostAccount) return false;
    if(entry||S.pomeloCompanyId){
      S.step=0;
      S.reached=0;
    }
    if(lostAccount) Object.assign(S,DEMO_DEFAULTS,{pomeloCompanyId:''});
    pomeloEntry=entry;
    return true;
  }

  function clearDemoGatewaySession(){
    S.demoGatewaySessionToken=null;
    S.demoGatewayStatus='idle';
    S.demoGatewayRequest=null;
  }

  function secureRandomIndex(limit){
    if(!window.crypto || typeof window.crypto.getRandomValues!=='function') throw new Error('secure_random_unavailable');
    var maximum=Math.floor(0x100000000/limit)*limit;
    var value=new Uint32Array(1);
    do { window.crypto.getRandomValues(value); } while(value[0]>=maximum);
    return value[0]%limit;
  }

  function generateSecurePassword(){
    var groups=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','!@#$%^&*-_=+'];
    var all=groups.join('');
    var chars=groups.map(function(group){ return group[secureRandomIndex(group.length)]; });
    while(chars.length<20) chars.push(all[secureRandomIndex(all.length)]);
    for(var i=chars.length-1;i>0;i--){ var swap=secureRandomIndex(i+1); var current=chars[i]; chars[i]=chars[swap]; chars[swap]=current; }
    return chars.join('');
  }

  function adminCredentialsText(){
    return 'Aria ERP admin setup credentials\n'+
      'Username: '+S.adminUsername+'\n'+
      'Email: '+S.adminEmail+'\n'+
      'Password: '+S.adminPassword+'\n';
  }

  function requireAdminPassword(){
    readCurrentStepInputs();
    if(S.adminPassword) return true;
    var error=document.getElementById('wizErr'); if(error) error.textContent=s('s3credentialsMissing');
    return false;
  }

  function downloadAdminCredentials(){
    if(!requireAdminPassword()) return;
    var blob=new Blob([adminCredentialsText()],{type:'text/plain;charset=utf-8'});
    var href=URL.createObjectURL(blob);
    var link=document.createElement('a');
    link.href=href; link.download='aria-erp-admin-credentials.txt'; link.style.display='none';
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(function(){ URL.revokeObjectURL(href); },0);
  }

  function demoGatewayStatusText(){
    if(S.demoGatewayStatus==='connecting') return s('demoGatewayConnecting');
    if(S.demoGatewayStatus==='ready') return s('demoGatewayReady');
    if(S.demoGatewayStatus==='unavailable') return s('demoGatewayUnavailable');
    return s('demoGatewayNote');
  }

  function prepareDemoGatewaySession(){
    if(S.aiProvider!=='demo_gateway' || !browserDemoGatewayAvailable() || S.demoGatewayStatus==='ready') return;
    if(S.demoGatewayRequest) return;
    S.demoGatewayStatus='connecting';
    S.demoGatewayRequest=window.fetch(DEMO_GATEWAY_BASE_URL+'/demo/session', {
      method:'POST', credentials:'omit', cache:'no-store', redirect:'error',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify({project_id:DEMO_GATEWAY_PROJECT_ID}),
    }).then(function(response){
      if(!response.ok) throw new Error('demo_gateway_session_unavailable');
      return response.json();
    }).then(function(payload){
      if(!payload || typeof payload.token!=='string' || !/^[A-Za-z0-9._-]{16,4096}$/.test(payload.token)) {
        throw new Error('demo_gateway_session_invalid');
      }
      S.demoGatewaySessionToken=payload.token;
      S.demoGatewayStatus='ready';
    }).catch(function(){
      clearDemoGatewaySession();
      S.demoGatewayStatus='unavailable';
    }).finally(function(){
      S.demoGatewayRequest=null;
      if(S.step===5 && S.aiProvider==='demo_gateway') render();
    });
  }

  function providerTestRequest(provider,key){
    var request={url:'',headers:{}};
    if(provider==='openai'){
      request.url='https://api.openai.com/v1/models';
      request.headers.Authorization='Bearer '+key;
    }else if(provider==='gemini'){
      request.url='https://generativelanguage.googleapis.com/v1beta/models';
      request.headers['x-goog-api-key']=key;
    }else if(provider==='deepseek'){
      request.url='https://api.deepseek.com/models';
      request.headers.Authorization='Bearer '+key;
    }else if(provider==='lmstudio'){
      request.url='http://127.0.0.1:1234/v1/models';
    }else{
      throw new Error('provider_test_unsupported');
    }
    var controller=typeof AbortController==='function'?new AbortController():null;
    var timeout=window.setTimeout(function(){ if(controller) controller.abort(); },10000);
    var options={method:'GET',headers:request.headers,mode:'cors',credentials:'omit',cache:'no-store',redirect:'error'};
    if(controller) options.signal=controller.signal;
    return window.fetch(request.url,options).then(function(response){ window.clearTimeout(timeout); return response; },function(error){ window.clearTimeout(timeout); throw error; });
  }

  function setProviderTestStatus(message){
    var status=document.getElementById('wizProviderStatus');
    if(status) status.textContent=message;
  }

  function providerTestInitialStatus(){
    if(S.aiProvider==='demo_gateway') return demoGatewayStatusText();
    if(!S.aiProvider) return s('providerTestSelectProvider');
    if(S.aiProvider==='lmstudio') return s('providerTestLocal');
    return s('providerTestCredentialRequired');
  }

  function testProviderConnection(){
    readCurrentStepInputs();
    if(!S.aiProvider){ setProviderTestStatus(s('providerTestSelectProvider')); return; }
    if(S.aiProvider==='demo_gateway'){
      if(S.demoGatewayStatus==='ready'){
        setProviderTestStatus(s('providerTestReady'));
        return;
      }
      setProviderTestStatus(s('providerTesting'));
      prepareDemoGatewaySession();
      return;
    }
    if(S.aiProvider!=='lmstudio'&&!S.aiKey){
      setProviderTestStatus(s('providerTestCredentialRequired'));
      return;
    }
    setProviderTestStatus(S.aiProvider==='lmstudio'?s('providerTestLocal'):s('providerTesting'));
    providerTestRequest(S.aiProvider,S.aiKey).then(function(response){
      if(!response.ok) throw new Error('provider_test_failed');
      setProviderTestStatus(s('providerTestReady'));
    }).catch(function(){
      setProviderTestStatus(s('providerTestFailed'));
    });
  }

  function stepper(){
    if(pomeloEntry) return '';
    if(S.pomeloCompanyId){
      var pomeloSteps=[p('confirm'),...STEP_KEYS.slice(3).map(s)];
      return wizardStepper(pomeloSteps,S.step-2,S.reached-2);
    }
    var steps = STEP_KEYS.map(function(k){ return [s(k)]; });
    return wizardStepper(steps, S.step, S.reached);
  }

  function fld(label, inputHtml){
    return '<div class="fld"><span>'+esc(label)+'</span>'+inputHtml+'</div>';
  }
  function seg(name, opts, cur, id){
    var groupLabel = name==='lang' ? s('s0') : (name==='country' ? s('s2country') : name);
    var groupClass = name==='lang' ? 'seg wiz-lang-seg' : 'seg';
    return '<div class="'+groupClass+'" id="'+id+'" role="radiogroup" aria-label="'+esc(groupLabel)+'">'+opts.map(function(o){
      var selected=o[0]===cur;
      var langAttr=name==='lang' ? ' lang="'+(o[0]==='zh'?'zh-Hans':esc(o[0]))+'"' : '';
      return '<button type="button" role="radio" aria-checked="'+selected+'" data-v="'+esc(o[0])+'" class="'+(selected?'on':'')+'"'+langAttr+'>'+esc(o[1])+'</button>';
    }).join('')+'</div>';
  }

  function languagePicker(){
    return '<label class="wiz-locale-picker" for="wizTopLang">'+
      '<span class="wiz-locale-icon" aria-hidden="true">'+ic('globe')+'</span>'+
      '<select id="wizTopLang" aria-label="'+esc(s('s0'))+'">'+I18N_LANGS.map(function(l){
        return '<option value="'+esc(l.code)+'" '+(l.code===S.lang?'selected':'')+'>'+esc(l.native)+'</option>';
      }).join('')+'</select><span class="wiz-locale-chevron" aria-hidden="true">'+ic('chevD')+'</span></label>';
  }

  function languageCards(){
    var badges = { en:ic('globe'), ms:'BM', zh:'简', ja:'日', vi:'VI' };
    var languageOrder = ['en','zh','ms','ja','vi'];
    var languageLabels = { en:'English', zh:'Simplified Chinese', ms:'Bahasa Melayu', ja:'Japanese', vi:'Vietnamese' };
    return '<div class="wiz-language-grid" id="wizLangSeg" role="radiogroup" aria-label="'+esc(s('s0'))+'">'+
      languageOrder.map(function(code, i){
        var l = I18N_LANGS.filter(function(item){ return item.code===code; })[0] || {code:code,native:code,label:code};
        var selected = l.code===S.lang;
        return '<button type="button" role="radio" aria-checked="'+selected+'" data-v="'+esc(l.code)+'" lang="'+(l.code==='zh'?'zh-Hans':esc(l.code))+'" class="wiz-language-card '+(selected?'is-selected ':'')+(i===I18N_LANGS.length-1?'is-wide':'')+'">'+
          '<span class="wiz-language-badge wiz-language-badge-'+esc(l.code)+'">'+badges[l.code]+'</span>'+
          '<span class="wiz-language-copy"><b>'+esc(l.native)+'</b><small>'+esc(languageLabels[l.code]||l.label)+'</small></span>'+
          '<span class="wiz-language-check" aria-hidden="true">'+(selected?ic('check'):'')+'</span>'+
        '</button>';
      }).join('')+'</div>'+
      '<div class="wiz-language-note" role="note">'+ic('info')+'<span>'+esc(s('s0note'))+'</span></div>';
  }

  function backgroundPicker(){
    var options = window.ERP_BACKGROUND_STYLE_OPTIONS || [
      {id:'aurora',label:'Aurora'}, {id:'mist',label:'Mist'},
      {id:'paper',label:'Paper'}, {id:'night-sky',label:'Night sky'},
    ];
    var current = document.documentElement.getAttribute('data-background') || 'aurora';
    return '<section class="wiz-background-picker" aria-labelledby="wizBackgroundTitle">'+
      '<div class="wiz-background-copy"><h3 id="wizBackgroundTitle">'+esc(s('title'))+'</h3><p>'+esc(s('body'))+'</p></div>'+
      '<div class="wiz-background-options" role="radiogroup" aria-labelledby="wizBackgroundTitle">'+
      options.map(function(option){
        var key=option.id==='night-sky'?'nightSky':option.id;
        var selected=option.id===current;
        var label=typeof t==='function'&&option.labelKey?t(option.labelKey):option.label;
        return '<button type="button" class="wiz-background-option '+(selected?'is-selected':'')+'" data-background-value="'+esc(option.id)+'" role="radio" aria-checked="'+selected+'">'+
          '<span class="wiz-background-swatch wiz-background-swatch-'+esc(option.id)+'" aria-hidden="true"></span>'+
          '<span class="wiz-background-option-copy"><b>'+esc(label)+'</b><small>'+esc(s(key))+'</small></span>'+
          '<span class="wiz-background-check" aria-hidden="true">'+(selected?ic('check'):'')+'</span></button>';
      }).join('')+'</div></section>';
  }

  function colorPalettePicker(){
    var options = window.ERP_COLOR_PALETTE_OPTIONS || [
      {id:'aria',label:'Aria Blue',swatches:['#0071E3','#5E5CE6','#0A7D8C']},
      {id:'royal',label:'Royal Purple',swatches:['#6C5CE7','#8B5CF6','#3B82F6']},
      {id:'ruby',label:'Ruby Red',swatches:['#C6284F','#EF4444','#F97316']},
      {id:'sunflower',label:'Sunflower Amber',swatches:['#B26A00','#F59E0B','#FFB340']},
      {id:'forest',label:'Forest Green',swatches:['#18864B','#0A7D8C','#34C759']},
      {id:'ocean',label:'Ocean Teal',swatches:['#0A7D8C','#0071E3','#22D3EE']},
    ];
    var current = document.documentElement.getAttribute('data-palette') || 'aria';
    if(current==='custom' || !options.some(function(option){ return option.id===current; })) current='aria';
    return '<section class="wiz-color-picker" aria-labelledby="wizColorPaletteTitle">'+
      '<div class="wiz-color-copy"><h3 id="wizColorPaletteTitle">'+esc(s('paletteTitle'))+'</h3><p>'+esc(s('paletteBody'))+'</p></div>'+
      '<div class="wiz-color-options" role="radiogroup" aria-labelledby="wizColorPaletteTitle">'+
      options.map(function(option){
        var selected=option.id===current;
        return '<button type="button" class="wiz-color-option '+(selected?'is-selected':'')+'" data-color-palette-value="'+esc(option.id)+'" role="radio" aria-checked="'+selected+'" aria-label="'+esc(s(option.id))+'">'+
          '<span class="wiz-color-swatches" aria-hidden="true">'+(option.swatches||[]).map(function(colour){ return '<i style="background:'+esc(colour)+'"></i>'; }).join('')+'</span>'+
          '<b>'+esc(s(option.id))+'</b><span class="wiz-color-check" aria-hidden="true">'+(selected?ic('check'):'')+'</span></button>';
      }).join('')+'</div></section>';
  }

  function setupModuleCatalog(){
    var dataAdapter=window.ErpSystemData||window.ErpSystemDemo;
    var catalog=dataAdapter&&typeof dataAdapter.setupModuleCatalog==='function'
      ? dataAdapter.setupModuleCatalog() : [];
    return Array.isArray(catalog) ? catalog : [];
  }

  function initializeModuleSelection(catalog){
    if(S.modulesInitialized || !catalog.length) return;
    S.moduleKeys=catalog.filter(function(item){ return item.available!==false&&item.defaultCompanyAllocated===true; })
      .map(function(item){ return item.key; });
    S.modulesInitialized=true;
  }

  function moduleDescription(item){
    if(item.key==='expenses_tax') return s('moduleExpenses');
    if(item.key==='hr') return s('moduleHr');
    if(item.dependencies.length){
      return s('modulesDependencies').replace('{modules}',item.dependencies.join(', '));
    }
    return s('modulesNoDependencies');
  }

  function moduleIcon(moduleKey){
    var icons={
      sales:'cart', purchasing:'truck', crm:'people', inventory:'box', warehouse:'warehouse',
      manufacturing:'factory', quality:'shield', finance:'bank', hr:'people', payroll:'money',
      project:'project', service:'wrench', asset:'asset', workflow:'flow', bi:'chart',
      integration:'plug', expenses_tax:'receipt',
    };
    return ic(icons[moduleKey]||'grid');
  }

  function modulePicker(){
    var catalog=setupModuleCatalog();
    initializeModuleSelection(catalog);
    if(!catalog.length){
      return '<div class="auth-error" role="alert">Module catalogue is unavailable. Wait a moment and try again.</div>';
    }
    return '<div class="wiz-module-grid" id="wizModuleSeg">'+catalog.map(function(item){
      var unavailable=item.available===false;
      var selected=!unavailable&&S.moduleKeys.indexOf(item.key)!==-1;
      var description=unavailable?s('modulesUnavailable'):moduleDescription(item);
      var inputId='wizModule-'+item.key;
      return '<article class="wiz-module-card '+(selected?'is-selected':'')+'" data-module-card="'+esc(item.key)+'">'+
        '<input id="'+esc(inputId)+'" type="checkbox" data-module-key="'+esc(item.key)+'" '+(selected?'checked':'')+' '+(unavailable?'disabled':'')+'>'+
        '<label class="wiz-module-copy" for="'+esc(inputId)+'"><span><i class="wiz-module-icon" aria-hidden="true">'+moduleIcon(item.key)+'</i><b>'+esc(item.name)+'</b></span>'+
        '</label><details class="wiz-module-details"><summary><span class="wiz-module-details-icon" aria-hidden="true">'+ic('info')+'</span><span>'+esc(s('modulesDetails'))+'</span><span class="wiz-module-details-chevron" aria-hidden="true">'+ic('chevD')+'</span></summary>'+
        '<small>'+esc(description)+'</small></details>'+
        '<span class="wiz-module-state">'+(!unavailable&&item.defaultCompanyAllocated?'<em>'+esc(s('modulesRecommended'))+'</em>':'')+'</span></article>';
    }).join('')+'</div>'+
      '<p class="wiz-module-note">'+esc(s('moduleRoles'))+'</p>'+
      '<section class="wiz-module-plan" aria-label="'+esc(s('modulePlannedTitle'))+'"><span aria-hidden="true">'+ic('clock')+'</span><div><b>'+esc(s('modulePlannedTitle'))+'</b><small>'+esc(s('modulePlanned'))+'</small></div></section>';
  }

  function updateModuleSelection(moduleKey, selected){
    var catalog=setupModuleCatalog();
    if(!catalog.some(function(item){ return item.key===moduleKey&&item.available!==false; })) return;
    var enabled=new Set(S.moduleKeys);
    function includeWithDependencies(key){
      if(enabled.has(key)) return;
      enabled.add(key);
      var item=catalog.filter(function(candidate){ return candidate.key===key; })[0];
      (item&&item.dependencies||[]).forEach(includeWithDependencies);
    }
    if(selected){
      includeWithDependencies(moduleKey);
    }else{
      enabled.delete(moduleKey);
      var changed=true;
      while(changed){
        changed=false;
        catalog.forEach(function(item){
          if(enabled.has(item.key) && item.dependencies.some(function(dependency){ return !enabled.has(dependency); })){
            enabled.delete(item.key); changed=true;
          }
        });
      }
    }
    S.moduleKeys=catalog.filter(function(item){ return enabled.has(item.key); }).map(function(item){ return item.key; });
    readCurrentStepInputs();
    var stepBody=document.getElementById('wizStepBody');
    render({stepScrollTop:stepBody?stepBody.scrollTop:0});
  }

  function stepBody(){
    if(pomeloEntry){
      var title=pomeloEntry==='mismatch'?'mismatchTitle':pomeloEntry==='account'?'accountTitle':'signInTitle';
      var intro=pomeloEntry==='mismatch'?'mismatch':pomeloEntry==='account'?'accountIntro':'signInIntro';
      var action='';
      if(pomeloEntry==='signin'&&pomeloSession.signInOpen){
        action='<button type="button" class="btn primary lg" id="wizPomeloSignIn">'+ic('signout')+esc(p('signIn'))+'</button>';
      }else if(pomeloEntry==='account'){
        action='<button type="button" class="btn primary lg" id="wizPomeloAccount">'+esc(p('retry'))+'</button>';
      }
      return '<h2 class="wiz-h" id="wizPomeloHeading" tabindex="-1">'+esc(p(title))+'</h2>'+
        '<p class="wiz-p">'+esc(p(intro))+'</p>'+action+
        '<div class="auth-error" id="wizErr" role="alert">'+esc(pomeloError?p(pomeloError):'')+'</div>';
    }
    if(S.step===0){
      return '<h2 class="wiz-h">'+esc(s('s0h'))+'</h2><p class="wiz-p">'+esc(s('s0p'))+'</p>'+
        languageCards()+backgroundPicker()+colorPalettePicker();
    }
    if(S.step===1){
      return '<h2 class="wiz-h">'+esc(s('s1h'))+'</h2><p class="wiz-p">'+esc(s('s1p'))+'</p>'+
        fld(s('s1lbl'), '<input id="wizMaster" value="'+esc(S.masterName)+'" placeholder="'+esc(s('s1ph'))+'" autofocus>')+
        fld(s('s1code'), '<input id="wizOrganizationCode" value="'+esc(S.organizationCode)+'" placeholder="'+esc(s('s1codeph'))+'" autocomplete="organization">')+
        '<div class="auth-error" id="wizErr"></div>';
    }
    if(S.step===2){
      var meta = COUNTRY_META[S.country];
      var companyFields=S.pomeloCompanyId
        ? '<div class="wiz-pomelo-fields">'+
          '<div class="fld"><label class="fldlabel" for="wizMaster">'+esc(s('s1lbl'))+'</label><input id="wizMaster" value="'+esc(S.masterName)+'" autocomplete="organization"></div>'+
          '<div class="fld"><label class="fldlabel" for="wizOrganizationCode">'+esc(s('s1code'))+'</label><input id="wizOrganizationCode" value="'+esc(S.organizationCode)+'" maxlength="'+SETUP_ORGANIZATION_CODE_MAX_LENGTH+'" autocapitalize="characters" spellcheck="false"></div>'+
          '<div class="fld"><label class="fldlabel" for="wizCompany">'+esc(s('s2lbl'))+'</label><input id="wizCompany" value="'+esc(S.companyName)+'"></div></div>'
        : fld(s('s2lbl'), '<input id="wizCompany" value="'+esc(S.companyName)+'" placeholder="'+esc(s('s2ph'))+'" autofocus>');
      var countries=S.pomeloCompanyId?[['SG',p('countrySG')],['MY',p('countryMY')]]:[['SG','Singapore'],['MY','Malaysia']];
      return '<h2 class="wiz-h" id="wizCompanyHeading" tabindex="-1">'+esc(S.pomeloCompanyId?p('confirm'):s('s2h'))+'</h2>'+
        '<p class="wiz-p">'+esc(S.pomeloCompanyId?p('confirmIntro'):s('s2p'))+'</p>'+companyFields+
        '<div class="fld" style="margin-top:10px"><span>'+esc(s('s2country'))+'</span>'+
        seg('country', countries, S.country, 'wizCountrySeg')+'</div>'+
        '<p class="wiz-p" style="margin-top:10px">'+esc(s('sumCurrency'))+': <b>'+esc(meta.currency)+'</b></p>'+
        '<div class="auth-error" id="wizErr" role="alert"></div>';
    }
    if(S.step===3){
      return '<h2 class="wiz-h">'+esc(s('s3h'))+'</h2><p class="wiz-p">'+esc(s('s3p'))+'</p>'+
        '<div class="wiz-admin-fields">'+
          fld(s('s3name'), '<input id="wizAdminName" value="'+esc(S.adminName)+'" placeholder="'+esc(s('s3nameph'))+'">')+
          fld(s('s3username'), '<input id="wizAdminUsername" value="'+esc(S.adminUsername)+'" autocomplete="username">')+
          fld(s('s3email'), '<input id="wizAdminEmail" type="email" value="'+esc(S.adminEmail)+'" placeholder="'+esc(s('s3emailph'))+'">')+
          fld(s('s3password'), '<input id="wizAdminPassword" type="password" value="'+esc(S.adminPassword)+'" placeholder="'+esc(s('s3passwordph'))+'" autocomplete="new-password">')+
          fld(s('s3passwordConfirm'), '<input id="wizAdminPasswordConfirm" type="password" value="'+esc(S.adminPasswordConfirm)+'" autocomplete="new-password">')+
        '</div>'+
        '<div class="wiz-admin-actions"><button class="btn soft" type="button" id="wizGeneratePassword">'+esc(s('s3generatePassword'))+'</button><button class="btn plain" type="button" id="wizCopyCredentials">'+esc(s('s3copyCredentials'))+'</button><button class="btn ghost" type="button" id="wizDownloadCredentials">'+esc(s('s3downloadCredentials'))+'</button></div>'+
        '<p class="wiz-admin-credential-note">'+esc(s('s3credentialNotice'))+'</p>'+
        '<div class="auth-error" id="wizErr"></div>';
    }
    if(S.step===4){
      return '<h2 class="wiz-h">'+esc(s('s4h'))+'</h2><p class="wiz-p">'+esc(s('s4p'))+'</p>'+modulePicker();
    }
    if(S.step===5){
      var demoGatewaySelected=S.aiProvider==='demo_gateway';
      if(demoGatewaySelected) prepareDemoGatewaySession();
      return '<h2 class="wiz-h">'+esc(s('s5h'))+'</h2><p class="wiz-p">'+esc(demoGatewaySelected?s('demoGatewayIntro'):s('s5p'))+'</p>'+
        '<div class="wiz-provider-fields">'+
          fld(s('s5provider'), '<select id="wizProvider">'+PROVIDERS.map(function(p){
            return '<option value="'+esc(p[0])+'" '+(p[0]===S.aiProvider?'selected':'')+'>'+esc(p[1])+'</option>';
          }).join('')+'</select>')+
          (demoGatewaySelected
            ? '<p class="wiz-p wiz-provider-note">'+esc(demoGatewayStatusText())+'</p>'
            : fld(s('s5key'), '<input id="wizAiKey" type="password" value="'+esc(S.aiKey)+'" placeholder="'+esc(s('s5keyph'))+'" '+(S.aiProvider?'':'disabled')+'>')+
              '<p class="wiz-p wiz-provider-note">'+esc(s('s5note'))+'</p>')+
        '</div>'+
        '<div class="wiz-provider-actions"><button class="btn soft" type="button" id="wizTestProvider">'+esc(s('providerTest'))+'</button></div>'+
        '<p class="wiz-p wiz-provider-status" id="wizProviderStatus" role="status" aria-live="polite">'+esc(providerTestInitialStatus())+'</p>';
    }
    // step 6 — summary
    meta = COUNTRY_META[S.country];
    var langNative = (I18N_LANGS.filter(function(l){ return l.code===S.lang; })[0]||{}).native||S.lang;
    var providerLabel = (PROVIDERS.filter(function(p){ return p[0]===S.aiProvider; })[0]||[undefined,s('none')])[1];
    var selectedModules=setupModuleCatalog().filter(function(item){ return S.moduleKeys.indexOf(item.key)!==-1; }).map(function(item){ return item.name; });
    var backgroundOptions=window.ERP_BACKGROUND_STYLE_OPTIONS||[];
    var backgroundId=document.documentElement.getAttribute('data-background')||'aurora';
    var backgroundOption=backgroundOptions.filter(function(option){ return option.id===backgroundId; })[0]||{};
    var backgroundLabel=backgroundOption.labelKey&&typeof t==='function'?t(backgroundOption.labelKey):(backgroundOption.label||backgroundId);
    var paletteOptions=window.ERP_COLOR_PALETTE_OPTIONS||[];
    var paletteId=document.documentElement.getAttribute('data-palette')||'aria';
    var paletteLabel=s(paletteId)||(paletteOptions.filter(function(option){ return option.id===paletteId; })[0]||{}).label||paletteId;
    var summaryPairs = ['sumLang,'+langNative, 'sumBackground,'+backgroundLabel, 'sumPalette,'+paletteLabel, 'sumOrg,'+(S.masterName||'—'), 'sumOrgCode,'+(S.organizationCode||'—'), 'sumCompany,'+(S.companyName||'—'),
      'sumCountry,'+S.country, 'sumCurrency,'+meta.currency];
    summaryPairs.push(
      'sumAdmin,'+((S.adminName||'—')+(S.adminEmail?' · '+S.adminEmail:'')),
      'sumModules,'+(selectedModules.join(', ')||s('modulesNone')),
      'sumAi,'+providerLabel,
    );
    return '<h2 class="wiz-h">'+esc(s('s6h'))+'</h2><p class="wiz-p">'+esc(IS_API?s('s6pProd'):s('s6p'))+'</p>'+
      '<div class="panel" style="margin-top:8px"><div class="panel-body" style="padding:14px 16px;display:grid;gap:8px;font-size:13px">'+
      summaryPairs.map(function(pair){
        var parts=pair.split(','), key=parts[0], value=parts.slice(1).join(',');
        if(key==='sumModules'){
          var moduleItems=selectedModules.length?selectedModules:[s('modulesNone')];
          return '<div class="wiz-summary-row wiz-summary-modules"><span class="wiz-summary-key">'+esc(s(key))+'</span><div class="wiz-summary-module-list" aria-label="'+esc(s(key))+'">'+moduleItems.map(function(name){ return '<span class="wiz-summary-module">'+esc(name)+'</span>'; }).join('')+'</div></div>';
        }
        return '<div class="wiz-summary-row"><span class="wiz-summary-key">'+esc(s(key))+'</span><b class="wiz-summary-value">'+esc(value)+'</b></div>';
      }).join('')+
      '</div></div>';
  }

  function footer(){
    var isLast = S.step===STEP_KEYS.length-1;
    var demoReady=IS_API||window.ErpSystemData&&window.ErpSystemData.databaseReady===true;
    var right = isLast
      ? '<button class="btn primary lg wizard-primary" id="wizFinish" '+(!demoReady?'disabled':'')+'>'+esc(s('finish'))+ic('checkc')+'</button>'
      : '<button class="btn primary lg wizard-primary" id="wizNext">'+esc(s('cont'))+ic('arrowR')+'</button>';
    var canGoBack=S.step>(S.pomeloCompanyId?2:0);
    var left = canGoBack ? btn(s('back'),{icon:'chevL',cls:'soft',attrs:'id="wizBack"'}) : '';
    var demoCopy=demoStartupCopy(S.lang);
    var startupText=demoReady?demoCopy.ready:window.__ERP_DEMO_PROGRESS__?.phase==='failed'?demoCopy.failed:demoCopy.waiting;
    var diagnostic='<div data-demo-diagnostic hidden></div>';
    var demoStatus='<div class="auth-help" role="status" id="demoStartupStatus">'+esc(startupText)+'</div>';
    var demoButton='<button type="button" class="btn soft" id="wizardShowcase" '+(demoReady?'':'disabled')+'>'+esc(pomeloEntry?p('demo'):demoCopy.entry)+'</button>';
    if(pomeloEntry) return '<div class="wiz-pomelo-demo">'+demoButton+demoStatus+diagnostic+'</div>';
    var demoNotice=IS_API?'':(S.pomeloCompanyId?(isLast?demoStatus:''):demoStatus+demoButton)+diagnostic;
    return demoNotice+'<div class="set-savebar wizard-savebar">'+left+(canGoBack?'<div class="grow"></div>':'')+right+'</div>';
  }

  function render(options){
    var langAttr = S.lang==='zh'?'zh-Hans':S.lang;
    host.setAttribute('lang', langAttr);
    document.documentElement.lang = langAttr;
    var variant=pomeloEntry?' wizard-pomelo-entry':S.step===0?' wizard-language-panel':'';
    host.innerHTML = '<section class="auth-panel wizard-panel'+variant+'">'+
      '<div class="wizard-brandbar"><div class="auth-brand"><span class="mark brand-logo-mark">'+window.erpBrandLogo()+'</span><span><b>Aria ERP</b><small>'+esc(s('brand'))+'</small></span></div>'+languagePicker()+'</div>'+
      stepper()+
      '<div id="wizStepBody" class="wizard-step-body">'+stepBody()+'</div>'+
      footer()+
      '</section>';
    wire();
    if(window.ErpDemoDiagnostics)window.ErpDemoDiagnostics.render();
    // Keep the fixed wizard shell anchored while the inner step body scrolls.
    // Replacing the focused navigation button can otherwise preserve the old
    // outer scroll offset and hide the brand bar on compact viewports.
    host.scrollTop=0;
    if(options&&typeof options.stepScrollTop==='number'){
      var scrollContainer=document.getElementById('wizStepBody');
      if(scrollContainer) scrollContainer.scrollTop=Math.max(0,Math.min(options.stepScrollTop,scrollContainer.scrollHeight-scrollContainer.clientHeight));
    }
  }

  /* The demo adapter may replace a temporary offline fallback after this
     wizard has already rendered. Refresh in place so the current step and
     entered values survive while the canonical module catalogue appears. */
  window.refreshSetupWizard=function(){
    if(!host||!host.isConnected) return false;
    readCurrentStepInputs();
    var stepBody=document.getElementById('wizStepBody');
    render({stepScrollTop:stepBody?stepBody.scrollTop:0});
    return true;
  };

  window.refreshPomeloSetupWizard=function(){
    if(!host.isConnected||!pomeloSupported) return false;
    if(busy) return true;
    if(options.boundWorkspace&&!demoPomeloSetupBlock()){
      location.reload();
      return true;
    }
    if(syncPomeloSetup()){
      render();
      document.getElementById('wizCompanyHeading')?.focus();
    }
    return true;
  };

  function readCurrentStepInputs(){
    if(S.step===1||(S.step===2&&S.pomeloCompanyId)){
      var m=document.getElementById('wizMaster'); if(m) S.masterName=m.value;
      var oc=document.getElementById('wizOrganizationCode'); if(oc) S.organizationCode=oc.value.toUpperCase();
    }
    if(S.step===2){ var c=document.getElementById('wizCompany'); if(c) S.companyName=c.value; }
    else if(S.step===3){
      var n=document.getElementById('wizAdminName'); if(n) S.adminName=n.value;
      var un=document.getElementById('wizAdminUsername'); if(un) S.adminUsername=un.value.toLowerCase();
      var e=document.getElementById('wizAdminEmail'); if(e) S.adminEmail=e.value;
      var pw=document.getElementById('wizAdminPassword'); if(pw) S.adminPassword=pw.value;
      var pwc=document.getElementById('wizAdminPasswordConfirm'); if(pwc) S.adminPasswordConfirm=pwc.value;
    }
    else if(S.step===5){
      var p=document.getElementById('wizProvider'); if(p) S.aiProvider=p.value;
      if(S.aiProvider==='demo_gateway') S.aiKey='';
      else { var k=document.getElementById('wizAiKey'); if(k) S.aiKey=k.value; }
    }
  }

  function validateStep(i){
    if(i===1||(i===2&&S.pomeloCompanyId)){
      if(!S.masterName.trim()) return s('errMaster');
      if(!/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(S.organizationCode.trim().toUpperCase())) return s('errOrgCode');
    }
    if(i===2 && !S.companyName.trim()) return s('errCompany');
    if(i===3){
      if(!S.adminName.trim()) return s('errAdminName');
      if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(S.adminUsername.trim().toLowerCase())) return s('errAdminUsername');
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(S.adminEmail.trim())) return s('errAdminEmail');
      if(S.adminPassword.length<8) return s('errAdminPassword');
      if(S.adminPassword!==S.adminPasswordConfirm) return s('errAdminPasswordMismatch');
    }
    return '';
  }

  function wire(){
    host.querySelectorAll('.step[data-step]').forEach(function(b){
      b.addEventListener('click',function(){
        var i=+b.dataset.step+(S.pomeloCompanyId?2:0); if(busy||i>S.reached) return;
        readCurrentStepInputs(); S.step=i; render();
      });
    });
    var langSeg=document.getElementById('wizLangSeg');
    if(langSeg) langSeg.querySelectorAll('button').forEach(function(b){
      b.addEventListener('click',function(){ S.lang=b.dataset.v; render(); });
    });
    var topLang=document.getElementById('wizTopLang');
    if(topLang) topLang.addEventListener('change',function(){ if(!busy){ readCurrentStepInputs(); S.lang=topLang.value; render(); } });
    var pomeloSignIn=document.getElementById('wizPomeloSignIn');
    if(pomeloSignIn) pomeloSignIn.addEventListener('click',async function(){
      pomeloSignIn.disabled=true;
      try{ localStorage.setItem('aria-lang',S.lang); }catch{}
      try{ await pomeloSession.beginSignIn(); }
      catch{
        pomeloError='signInFailed';
        render();
      }
      // An OS popup can be closed before sign-in completes.
      pomeloSignIn.disabled=false;
    });
    var pomeloAccount=document.getElementById('wizPomeloAccount');
    if(pomeloAccount) pomeloAccount.addEventListener('click',async function(){
      pomeloAccount.disabled=true;
      await pomeloSession.refreshAccount(true);
      if(!pomeloAccount.isConnected) return;
      pomeloError='accountFailed';
      render();
    });
    var backgroundOptions=host.querySelectorAll('[data-background-value]');
    backgroundOptions.forEach(function(button){
      button.addEventListener('click',function(){
        var value=button.dataset.backgroundValue;
        if(typeof applyBackground==='function') applyBackground(value);
        backgroundOptions.forEach(function(item){
          var selected=item===button;
          item.classList.toggle('is-selected',selected);
          item.setAttribute('aria-checked',String(selected));
          var check=item.querySelector('.wiz-background-check');
          if(check) check.innerHTML=selected?ic('check'):'';
        });
      });
    });
    var colorPaletteOptions=host.querySelectorAll('[data-color-palette-value]');
    colorPaletteOptions.forEach(function(button){
      button.addEventListener('click',function(){
        var value=button.dataset.colorPaletteValue;
        if(typeof applyPalette==='function') applyPalette(value);
        colorPaletteOptions.forEach(function(item){
          var selected=item===button;
          item.classList.toggle('is-selected',selected);
          item.setAttribute('aria-checked',String(selected));
          var check=item.querySelector('.wiz-color-check');
          if(check) check.innerHTML=selected?ic('check'):'';
        });
      });
    });
    var countrySeg=document.getElementById('wizCountrySeg');
    if(countrySeg) countrySeg.querySelectorAll('button').forEach(function(b){
      b.addEventListener('click',function(){ readCurrentStepInputs(); S.country=b.dataset.v; render(); });
    });
    var generatePassword=document.getElementById('wizGeneratePassword');
    if(generatePassword) generatePassword.addEventListener('click',function(){
      try{
        var password=generateSecurePassword();
        S.adminPassword=password; S.adminPasswordConfirm=password;
        var passwordInput=document.getElementById('wizAdminPassword'); if(passwordInput) passwordInput.value=password;
        var confirmInput=document.getElementById('wizAdminPasswordConfirm'); if(confirmInput) confirmInput.value=password;
        var error=document.getElementById('wizErr'); if(error) error.textContent=s('s3passwordGenerated');
      }catch{ var errorEl=document.getElementById('wizErr'); if(errorEl) errorEl.textContent=s('s3credentialsCopyFailed'); }
    });
    var copyCredentials=document.getElementById('wizCopyCredentials');
    if(copyCredentials) copyCredentials.addEventListener('click',function(){
      if(!requireAdminPassword()) return;
      if(!navigator.clipboard || typeof navigator.clipboard.writeText!=='function'){
        var error=document.getElementById('wizErr'); if(error) error.textContent=s('s3credentialsCopyFailed'); return;
      }
      navigator.clipboard.writeText(adminCredentialsText()).then(function(){ var error=document.getElementById('wizErr'); if(error) error.textContent=s('s3credentialsCopied'); },function(){ var error=document.getElementById('wizErr'); if(error) error.textContent=s('s3credentialsCopyFailed'); });
    });
    var downloadCredentials=document.getElementById('wizDownloadCredentials');
    if(downloadCredentials) downloadCredentials.addEventListener('click',downloadAdminCredentials);
    var provSel=document.getElementById('wizProvider');
    if(provSel) provSel.addEventListener('change',function(){
      var previous=S.aiProvider;
      readCurrentStepInputs();
      if(previous!==S.aiProvider) clearDemoGatewaySession();
      render();
    });
    var testProvider=document.getElementById('wizTestProvider');
    if(testProvider) testProvider.addEventListener('click',testProviderConnection);
    var moduleSeg=document.getElementById('wizModuleSeg');
    if(moduleSeg){
      moduleSeg.querySelectorAll('input[data-module-key]').forEach(function(input){
        input.addEventListener('change',function(){ updateModuleSelection(input.dataset.moduleKey,input.checked); });
      });
      moduleSeg.querySelectorAll('[data-module-card]').forEach(function(card){
        card.addEventListener('click',function(event){
          if(event.target.closest('input, label, details')) return;
          var input=card.querySelector('input[data-module-key]');
          if(!input || input.disabled) return;
          input.checked=!input.checked;
          updateModuleSelection(input.dataset.moduleKey,input.checked);
        });
      });
    }

    var back=document.getElementById('wizBack');
    if(back) back.addEventListener('click',function(){ if(!busy){ readCurrentStepInputs(); S.step--; render(); } });
    var next=document.getElementById('wizNext');
    // Do not invite the visitor past an empty module catalogue after a failed boot.
    if(next && !IS_API && S.step===4) next.disabled=!(window.ErpSystemData && window.ErpSystemData.databaseReady===true && setupModuleCatalog().length);
    if(next) next.addEventListener('click',function(){
      readCurrentStepInputs();
      var err=validateStep(S.step);
      var errEl=document.getElementById('wizErr');
      if(err){ if(errEl) errEl.textContent=err; return; }
      if(S.step===1 && !S.adminUsername){
        S.adminUsername=IS_API?'admin':DEMO_DEFAULTS.adminUsername;
      }
      S.step++; S.reached=Math.max(S.reached,S.step); render();
    });
    var showcase=document.getElementById('wizardShowcase');
    if(showcase) showcase.addEventListener('click',async function(){
      if(busy) return;
      busy=true;
      showcase.disabled=true;
      if(pomeloSignIn) pomeloSignIn.disabled=true;
      var status=document.getElementById('demoStartupStatus');
      var copy=demoStartupCopy(S.lang);
      if(status) status.textContent=copy.opening;
      try{
        await window.ErpSystemData.openShowcase();
        await setLang(S.lang);
        await boot();
      }catch(error){
        busy=false;
        if(pomeloSignIn) pomeloSignIn.disabled=false;
        showcase.disabled=false;
        if(status) status.textContent=error.code==='demo_sample_access_denied'?copy.denied:error.message;
      }
    });
    var finish=document.getElementById('wizFinish');
    if(finish) finish.addEventListener('click',function(){
      if(busy) return;
      busy=true;
      finish.setAttribute('disabled','');
      var status=document.getElementById('demoStartupStatus');
      if(status) status.textContent=demoStartupCopy(S.lang).saving;
      clearDemoGatewaySession();
      var dataAdapter = window.ErpSystemData || window.ErpSystemDemo;
      var run = (dataAdapter && dataAdapter.completeSetup)
        ? dataAdapter.completeSetup({
            masterName:S.masterName, organizationCode:S.organizationCode, companyName:S.companyName, country:S.country,
            adminName:S.adminName, adminUsername:S.adminUsername, adminEmail:S.adminEmail, adminPassword:S.adminPassword, language:S.lang,
            moduleKeys:S.moduleKeys, pomeloCompanyId:S.pomeloCompanyId,
          })
        : Promise.reject(new Error('ERP data adapter is not ready yet — wait a moment and try again.'));
      run.then(async function(){
        try{ localStorage.setItem('aria-lang', S.lang); }catch{}
        markSetupWizardComplete();
        if(typeof toast==='function') toast(s('finished'),'ok');
        if(IS_API){
          setTimeout(function(){ location.reload(); }, 350);
        }else{
          await setLang(S.lang);
          await boot();
        }
      }).catch(function(e){
        busy=false;
        if(e?.code==='pomelo_setup_company_changed'){
          if(syncPomeloSetup()) render();
          else finish.removeAttribute('disabled');
          return;
        }
        var msg=(e&&e.message)?e.message:String(e);
        var identityError='';
        var focusId='';
        if(/^Username /.test(msg)){
          identityError=S.pomeloCompanyId?p('usernameTaken'):s('errAdminUsernameTaken');
          focusId='wizAdminUsername';
        }else if(/^Email /.test(msg)){
          identityError=s('errAdminEmailTaken');
          focusId='wizAdminEmail';
        }
        if(identityError){
          S.step=3;
          S.reached=Math.max(S.reached,S.step);
          render();
          var errEl=document.getElementById('wizErr');
          if(errEl) errEl.textContent=identityError;
          var field=document.getElementById(focusId);
          if(field){ field.focus(); field.select(); }
          return;
        }
        finish.removeAttribute('disabled');
        if(status) status.textContent=demoStartupCopy(S.lang).ready;
        if(typeof toast==='function') toast(msg,'danger');
      });
    });
  }

  syncPomeloSetup();
  render();
}
