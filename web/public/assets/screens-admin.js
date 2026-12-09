/* ============================================================
   ARIA ERP — screens: Admin
   (User Management, Audit Log, System Settings)
   ============================================================ */

function userStatusTone(s){ return {Active:'ok',Invited:'info',Disabled:'neutral'}[s]||'neutral'; }
function auditActionTone(a){
  return {create:'ok',set_active:'warn','set-permission':'warn',set_permission:'warn',post:'teal',confirm:'teal',accept:'ok',convert:'accent',complete:'ok',release:'accent',reject:'danger'}[a]||'neutral';
}

function adminCopy(){

  const packs={
    en:{
      fieldEmail:'Email',emailPlaceholder:'name@company.com',fieldRole:'Role',
      emailRequired:'Enter a valid email address',roleRequired:'Select a role',
      inviteSent:'Invitation sent to {email}',inviteError:'Invitation could not be sent',
      enable:'Enable',disable:'Disable',you:'you',
      manageRoles:'Manage roles',saveRoles:'Save roles',rolesUpdated:'Roles updated',rolesUpdateError:'Could not update roles',
      managedRole:'Managed automatically from the employee reporting line',
      toggleEnabled:'{email} enabled',toggleDisabled:'{email} disabled',toggleError:'Could not update this user',
      cannotDisableSelf:"You can't disable your own account",
      invitedRow:'Invitation pending',
      addRole:'Add role',roleNameLabel:'Role name',roleNamePlaceholder:'e.g. Warehouse Lead',
      roleNameRequired:'Role name is required',roleCreated:'Role "{name}" created',roleCreateError:'Role could not be created',
      permMatrixTitle:'Module → permission access per role. Click a cell to toggle allowed / not allowed.',
      permAllowed:'Allowed',permDenied:'Not allowed',superadminNote:'Superadmin always has full access and cannot be edited.',
      permUpdated:'Permission updated',permUpdateError:'Permission could not be updated',
      grpDashboard:'Dashboard',grpInventory:'Inventory',grpSales:'Sales',grpFinance:'Finance',grpPurchasing:'Purchasing',
      grpCrm:'CRM',grpManufacturing:'Manufacturing',grpQuality:'Quality',grpAsset:'Fixed Assets',grpAdmin:'Admin',grpSession:'Session',
      auditFilterAllUsers:'All users',auditFilterAllEntities:'All record types',auditColTime:'Time',auditColUser:'User',
      auditColAction:'Action',auditColRecord:'Record',auditTitle:'Audit Trail',auditMeta:'{count} events · immutable system log{truncated}',
      auditTruncated:' · showing latest 100',auditNoEvents:'No activity recorded yet — actions you take are logged here in real time.',
      auditSystem:'System',
      agentTitle:'Agent governance',agentSubtitle:'Review delegated identities, grants and hash-only credentials for the active Company.',
      agentReview:'Review',agentRotate:'Rotate credential',agentPause:'Pause',agentResume:'Resume',agentDisable:'Emergency disable',agentRevoke:'Revoke',
      agentGrant:'Add grant',agentRevokeGrant:'Revoke grant',agentStatus:'Status',agentOwner:'Owner user',agentGrants:'Grants',agentCredentials:'Credentials',
      agentEmpty:'No Agent principals are registered for this Company.',agentApiOnly:'Agent governance is available in API mode for authenticated administrators.',
      agentTokenWarning:'Copy this token now. It is shown once and cannot be retrieved later.',agentReason:'Reason',agentReasonRequired:'Enter a reason for this lifecycle action.',
      agentAction:'Action',agentPermission:'Permission',agentFields:'Fields (comma separated)',agentSaved:'Agent lifecycle change saved.',agentError:'Agent lifecycle change failed.',agentGrantSaved:'Agent grant created.',agentGrantError:'Agent grant could not be created.',
    },
    ms:{
  "fieldEmail": "E-mel",
  "emailPlaceholder": "nama@syarikat.com",
  "fieldRole": "Peranan",
  "emailRequired": "Masukkan alamat e-mel yang sah",
  "roleRequired": "Pilih peranan",
  "inviteSent": "Jemputan dihantar kepada {email}",
  "inviteError": "Jemputan tidak dapat dihantar",
  "enable": "Aktifkan",
  "disable": "Lumpuhkan",
  "you": "anda",
  "manageRoles": "Urus peranan",
  "saveRoles": "Simpan peranan",
  "rolesUpdated": "Peranan dikemas kini",
  "rolesUpdateError": "Peranan tidak dapat dikemas kini",
  "managedRole": "Diurus secara automatik daripada garis pelaporan pekerja",
  "toggleEnabled": "{email} diaktifkan",
  "toggleDisabled": "{email} dilumpuhkan",
  "toggleError": "Pengguna ini tidak dapat dikemas kini",
  "cannotDisableSelf": "Anda tidak boleh melumpuhkan akaun sendiri",
  "invitedRow": "Jemputan belum diterima",
  "addRole": "Tambah peranan",
  "roleNameLabel": "Nama peranan",
  "roleNamePlaceholder": "cth. Ketua Gudang",
  "roleNameRequired": "Nama peranan diperlukan",
  "roleCreated": "Peranan \"{name}\" dicipta",
  "roleCreateError": "Peranan tidak dapat dicipta",
  "permMatrixTitle": "Akses modul → kebenaran mengikut peranan. Klik sel untuk togol dibenarkan / tidak dibenarkan.",
  "permAllowed": "Dibenarkan",
  "permDenied": "Tidak dibenarkan",
  "superadminNote": "Superadmin sentiasa mempunyai akses penuh dan tidak boleh diubah.",
  "permUpdated": "Kebenaran dikemas kini",
  "permUpdateError": "Kebenaran tidak dapat dikemas kini",
  "grpDashboard": "Papan Pemuka",
  "grpInventory": "Inventori",
  "grpSales": "Jualan",
  "grpFinance": "Kewangan",
  "grpPurchasing": "Perolehan",
  "grpCrm": "CRM",
  "grpManufacturing": "Pembuatan",
  "grpQuality": "Kualiti",
  "grpAsset": "Aset Tetap",
  "grpAdmin": "Pentadbiran",
  "grpSession": "Sesi",
  "auditFilterAllUsers": "Semua pengguna",
  "auditFilterAllEntities": "Semua jenis rekod",
  "auditColTime": "Masa",
  "auditColUser": "Pengguna",
  "auditColAction": "Tindakan",
  "auditColRecord": "Rekod",
  "auditTitle": "Jejak Audit",
  "auditMeta": "{count} peristiwa · log sistem tidak boleh diubah{truncated}",
  "auditTruncated": " · memaparkan 100 terkini",
  "auditNoEvents": "Belum ada aktiviti direkodkan — tindakan anda akan dilog di sini secara masa nyata.",
  "auditSystem": "Sistem",
  "agentTitle": "Tadbir Urus Ejen",
  "agentSubtitle": "Semak identiti yang diwakilkan, geran dan kelayakan hash sahaja untuk Syarikat aktif.",
  "agentReview": "Semak",
  "agentRotate": "Putar kelayakan",
  "agentPause": "Jeda",
  "agentResume": "Sambung semula",
  "agentDisable": "Lumpuhkan kecemasan",
  "agentRevoke": "Tarik balik",
  "agentGrant": "Tambah geran",
  "agentRevokeGrant": "Tarik balik geran",
  "agentStatus": "Status",
  "agentOwner": "Pengguna pemilik",
  "agentGrants": "Geran",
  "agentCredentials": "Kelayakan",
  "agentEmpty": "Tiada principal Ejen didaftarkan untuk Syarikat ini.",
  "agentApiOnly": "Tadbir urus Ejen tersedia dalam mod API untuk pentadbir yang disahkan.",
  "agentTokenWarning": "Salin token ini sekarang. Ia dipaparkan sekali sahaja dan tidak boleh diambil semula kemudian.",
  "agentReason": "Sebab",
  "agentReasonRequired": "Masukkan sebab untuk tindakan kitar hayat ini.",
  "agentAction": "Tindakan",
  "agentPermission": "Kebenaran",
  "agentFields": "Medan (dipisahkan koma)",
  "agentSaved": "Perubahan kitar hayat Ejen disimpan.",
  "agentError": "Perubahan kitar hayat Ejen gagal.",
  "agentGrantSaved": "Geran Ejen dicipta.",
  "agentGrantError": "Geran Ejen tidak dapat dicipta."
},
    zh:{
  "fieldEmail": "邮箱",
  "emailPlaceholder": "姓名@company.com",
  "fieldRole": "角色",
  "emailRequired": "请输入有效的邮箱地址",
  "roleRequired": "请选择角色",
  "inviteSent": "邀请已发送至 {email}",
  "inviteError": "邀请发送失败",
  "enable": "启用",
  "disable": "停用",
  "you": "您",
  "manageRoles": "管理角色",
  "saveRoles": "保存角色",
  "rolesUpdated": "角色已更新",
  "rolesUpdateError": "无法更新角色",
  "managedRole": "由员工汇报关系自动管理",
  "toggleEnabled": "{email} 已启用",
  "toggleDisabled": "{email} 已停用",
  "toggleError": "无法更新该用户",
  "cannotDisableSelf": "无法停用自己的账户",
  "invitedRow": "邀请待接受",
  "addRole": "新增角色",
  "roleNameLabel": "角色名称",
  "roleNamePlaceholder": "例如:仓库主管",
  "roleNameRequired": "请填写角色名称",
  "roleCreated": "角色「{name}」已创建",
  "roleCreateError": "角色创建失败",
  "permMatrixTitle": "各角色的模块权限。点击单元格切换允许 / 不允许。",
  "permAllowed": "允许",
  "permDenied": "不允许",
  "superadminNote": "超级管理员始终拥有完全权限,不可编辑。",
  "permUpdated": "权限已更新",
  "permUpdateError": "权限更新失败",
  "grpDashboard": "仪表盘",
  "grpInventory": "库存",
  "grpSales": "销售",
  "grpFinance": "财务",
  "grpPurchasing": "采购",
  "grpCrm": "客户关系",
  "grpManufacturing": "生产",
  "grpQuality": "质量",
  "grpAsset": "固定资产",
  "grpAdmin": "管理",
  "grpSession": "会话",
  "auditFilterAllUsers": "所有用户",
  "auditFilterAllEntities": "所有记录类型",
  "auditColTime": "时间",
  "auditColUser": "用户",
  "auditColAction": "操作",
  "auditColRecord": "记录",
  "auditTitle": "审计日志",
  "auditMeta": "{count} 条事件 · 不可篡改的系统日志{truncated}",
  "auditTruncated": " · 显示最近 100 条",
  "auditNoEvents": "暂无活动记录 — 您执行的操作会实时记录在此处。",
  "auditSystem": "系统",
  "agentTitle": "Agent 治理",
  "agentSubtitle": "查看当前公司的委派身份、授权和仅存哈希的凭据。",
  "agentReview": "审核",
  "agentRotate": "轮换凭据",
  "agentPause": "暂停",
  "agentResume": "恢复",
  "agentDisable": "紧急停用",
  "agentRevoke": "撤销",
  "agentGrant": "添加授权",
  "agentRevokeGrant": "撤销授权",
  "agentStatus": "状态",
  "agentOwner": "所有者用户",
  "agentGrants": "授权",
  "agentCredentials": "凭据",
  "agentEmpty": "当前公司尚未注册任何 Agent 主体。",
  "agentApiOnly": "经过身份验证的管理员可在 API 模式下使用 Agent 治理。",
  "agentTokenWarning": "请立即复制此令牌。它只显示一次，之后无法找回。",
  "agentReason": "原因",
  "agentReasonRequired": "请输入此生命周期操作的原因。",
  "agentAction": "操作",
  "agentPermission": "权限",
  "agentFields": "字段（以逗号分隔）",
  "agentSaved": "Agent 生命周期更改已保存。",
  "agentError": "Agent 生命周期更改失败。",
  "agentGrantSaved": "Agent 授权已创建。",
  "agentGrantError": "无法创建 Agent 授权。"
},
    ja:{
  "fieldEmail": "メール",
  "emailPlaceholder": "名前@company.com",
  "fieldRole": "役割",
  "emailRequired": "有効なメールアドレスを入力してください",
  "roleRequired": "役割を選択してください",
  "inviteSent": "{email} に招待を送信しました",
  "inviteError": "招待を送信できませんでした",
  "enable": "有効化",
  "disable": "無効化",
  "you": "あなた",
  "manageRoles": "役割を管理",
  "saveRoles": "役割を保存",
  "rolesUpdated": "役割を更新しました",
  "rolesUpdateError": "役割を更新できませんでした",
  "managedRole": "従業員の直属関係から自動的に管理されます",
  "toggleEnabled": "{email} を有効化しました",
  "toggleDisabled": "{email} を無効化しました",
  "toggleError": "このユーザーを更新できませんでした",
  "cannotDisableSelf": "自分自身のアカウントは無効化できません",
  "invitedRow": "招待は保留中です",
  "addRole": "役割を追加",
  "roleNameLabel": "役割名",
  "roleNamePlaceholder": "例:倉庫リーダー",
  "roleNameRequired": "役割名を入力してください",
  "roleCreated": "役割「{name}」を作成しました",
  "roleCreateError": "役割を作成できませんでした",
  "permMatrixTitle": "役割ごとのモジュール権限。セルをクリックして許可/不許可を切り替えます。",
  "permAllowed": "許可",
  "permDenied": "不許可",
  "superadminNote": "スーパー管理者は常にフルアクセス権を持ち、編集できません。",
  "permUpdated": "権限を更新しました",
  "permUpdateError": "権限を更新できませんでした",
  "grpDashboard": "ダッシュボード",
  "grpInventory": "在庫",
  "grpSales": "販売",
  "grpFinance": "財務",
  "grpPurchasing": "購買",
  "grpCrm": "CRM",
  "grpManufacturing": "製造",
  "grpQuality": "品質",
  "grpAsset": "固定資産",
  "grpAdmin": "管理",
  "grpSession": "セッション",
  "auditFilterAllUsers": "すべてのユーザー",
  "auditFilterAllEntities": "すべての記録種別",
  "auditColTime": "日時",
  "auditColUser": "ユーザー",
  "auditColAction": "操作",
  "auditColRecord": "記録",
  "auditTitle": "監査証跡",
  "auditMeta": "{count} 件のイベント · 改ざん不可のシステムログ{truncated}",
  "auditTruncated": " · 最新100件を表示",
  "auditNoEvents": "まだ活動記録がありません — 実行した操作はここにリアルタイムで記録されます。",
  "auditSystem": "システム",
  "agentTitle": "Agent ガバナンス",
  "agentSubtitle": "アクティブな会社の委任された ID、権限付与、ハッシュのみの認証情報を確認します。",
  "agentReview": "確認",
  "agentRotate": "認証情報をローテーション",
  "agentPause": "一時停止",
  "agentResume": "再開",
  "agentDisable": "緊急無効化",
  "agentRevoke": "失効",
  "agentGrant": "権限付与を追加",
  "agentRevokeGrant": "権限付与を失効",
  "agentStatus": "ステータス",
  "agentOwner": "所有者ユーザー",
  "agentGrants": "権限付与",
  "agentCredentials": "認証情報",
  "agentEmpty": "この会社には Agent プリンシパルが登録されていません。",
  "agentApiOnly": "認証済み管理者は API モードで Agent ガバナンスを利用できます。",
  "agentTokenWarning": "このトークンを今すぐコピーしてください。一度だけ表示され、後から取得できません。",
  "agentReason": "理由",
  "agentReasonRequired": "このライフサイクル操作の理由を入力してください。",
  "agentAction": "操作",
  "agentPermission": "権限",
  "agentFields": "フィールド（カンマ区切り）",
  "agentSaved": "Agent のライフサイクル変更を保存しました。",
  "agentError": "Agent のライフサイクル変更に失敗しました。",
  "agentGrantSaved": "Agent の権限付与を作成しました。",
  "agentGrantError": "Agent の権限付与を作成できませんでした。"
},
    vi:{
  "fieldEmail": "E-mail",
  "emailPlaceholder": "ten@congty.com",
  "fieldRole": "Vai trò",
  "emailRequired": "Vui lòng nhập địa chỉ email hợp lệ",
  "roleRequired": "Vui lòng chọn vai trò",
  "inviteSent": "Đã gửi lời mời đến {email}",
  "inviteError": "Không thể gửi lời mời",
  "enable": "Kích hoạt",
  "disable": "Vô hiệu hóa",
  "you": "bạn",
  "manageRoles": "Quản lý vai trò",
  "saveRoles": "Lưu vai trò",
  "rolesUpdated": "Đã cập nhật vai trò",
  "rolesUpdateError": "Không thể cập nhật vai trò",
  "managedRole": "Được tự động quản lý từ tuyến báo cáo của nhân viên",
  "toggleEnabled": "Đã kích hoạt {email}",
  "toggleDisabled": "Đã vô hiệu hóa {email}",
  "toggleError": "Không thể cập nhật người dùng này",
  "cannotDisableSelf": "Bạn không thể vô hiệu hóa tài khoản của chính mình",
  "invitedRow": "Lời mời đang chờ",
  "addRole": "Thêm vai trò",
  "roleNameLabel": "Tên vai trò",
  "roleNamePlaceholder": "vd: Trưởng kho",
  "roleNameRequired": "Vui lòng nhập tên vai trò",
  "roleCreated": "Đã tạo vai trò \"{name}\"",
  "roleCreateError": "Không thể tạo vai trò",
  "permMatrixTitle": "Quyền truy cập theo mô-đun cho từng vai trò. Nhấp vào ô để chuyển đổi cho phép / không cho phép.",
  "permAllowed": "Cho phép",
  "permDenied": "Không cho phép",
  "superadminNote": "Superadmin luôn có toàn quyền truy cập và không thể chỉnh sửa.",
  "permUpdated": "Đã cập nhật quyền",
  "permUpdateError": "Không thể cập nhật quyền",
  "grpDashboard": "Bảng điều khiển",
  "grpInventory": "Tồn kho",
  "grpSales": "Bán hàng",
  "grpFinance": "Tài chính",
  "grpPurchasing": "Mua hàng",
  "grpCrm": "CRM",
  "grpManufacturing": "Sản xuất",
  "grpQuality": "Chất lượng",
  "grpAsset": "Tài sản cố định",
  "grpAdmin": "Quản trị",
  "grpSession": "Phiên đăng nhập",
  "auditFilterAllUsers": "Tất cả người dùng",
  "auditFilterAllEntities": "Tất cả loại bản ghi",
  "auditColTime": "Thời gian",
  "auditColUser": "Người dùng",
  "auditColAction": "Hành động",
  "auditColRecord": "Bản ghi",
  "auditTitle": "Nhật ký kiểm toán",
  "auditMeta": "{count} sự kiện · nhật ký hệ thống không thể sửa đổi{truncated}",
  "auditTruncated": " · hiển thị 100 gần nhất",
  "auditNoEvents": "Chưa có hoạt động nào được ghi nhận — các hành động của bạn sẽ được ghi lại tại đây theo thời gian thực.",
  "auditSystem": "Hệ thống",
  "agentTitle": "Quản trị tác nhân",
  "agentSubtitle": "Xem danh tính được ủy quyền, quyền cấp và thông tin xác thực chỉ lưu hàm băm cho Công ty hiện tại.",
  "agentReview": "Xem xét",
  "agentRotate": "Xoay vòng thông tin xác thực",
  "agentPause": "Tạm dừng",
  "agentResume": "Tiếp tục",
  "agentDisable": "Vô hiệu hóa khẩn cấp",
  "agentRevoke": "Thu hồi",
  "agentGrant": "Thêm quyền cấp",
  "agentRevokeGrant": "Thu hồi quyền cấp",
  "agentStatus": "Trạng thái",
  "agentOwner": "Người dùng sở hữu",
  "agentGrants": "Quyền cấp",
  "agentCredentials": "Thông tin xác thực",
  "agentEmpty": "Chưa có principal Tác nhân nào được đăng ký cho Công ty này.",
  "agentApiOnly": "Quản trị tác nhân khả dụng ở chế độ API cho quản trị viên đã xác thực.",
  "agentTokenWarning": "Sao chép token này ngay. Token chỉ hiển thị một lần và không thể lấy lại sau đó.",
  "agentReason": "Lý do",
  "agentReasonRequired": "Nhập lý do cho thao tác vòng đời này.",
  "agentAction": "Thao tác",
  "agentPermission": "Quyền",
  "agentFields": "Trường (phân tách bằng dấu phẩy)",
  "agentSaved": "Đã lưu thay đổi vòng đời tác nhân.",
  "agentError": "Không thể lưu thay đổi vòng đời tác nhân.",
  "agentGrantSaved": "Đã tạo quyền cấp cho tác nhân.",
  "agentGrantError": "Không thể tạo quyền cấp cho tác nhân."
},
  };
  const pack=i18nLegacy(packs);
  return key=>pack[key]||packs.en[key]||key;
}

const PERMISSION_GROUPS=[
  {prefix:'dashboard.',key:'grpDashboard'},{prefix:'inventory.',key:'grpInventory'},
  {prefix:'sales.',key:'grpSales'},{prefix:'finance.',key:'grpFinance'},
  {prefix:'purchasing.',key:'grpPurchasing'},{prefix:'crm.',key:'grpCrm'},
  {prefix:'manufacturing.',key:'grpManufacturing'},{prefix:'quality.',key:'grpQuality'},
  {prefix:'asset.',key:'grpAsset'},{prefix:'admin.',key:'grpAdmin'},{prefix:'session.',key:'grpSession'},
];
function permissionGroupKey(permissionKey){
  const hit=PERMISSION_GROUPS.find(g=>permissionKey.indexOf(g.prefix)===0);
  return hit?hit.key:'grpAdmin';
}

/* ---------------- USER MANAGEMENT (listing — module landing) ---------------- */
SCREENS['user-mgmt'] = async function(root){
  const s=adminCopy();
  const [usersResult,rolesResult]=await Promise.all([
    listPage('admin/users'),
    listPage('admin/roles'),
  ]);
  const usersPage=usersResult.data;
  const availableRoles=(rolesResult.data||[]).filter(role=>!role.isSuperadmin);
  const rows=[...usersPage.users, ...usersPage.invitations];
  const roleNames=[...new Set(usersPage.users.flatMap(u=>
    Array.isArray(u.roles)&&u.roles.length?u.roles.map(role=>role.roleName):[u.roleName]).filter(Boolean))];
  const chips=[['all',t('common.all')]].concat(roleNames.map(r=>[r,r]));
  async function render(){
    const active=usersPage.users.filter(u=>u.status==='Active').length;
    const invited=usersPage.invitations.length;
    transactionListPage(root,{
      module:'admin',route:'user-mgmt',title:t('usr.title'),
      rows,rowId:u=>u.kind+'-'+u.id,
      filters:chips,filterFn:(user,role)=>Array.isArray(user.roles)
        ? user.roles.some(grant=>grant.roleName===role)
        : user.roleName===role,
      kpis:[
        {label:t('usr.t.total'),value:usersPage.users.length},
        {label:t('usr.t.active'),value:active},
        {label:t('usr.t.invites'),value:invited,negative:invited>0},
      ],
      primaryAction:{label:t('usr.invite'),icon:'plus',onClick:openInviteModal},
      toolbarActions:[
        {label:t('pal.newEmployee'),icon:'people',onClick:()=>navigate('new-employee')},
        {label:t('usr.roles'),icon:'shield',onClick:()=>navigate('role-permission')},
        {label:t('usr.audit'),icon:'history',onClick:()=>navigate('audit-log')},
      ],
      columns:[
        {label:t('usr.col.user'),render:u=>`<div style="display:flex;align-items:center;gap:11px">${profileAvatar({name:u.fullName||u.email||u.username,src:u.avatarUrl||u.imageUrl||u.photoUrl,size:30})}<div class="cellsub"><b>${esc(u.fullName||u.email||u.username)}</b><small>${esc((u.username?'@'+u.username:'')+(u.email?' · '+u.email:''))}</small></div></div>`},
        {label:t('hr.col.role'),align:'l',render:u=>esc(u.roleName)},
        {label:t('usr.col.lastactive'),align:'l',render:u=>u.lastActiveAt?esc(dateTimeValue(u.lastActiveAt)):'—'},
        {label:t('col.status'),align:'l',render:u=>cap(ts(u.status),userStatusTone(u.status))},
        {label:'',align:'c',render:u=>u.kind==='user'
          ?`<span class="rowact"><button aria-label="${esc(s('manageRoles'))}: ${esc(u.fullName||u.email||u.username)}" data-tip="${esc(s('manageRoles'))}" data-act="roles" data-id="${u.id}">${ic('shield')}</button>${u.email!==(DB.user&&DB.user.email)
            ?`<button aria-label="${esc(u.status==='Active'?s('disable'):s('enable'))}: ${esc(u.fullName||u.email||u.username)}" data-tip="${esc(u.status==='Active'?s('disable'):s('enable'))}" data-act="toggle" data-id="${u.id}" data-active="${u.status==='Active'}">${ic(u.status==='Active'?'x':'check')}</button>`
            :`<button aria-label="${esc(s('you'))}: ${esc(u.fullName||u.email||u.username)}" data-tip="${esc(s('you'))}" disabled>${ic('user')}</button>`}</span>`
          :''},
      ],
      rowAction:null,
      empty:{icon:'people',title:'No users'},
      afterRender:({root:pageRoot})=>{
        pageRoot.querySelectorAll('[data-act="toggle"]').forEach(b=>b.addEventListener('click',async e=>{
          e.stopPropagation();
          const userId=Number(b.dataset.id);
          const wasActive=b.dataset.active==='true';
          const row=usersPage.users.find(u=>u.id===userId);
          b.disabled=true;
          try{
            await window.ErpSystemData.action('admin/users',userId,'toggle-active',{isActive:!wasActive});
            toast(s(wasActive?'toggleDisabled':'toggleEnabled').replace('{email}',row?row.email:''),'ok');
            const refreshed=(await listPage('admin/users')).data;
            usersPage.users=refreshed.users; usersPage.invitations=refreshed.invitations;
            rows.length=0; rows.push(...usersPage.users,...usersPage.invitations);
            await render();
          }catch(error){
            b.disabled=false;
            toast(error&&error.message?error.message:s('toggleError'),'danger');
          }
        }));
        pageRoot.querySelectorAll('[data-act="roles"]').forEach(b=>b.addEventListener('click',async e=>{
          e.stopPropagation();
          const user=usersPage.users.find(row=>row.id===Number(b.dataset.id));
          if(user) await openUserRolesModal(user);
        }));
      },
    });
  }
  async function openUserRolesModal(user){
    const roles=(await listPage('admin/roles')).data;
    const selected=new Set((user.roles||[]).map(grant=>Number(grant.roleId)));
    const managed=new Set((user.roles||[])
      .filter(grant=>grant.managedBySystem)
      .map(grant=>Number(grant.roleId)));
    appModal({
      icon:'shield',
      title:s('manageRoles'),
      body:`<div class="panel-body" style="display:grid;gap:10px">${roles.map(role=>{
        const roleId=Number(role.roleId);
        const isManaged=managed.has(roleId);
        return `<label style="display:flex;align-items:center;gap:9px"><input type="checkbox" data-role-id="${role.roleId}" ${selected.has(roleId)?'checked':''} ${isManaged?'disabled':''}> <span>${esc(role.name)}</span>${isManaged?`<small class="muted" title="${esc(s('managedRole'))}">${ic('link')} ${esc(s('managedRole'))}</small>`:''}</label>`;
      }).join('')}</div>`,
      actions:`${btn(t('common.cancel'),{cls:'soft',attrs:'onclick="closeModal()"'})}${btn(s('saveRoles'),{icon:'check',cls:'primary',attrs:'data-save="1"'})}`,
    });
    const saveBtn=$('#modalEl').querySelector('[data-save]');
    saveBtn.addEventListener('click',async()=>{
      const roleIds=[...$('#modalEl').querySelectorAll('[data-role-id]:checked')].map(input=>Number(input.dataset.roleId));
      if(!roleIds.length){ toast(s('roleRequired'),'danger'); return; }
      saveBtn.disabled=true;
      try{
        await window.ErpSystemData.action('admin/users',user.id,'set-roles',{roleIds});
        closeModal();
        toast(s('rolesUpdated'),'ok');
        const refreshed=(await listPage('admin/users')).data;
        usersPage.users=refreshed.users; usersPage.invitations=refreshed.invitations;
        rows.length=0; rows.push(...usersPage.users,...usersPage.invitations);
        await render();
      }catch(error){
        saveBtn.disabled=false;
        toast(error&&error.message?error.message:s('rolesUpdateError'),'danger');
      }
    });
  }
  function openInviteModal(){
    appModal({
      icon: 'people',
      title: t('usr.invite'),
      body: `<div class="set-grid">
        <div class="fld"><span>${esc(s('fieldEmail'))} <span class="req">*</span></span><input id="uiEmail" type="email" placeholder="${esc(s('emailPlaceholder'))}"></div>
        <div class="fld"><span>${esc(s('fieldRole'))} <span class="req">*</span></span><select id="uiRole">${usersPage.users.length?'':''}${roleOptions()}</select></div>
      </div>`,
      actions: `${btn(t('common.cancel'),{cls:'soft',attrs:'onclick="closeModal()"'})}${btn(t('usr.m.send'),{icon:'send',cls:'primary',attrs:'data-save="1"'})}`,
    });
    const saveBtn=$('#modalEl').querySelector('[data-save]');
    saveBtn.addEventListener('click',async()=>{
      const email=$('#uiEmail').value.trim();
      const roleId=Number($('#uiRole').value);
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ toast(s('emailRequired'),'danger'); return; }
      if(!requireField(roleId, s('roleRequired'))) return;
      saveBtn.disabled=true;
      try{
        await window.ErpSystemData.create('admin/invitations',{email,roleId});
        closeModal();
        toast(s('inviteSent').replace('{email}',email),'ok');
        const refreshed=(await listPage('admin/users')).data;
        usersPage.users=refreshed.users; usersPage.invitations=refreshed.invitations;
        rows.length=0; rows.push(...usersPage.users,...usersPage.invitations);
        await render();
      }catch(error){
        saveBtn.disabled=false;
        toast(error&&error.message?error.message:s('inviteError'),'danger');
      }
    });
  }
  function roleOptions(){
    return availableRoles.map(role=>`<option value="${role.roleId}">${esc(role.name)}</option>`).join('');
  }
  await render();
};

/* ---------------- AGENT GOVERNANCE (review and lifecycle controls) ---------------- */
SCREENS['agent-mgmt'] = async function(root){
  const s=adminCopy();
  const adapter=window.ErpSystemData;
  if(!adapter||adapter.mode!=='api'){
    root.innerHTML=modulePage({
      module:'admin',route:'agent-mgmt',title:s('agentTitle'),sub:s('agentApiOnly'),
      body:statePanel({icon:'shield',title:s('agentApiOnly')}),
    });
    return;
  }
  let agents=[];
  async function reload(){ agents=(await listPage('admin/agents',{limit:100})).data||[]; render(); }
  function statusTone(status){ return {active:'ok',paused:'warn',disabled:'danger',revoked:'danger'}[status]||'neutral'; }
  function actionButton(agent,action,label,icon,cls){
    return `<button class="btn ${cls||'plain'} sm" data-agent-action="${esc(action)}" data-agent-id="${agent.id}" type="button">${ic(icon||'shield')}<span>${esc(label)}</span></button>`;
  }
  function render(){
    const rows=agents.map(agent=>{
      const grants=Array.isArray(agent.grants)?agent.grants:[];
      const credentials=Array.isArray(agent.credentials)?agent.credentials:[];
      const grantRows=grants.length?grants.map(grant=>`<div class="callout ${grant.status==='active'?'info':'neutral'}" style="margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="mono">${esc(grant.actionName)}</span><span>${esc(grant.permissionKey)}</span><span>${cap(grant.status,grant.status==='active'?'ok':'neutral')}</span><small>${esc((grant.fieldAllowlist||[]).join(', '))}</small>${grant.status==='active'?actionButton(agent,'revoke-grant-'+grant.id,s('agentRevokeGrant'),'x','plain'):''}</div>`).join(''):'<small style="color:var(--muted)">No grants</small>';
      const credentialRows=credentials.length?credentials.map(credential=>`<span class="badge ${credential.status==='active'?'ok':'neutral'}" style="margin-right:5px">${esc(credential.tokenHint)} · ${esc(credential.status)}</span>`).join(''):'<small style="color:var(--muted)">No credentials</small>';
      const primaryActions=agent.status==='active'
        ?`${actionButton(agent,'pause',s('agentPause'),'pause','soft')}${actionButton(agent,'disable',s('agentDisable'),'x','soft')}${actionButton(agent,'revoke',s('agentRevoke'),'trash','plain')}`
        :agent.status==='paused'
          ?`${actionButton(agent,'resume',s('agentResume'),'check','soft')}${actionButton(agent,'disable',s('agentDisable'),'x','soft')}${actionButton(agent,'revoke',s('agentRevoke'),'trash','plain')}`
          :agent.status==='disabled'
            ?`${actionButton(agent,'resume',s('agentResume'),'check','soft')}${actionButton(agent,'revoke',s('agentRevoke'),'trash','plain')}`:'';
      const rotate=agent.status!=='revoked'?actionButton(agent,'rotate-credential',s('agentRotate'),'key','soft'):'';
      return `<tr><td class="l"><b>${esc(agent.displayName)}</b><small class="mono">${esc(agent.principalKey)} · #${agent.id}</small></td><td class="l mono">${esc(String(agent.ownerUserId))}</td><td class="l">${cap(agent.status,statusTone(agent.status))}<small>v${agent.version}</small></td><td class="l"><details><summary>${grants.length} ${esc(s('agentGrants'))} · ${credentials.length} ${esc(s('agentCredentials'))}</summary><div style="min-width:300px;padding:8px 0">${grantRows}<div style="margin-top:8px">${credentialRows}</div></div></details></td><td class="l"><div style="display:flex;gap:6px;flex-wrap:wrap">${actionButton(agent,'add-grant',s('agentGrant'),'plus','soft')}${rotate}${primaryActions}</div></td></tr>`;
    }).join('');
    root.innerHTML=modulePage({
      module:'admin',route:'agent-mgmt',title:s('agentTitle'),count:agents.length,
      sub:s('agentSubtitle'),
      body:`<div class="panel" style="margin:0 24px 24px"><div class="panel-h"><h3>${esc(s('agentReview'))}</h3><span class="muted">${agents.length} principal${agents.length===1?'':'s'}</span></div><div class="tablewrap"><table class="lines"><thead><tr><th class="l">Agent</th><th class="l">${esc(s('agentOwner'))}</th><th class="l">${esc(s('agentStatus'))}</th><th class="l">${esc(s('agentGrants'))} / ${esc(s('agentCredentials'))}</th><th class="l">Actions</th></tr></thead><tbody>${rows||`<tr><td colspan="5" class="l">${esc(s('agentEmpty'))}</td></tr>`}</tbody></table></div></div>`,
    });
    root.querySelectorAll('[data-agent-action]').forEach(button=>button.addEventListener('click',()=>handleAction(Number(button.dataset.agentId),button.dataset.agentAction||'')));
  }
  function agentById(id){ return agents.find(agent=>Number(agent.id)===id); }
  function openReason(agent,action,submit){
    const requiresReason=['pause','disable','revoke','revoke-grant'].some(name=>action.indexOf(name)===0);
    appModal({icon:'shield',title:action==='revoke-grant'?s('agentRevokeGrant'):action.replace(/-/g,' '),body:`<div class="fld"><span>${esc(s('agentReason'))}${requiresReason?' <span class="req">*</span>':''}</span><textarea id="agentLifecycleReason" rows="3" maxlength="500" placeholder="${esc(s('agentReasonRequired'))}"></textarea></div>`,actions:`${btn(t('common.cancel'),{cls:'soft',attrs:'onclick="closeModal()"'})}${btn(s('agentReview'),{icon:'check',cls:'primary',attrs:'data-agent-confirm="1"'})}`});
    $('#modalEl').querySelector('[data-agent-confirm="1"]').addEventListener('click',async()=>{
      const reason=$('#agentLifecycleReason').value.trim();
      if(requiresReason&&!reason){ toast(s('agentReasonRequired'),'danger'); return; }
      const confirmButton=$('#modalEl').querySelector('[data-agent-confirm="1"]'); confirmButton.disabled=true;
      try{ await submit(reason); closeModal(); toast(s('agentSaved'),'ok'); await reload(); }
      catch(error){ confirmButton.disabled=false; toast(error&&error.message?error.message:s('agentError'),'danger'); }
    });
  }
  async function openGrant(agent){
    const pomelo=productFeedbackEnabled();
    const grantPresets={
      'receipt.search':{permission:'expenses.company_receipts.read_company',resource:'expenses/company_receipts',scope:'company',targetType:'none',targetId:'',fields:'id,merchant'},
      'product_case.submit':{permission:'product.cases.submit',resource:'product/cases',scope:'company',targetType:'none',targetId:'',fields:pomelo?'kind,subject,body':'id,caseType,title,description,routeKey,referenceId,status,version,createdAt'},
      'product_case.read_own':{permission:'product.cases.read_own',resource:'product/cases',scope:'self',targetType:'employee',targetId:String(agent.ownerUserId),fields:pomelo?'id,kind,subject,source,ticketId,ticketNumber,ticketUrl,status,createdAt':'id,caseType,title,description,routeKey,referenceId,status,resolution,resolutionCode,releaseRevision,verifiedAt,version,createdAt,updatedAt,events,evidence'},
      'product_case.append_evidence':{permission:'product.cases.evidence_append',resource:'product/cases',scope:'company',targetType:'none',targetId:'',fields:'id,kind,summary,contentDigest,createdAt'},
    };
    appModal({icon:'plus',title:s('agentGrant'),body:`<div class="set-grid"><div class="fld"><span>${esc(s('agentAction'))}</span><select id="agentGrantAction"><option value="receipt.search">receipt.search</option><option value="product_case.submit">product_case.submit</option><option value="product_case.read_own">product_case.read_own</option>${pomelo?'':'<option value="product_case.append_evidence">product_case.append_evidence</option>'}</select></div><div class="fld"><span>${esc(s('agentPermission'))}</span><input id="agentGrantPermission" readonly value="expenses.company_receipts.read_company"></div><div class="fld"><span>${esc(s('agentFields'))}</span><input id="agentGrantFields" value="id,merchant" maxlength="500"></div></div>`,actions:`${btn(t('common.cancel'),{cls:'soft',attrs:'onclick="closeModal()"'})}${btn(s('agentGrant'),{icon:'check',cls:'primary',attrs:'data-agent-grant-confirm="1"'})}`});
    $('#agentGrantAction').addEventListener('change',()=>{
      const preset=grantPresets[$('#agentGrantAction').value];
      $('#agentGrantPermission').value=preset.permission;
      $('#agentGrantFields').value=preset.fields;
    });
    $('#modalEl').querySelector('[data-agent-grant-confirm="1"]').addEventListener('click',async()=>{
      const save=$('#modalEl').querySelector('[data-agent-grant-confirm="1"]'); save.disabled=true;
      try{ const preset=grantPresets[$('#agentGrantAction').value]; await adapter.create('admin/agents/'+agent.id+'/grants',{actionName:$('#agentGrantAction').value,permissionKey:preset.permission,resourceKey:preset.resource,scope:preset.scope,targetType:preset.targetType,targetId:preset.targetId,fieldAllowlist:$('#agentGrantFields').value.split(',').map(value=>value.trim()).filter(Boolean)}); closeModal(); toast(s('agentGrantSaved'),'ok'); await reload(); }
      catch(error){ save.disabled=false; toast(error&&error.message?error.message:s('agentGrantError'),'danger'); }
    });
  }
  async function rotate(agent){
    const response=await adapter.action('admin/agents',agent.id,'rotate-credential',{expectedVersion:agent.version});
    await reload();
    const token=response.data&&response.data.token||'';
    appModal({icon:'key',title:s('agentRotate'),body:`<div class="callout warn">${esc(s('agentTokenWarning'))}</div><div class="fld" style="margin-top:12px"><textarea rows="4" readonly aria-label="Agent credential token">${esc(token)}</textarea></div>`,actions:btn(t('common.close'),{cls:'primary',attrs:'onclick="closeModal()"'})});
  }
  async function handleAction(id,action){
    const agent=agentById(id); if(!agent) return;
    if(action==='add-grant'){ await openGrant(agent); return; }
    if(action==='rotate-credential'){ try{ await rotate(agent); }catch(error){ toast(error&&error.message?error.message:s('agentError'),'danger'); } return; }
    if(action.indexOf('revoke-grant-')===0){
      const grantId=Number(action.slice('revoke-grant-'.length));
      const grant=(agent.grants||[]).find(row=>Number(row.id)===grantId); if(!grant) return;
      openReason(agent,action,reason=>adapter.action('admin/agents/'+agent.id+'/grants',grant.id,'revoke',{expectedVersion:grant.version,reason})); return;
    }
    openReason(agent,action,reason=>adapter.action('admin/agents',agent.id,action,{expectedVersion:agent.version,reason}));
  }
  try{ await reload(); }catch(error){
    root.innerHTML=modulePage({
      module:'admin',route:'agent-mgmt',title:s('agentTitle'),sub:s('agentSubtitle'),
      body:statePanel({icon:'warn',title:error&&error.message?error.message:s('agentError')}),
    });
  }
};

/* ---------------- PRODUCT FEEDBACK AND TICKETS ---------------- */
SCREENS['product-cases'] = async function(root){
  const adapter=window.ErpSystemData;
  const packs={
    en:{title:'Product cases',subtitle:'Feedback and support tickets submitted by ERP Agents.',apiOnly:'Product cases are available in API mode.',all:'All',feedback:'Feedback',ticket:'Ticket',submitted:'Submitted',triaged:'Triaged',in_progress:'In progress',resolved:'Resolved',closed:'Closed',type:'Type',status:'Status',empty:'No product cases match these filters.',loadMore:'Load more',details:'Details',history:'History',reference:'Reference',route:'Route',resolution:'Resolution',transition:'Update status',save:'Save status',reason:'Resolution or reason',reasonRequired:'Enter a resolution to resolve or close a case.',stale:'The case changed. Reload it and try again.',error:'Product cases could not be loaded.'},
    ms:{title:'Kes produk',subtitle:'Maklum balas dan tiket sokongan yang dihantar oleh Ejen ERP.',apiOnly:'Kes produk tersedia dalam mod API.',all:'Semua',feedback:'Maklum balas',ticket:'Tiket',submitted:'Dihantar',triaged:'Disaring',in_progress:'Dalam proses',resolved:'Diselesaikan',closed:'Ditutup',type:'Jenis',status:'Status',empty:'Tiada kes produk yang sepadan.',loadMore:'Muat lagi',details:'Butiran',history:'Sejarah',reference:'Rujukan',route:'Laluan',resolution:'Penyelesaian',transition:'Kemas kini status',save:'Simpan status',reason:'Penyelesaian atau sebab',reasonRequired:'Masukkan penyelesaian untuk menyelesaikan atau menutup kes.',stale:'Kes telah berubah. Muat semula dan cuba lagi.',error:'Kes produk tidak dapat dimuatkan.'},
    zh:{title:'产品工单',subtitle:'ERP Agent 提交的反馈与支持工单。',apiOnly:'产品工单仅在 API 模式可用。',all:'全部',feedback:'反馈',ticket:'工单',submitted:'已提交',triaged:'已分类',in_progress:'处理中',resolved:'已解决',closed:'已关闭',type:'类型',status:'状态',empty:'没有符合条件的产品工单。',loadMore:'加载更多',details:'详情',history:'历史',reference:'参考编号',route:'页面',resolution:'处理结果',transition:'更新状态',save:'保存状态',reason:'处理结果或原因',reasonRequired:'解决或关闭工单时须填写处理结果。',stale:'工单已变更，请刷新后重试。',error:'无法加载产品工单。'},
    ja:{title:'製品ケース',subtitle:'ERP エージェントからのフィードバックとサポートチケット。',apiOnly:'製品ケースは API モードで利用できます。',all:'すべて',feedback:'フィードバック',ticket:'チケット',submitted:'提出済み',triaged:'分類済み',in_progress:'対応中',resolved:'解決済み',closed:'終了',type:'種類',status:'状態',empty:'該当する製品ケースはありません。',loadMore:'さらに表示',details:'詳細',history:'履歴',reference:'参照',route:'画面',resolution:'解決内容',transition:'状態を更新',save:'状態を保存',reason:'解決内容または理由',reasonRequired:'解決または終了するには内容を入力してください。',stale:'ケースが変更されました。再読み込みしてください。',error:'製品ケースを読み込めませんでした。'},
    vi:{title:'Vụ việc sản phẩm',subtitle:'Phản hồi và phiếu hỗ trợ do Tác nhân ERP gửi.',apiOnly:'Vụ việc sản phẩm chỉ có trong chế độ API.',all:'Tất cả',feedback:'Phản hồi',ticket:'Phiếu',submitted:'Đã gửi',triaged:'Đã phân loại',in_progress:'Đang xử lý',resolved:'Đã giải quyết',closed:'Đã đóng',type:'Loại',status:'Trạng thái',empty:'Không có vụ việc phù hợp.',loadMore:'Tải thêm',details:'Chi tiết',history:'Lịch sử',reference:'Tham chiếu',route:'Trang',resolution:'Kết quả',transition:'Cập nhật trạng thái',save:'Lưu trạng thái',reason:'Kết quả hoặc lý do',reasonRequired:'Nhập kết quả trước khi giải quyết hoặc đóng.',stale:'Vụ việc đã thay đổi. Vui lòng tải lại.',error:'Không thể tải vụ việc sản phẩm.'},
  };
  const copy=i18nLegacy(packs);
  const s=key=>copy[key]||packs.en[key]||key;
  const workflowCopy={
    en:{needs_info:'Needs information',accepted:'Accepted',released:'Released',verified:'Verified',category:'Category',defect:'Defect',usability:'Usability',improvement:'Improvement',assignee:'Assignee user ID (optional)',triage:'Save triage',task:'Engineering task key',linkTask:'Link task',evidence:'Reproduction evidence',addEvidence:'Add evidence',release:'Record verified release',releaseWarning:'This checks the public deployment before recording a release.',verification:'Post-release observation',passed:'Passed',failed:'Failed',verify:'Record independent verification',closureCode:'Closure reason',fixed:'Fixed',duplicate:'Duplicate',not_reproducible:'Not reproducible',declined:'Declined',answered:'Answered',duplicateId:'Original case ID',outcome:'Outcome',emptyValue:'Not set',commandSaved:'Case updated.',historyNote:'Audit history',evidenceHistory:'Evidence history'},
    ms:{needs_info:'Perlu maklumat',accepted:'Diterima',released:'Dikeluarkan',verified:'Disahkan',category:'Kategori',defect:'Kecacatan',usability:'Kebolehgunaan',improvement:'Penambahbaikan',assignee:'ID pengguna penanggungjawab (pilihan)',triage:'Simpan saringan',task:'Kunci tugas kejuruteraan',linkTask:'Pautkan tugas',evidence:'Bukti penghasilan semula',addEvidence:'Tambah bukti',release:'Rekod keluaran disahkan',releaseWarning:'Deployment awam disemak sebelum keluaran direkodkan.',verification:'Pemerhatian selepas keluaran',passed:'Lulus',failed:'Gagal',verify:'Rekod pengesahan bebas',closureCode:'Sebab penutupan',fixed:'Dibaiki',duplicate:'Pendua',not_reproducible:'Tidak dapat dihasilkan semula',declined:'Ditolak',answered:'Dijawab',duplicateId:'ID kes asal',outcome:'Hasil',emptyValue:'Belum ditetapkan',commandSaved:'Kes dikemas kini.',historyNote:'Sejarah audit',evidenceHistory:'Sejarah bukti'},
    zh:{needs_info:'待补充信息',accepted:'已接受',released:'已发布',verified:'已验证',category:'分类',defect:'缺陷',usability:'易用性',improvement:'改进建议',assignee:'负责人用户 ID（选填）',triage:'保存分类',task:'工程任务编号',linkTask:'关联任务',evidence:'复现证据',addEvidence:'添加证据',release:'登记已验证发布',releaseWarning:'登记发布前会核验公开部署。',verification:'发布后验证记录',passed:'通过',failed:'未通过',verify:'登记独立验证',closureCode:'结案原因',fixed:'已修复',duplicate:'重复',not_reproducible:'无法复现',declined:'不采纳',answered:'已答复',duplicateId:'原工单 ID',outcome:'结果',emptyValue:'未填写',commandSaved:'工单已更新。',historyNote:'审计历史',evidenceHistory:'证据历史'},
    ja:{needs_info:'追加情報が必要',accepted:'受理済み',released:'公開済み',verified:'検証済み',category:'分類',defect:'不具合',usability:'使いやすさ',improvement:'改善提案',assignee:'担当ユーザー ID（任意）',triage:'分類を保存',task:'開発タスクキー',linkTask:'タスクを関連付け',evidence:'再現証拠',addEvidence:'証拠を追加',release:'検証済み公開を記録',releaseWarning:'記録前に公開環境を確認します。',verification:'公開後の確認結果',passed:'合格',failed:'不合格',verify:'独立検証を記録',closureCode:'終了理由',fixed:'修正済み',duplicate:'重複',not_reproducible:'再現不可',declined:'不採用',answered:'回答済み',duplicateId:'元のケース ID',outcome:'結果',emptyValue:'未設定',commandSaved:'ケースを更新しました。',historyNote:'監査履歴',evidenceHistory:'証拠履歴'},
    vi:{needs_info:'Cần thêm thông tin',accepted:'Đã chấp nhận',released:'Đã phát hành',verified:'Đã xác minh',category:'Phân loại',defect:'Lỗi',usability:'Khả năng sử dụng',improvement:'Đề xuất cải tiến',assignee:'ID người phụ trách (tùy chọn)',triage:'Lưu phân loại',task:'Mã công việc kỹ thuật',linkTask:'Liên kết công việc',evidence:'Bằng chứng tái hiện',addEvidence:'Thêm bằng chứng',release:'Ghi nhận bản phát hành đã xác minh',releaseWarning:'Bản triển khai công khai được kiểm tra trước khi ghi nhận.',verification:'Quan sát sau phát hành',passed:'Đạt',failed:'Không đạt',verify:'Ghi nhận xác minh độc lập',closureCode:'Lý do đóng',fixed:'Đã sửa',duplicate:'Trùng lặp',not_reproducible:'Không tái hiện được',declined:'Từ chối',answered:'Đã trả lời',duplicateId:'ID vụ việc gốc',outcome:'Kết quả',emptyValue:'Chưa đặt',commandSaved:'Đã cập nhật vụ việc.',historyNote:'Lịch sử kiểm toán',evidenceHistory:'Lịch sử bằng chứng'},
  };
  const w=key=>(workflowCopy[typeof window.getLang==='function'?window.getLang():'en']||workflowCopy.en)[key]||workflowCopy.en[key]||s(key);
  const closeDetails={en:'Close details',ms:'Tutup butiran',zh:'关闭详情',ja:'詳細を閉じる',vi:'Đóng chi tiết'}[typeof window.getLang==='function'?window.getLang():'en']||'Close details';
  if(!adapter||adapter.mode!=='api'||typeof adapter.productCases!=='function'){
    root.innerHTML=modulePage({module:'admin',route:'product-cases',title:s('title'),body:statePanel({icon:'list',title:s('apiOnly')})});
    return;
  }
  let rows=[];
  let selected=null;
  let nextCursor=null;
  let canManage=false;
  let canRelease=false;
  let canVerify=false;
  let typeFilter='';
  let statusFilter='';
  const transitions={submitted:['triaged','needs_info','closed'],triaged:['accepted','needs_info','in_progress','closed'],needs_info:['triaged','closed'],accepted:['in_progress','closed'],in_progress:['resolved','triaged'],resolved:['in_progress'],released:[],verified:['closed'],closed:['triaged']};
  function detailPanel(){
    if(!selected) return '';
    const item=selected;
    const statuses=transitions[item.status]||[];
    const workflow=['triaged','accepted','in_progress','resolved'].includes(item.status);
    const triage=['submitted','triaged','needs_info','accepted'].includes(item.status);
    const closureCodes=item.status==='verified'?['fixed']:['duplicate','not_reproducible','declined','answered'];
    const field=(id,label,value,max)=>`<label class="fld"><span>${esc(label)}</span><input id="${id}" value="${esc(value||'')}" maxlength="${max}"></label>`;
    const actions=`${canManage&&triage?`<div class="set-grid"><label class="fld"><span>${esc(w('category'))}</span><select id="productCaseCategory">${['defect','usability','improvement'].map(value=>`<option value="${value}" ${item.category===value?'selected':''}>${esc(w(value))}</option>`).join('')}</select></label>${field('productCaseAssignee',w('assignee'),item.assignedUserId,20)}</div><button class="btn soft" type="button" data-case-command="triage">${esc(w('triage'))}</button>`:''}
      ${canManage&&workflow?`<div class="set-grid">${field('productCaseTask',w('task'),item.taskReference,160)}</div><button class="btn soft" type="button" data-case-command="task">${esc(w('linkTask'))}</button><label class="fld"><span>${esc(w('evidence'))}</span><textarea id="productCaseEvidence" maxlength="1000" rows="3"></textarea></label><button class="btn soft" type="button" data-case-command="evidence">${esc(w('addEvidence'))}</button>`:''}
      ${canRelease&&item.status==='resolved'?`<p class="muted">${esc(w('releaseWarning'))}</p><button class="btn primary" type="button" data-case-command="release">${esc(w('release'))}</button>`:''}
      ${canVerify&&item.status==='released'?`<label class="fld"><span>${esc(w('verification'))}</span><textarea id="productCaseVerification" maxlength="1000" rows="3"></textarea></label><div class="set-grid"><label class="fld"><span>${esc(s('status'))}</span><select id="productCaseVerificationResult"><option value="passed">${esc(w('passed'))}</option><option value="failed">${esc(w('failed'))}</option></select></label></div><button class="btn primary" type="button" data-case-command="verify">${esc(w('verify'))}</button>`:''}
      ${canManage&&statuses.length?`<div class="set-grid"><label class="fld"><span>${esc(s('transition'))}</span><select id="productCaseNextStatus">${statuses.map(value=>`<option value="${value}">${esc(w(value))}</option>`).join('')}</select></label><label class="fld"><span>${esc(s('reason'))}</span><textarea id="productCaseResolution" maxlength="1000" rows="3"></textarea></label><label class="fld"><span>${esc(w('closureCode'))}</span><select id="productCaseClosureCode"><option value="">${esc(w('emptyValue'))}</option>${closureCodes.map(value=>`<option value="${value}">${esc(w(value))}</option>`).join('')}</select></label>${field('productCaseDuplicateId',w('duplicateId'),'',20)}</div><button class="btn primary" type="button" data-case-command="transition">${esc(s('save'))}</button>`:''}`;
    return `<section class="panel" style="margin:16px 24px;padding:20px;display:grid;gap:8px" aria-label="${esc(s('details'))}"><h3 style="margin:0">#${item.id} · ${esc(item.title)}</h3><p style="margin:0;white-space:pre-wrap;overflow-wrap:anywhere">${esc(item.description)}</p><p style="margin:0">${esc(s('status'))}: ${esc(w(item.status))} · v${item.version}</p>${item.routeKey?`<p style="margin:0">${esc(s('route'))}: ${esc(item.routeKey)}</p>`:''}${item.referenceId?`<p style="margin:0">${esc(s('reference'))}: ${esc(item.referenceId)}</p>`:''}<p style="margin:0">${esc(w('category'))}: ${esc(item.category?w(item.category):w('emptyValue'))}</p><p style="margin:0">${esc(w('task'))}: ${esc(item.taskReference||w('emptyValue'))}</p><p style="margin:0">${esc(w('release'))}: ${esc(item.releaseRevision||w('emptyValue'))}</p>${item.resolution?`<p style="margin:0">${esc(w('outcome'))}: ${esc(item.resolution)}${item.resolutionCode?' · '+esc(w(item.resolutionCode)):''}</p>`:''}${actions}<h4 style="margin:0">${esc(w('evidenceHistory'))}</h4><ol>${(item.evidence||[]).map(entry=>`<li>${esc(entry.kind)} · ${esc(entry.summary)} · ${esc(new Date(entry.createdAt).toLocaleString())}</li>`).join('')}</ol><h4 style="margin:0">${esc(w('historyNote'))}</h4><ol>${(item.events||[]).map(event=>`<li>${esc(event.eventType)} · ${esc(w(event.toStatus))} · ${esc(new Date(event.occurredAt).toLocaleString())}</li>`).join('')}</ol></section>`;
  }
  function render(){
    const filters=`<div class="set-grid" style="padding:0 24px 16px"><label class="fld"><span>${esc(s('type'))}</span><select id="productCaseType"><option value="">${esc(s('all'))}</option><option value="feedback" ${typeFilter==='feedback'?'selected':''}>${esc(s('feedback'))}</option><option value="ticket" ${typeFilter==='ticket'?'selected':''}>${esc(s('ticket'))}</option></select></label><label class="fld"><span>${esc(s('status'))}</span><select id="productCaseStatus"><option value="">${esc(s('all'))}</option>${['submitted','triaged','needs_info','accepted','in_progress','resolved','released','verified','closed'].map(value=>`<option value="${value}" ${statusFilter===value?'selected':''}>${esc(w(value))}</option>`).join('')}</select></label></div>`;
    const cards=rows.map(row=>`<article class="panel" style="margin:0 0 10px;padding:16px"><div style="display:flex;justify-content:space-between;gap:12px;align-items:start;flex-wrap:wrap"><div><strong>#${row.id} · ${esc(row.title)}</strong><div class="muted">${esc(s(row.caseType))} · ${esc(w(row.status))}</div></div><button class="btn soft sm" type="button" data-case-id="${row.id}">${esc(s('details'))}</button></div><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(row.description)}</p></article>`).join('');
    const detail=detailPanel();
    root.innerHTML=modulePage({module:'admin',route:'product-cases',title:s('title'),sub:s('subtitle'),count:rows.length,body:`${filters}${selected?`<div style="padding:0 24px;text-align:right"><button class="btn soft sm" type="button" id="productCaseClose">${esc(closeDetails)}</button></div>`:''}${detail}<div style="padding:0 24px 24px">${cards||`<div class="panel" style="padding:20px">${esc(s('empty'))}</div>`}${nextCursor?`<button class="btn soft" id="productCaseLoadMore" type="button">${esc(s('loadMore'))}</button>`:''}</div>`});
    root.querySelector('#productCaseType').addEventListener('change',event=>{typeFilter=event.target.value;selected=null;reload();});
    root.querySelector('#productCaseStatus').addEventListener('change',event=>{statusFilter=event.target.value;selected=null;reload();});
    root.querySelector('#productCaseClose')?.addEventListener('click',()=>{const previousId=selected.id;selected=null;render();root.querySelector(`[data-case-id="${previousId}"]`)?.focus();});
    root.querySelectorAll('[data-case-id]').forEach(button=>button.addEventListener('click',async()=>{
      try{selected=(await adapter.productCase(button.dataset.caseId)).data; render(); root.querySelector('section[aria-label="'+s('details')+'"]')?.scrollIntoView({block:'nearest'});}
      catch(error){toast(error&&error.message||s('error'),'danger');}
    }));
    root.querySelector('#productCaseLoadMore')?.addEventListener('click',()=>reload(true));
    root.querySelectorAll('[data-case-command]').forEach(button=>button.addEventListener('click',async event=>{
      const button=event.currentTarget;
      const command=button.dataset.caseCommand;
      const value=id=>root.querySelector('#'+id)?.value.trim()||'';
      const version=selected.version;
      let run;
      if(command==='triage') run=()=>adapter.triageProductCase(selected.id,{expectedVersion:version,category:value('productCaseCategory'),assignedUserId:value('productCaseAssignee')||null});
      if(command==='task') run=()=>adapter.linkProductCaseTask(selected.id,{expectedVersion:version,taskReference:value('productCaseTask')});
      if(command==='evidence') run=()=>adapter.appendProductCaseEvidence(selected.id,{expectedVersion:version,summary:value('productCaseEvidence')});
      if(command==='release') run=()=>adapter.releaseProductCase(selected.id,{expectedVersion:version});
      if(command==='verify') run=()=>adapter.verifyProductCaseRelease(selected.id,{expectedVersion:version,result:value('productCaseVerificationResult'),observation:value('productCaseVerification')});
      if(command==='transition'){
        const status=value('productCaseNextStatus');
        const resolution=value('productCaseResolution');
        if(['resolved','closed','needs_info'].includes(status)&&!resolution){toast(s('reasonRequired'),'danger');return;}
        run=()=>adapter.transitionProductCase(selected.id,{status,expectedVersion:version,resolution:resolution||null,...(status==='closed'?{resolutionCode:value('productCaseClosureCode'),duplicateOfCaseId:value('productCaseDuplicateId')||null}:{})});
      }
      if(!run) return;
      button.disabled=true;
      try{await run();selected=(await adapter.productCase(selected.id)).data;await reload();toast(w('commandSaved'),'ok');}
      catch(error){button.disabled=false;toast(error&&error.status===409?s('stale'):error&&error.message||s('error'),'danger');}
    }));
  }
  async function reload(append){
    try{
      const response=await adapter.productCases({limit:50,caseType:typeFilter,status:statusFilter,...(append&&nextCursor?{afterId:nextCursor}:{})});
      rows=append?rows.concat(response.data||[]):response.data||[];
      nextCursor=response.nextCursor||null;
      canManage=response.canManage===true;
      canRelease=response.canRelease===true;
      canVerify=response.canVerify===true;
      render();
    }catch(error){root.innerHTML=modulePage({module:'admin',route:'product-cases',title:s('title'),body:statePanel({icon:'warn',title:error&&error.message||s('error')})});}
  }
  await reload();
};

/* ---------------- AUDIT LOG (report) ---------------- */
SCREENS['audit-log'] = async function(root){
  const s=adminCopy();
  const page=await listPage('admin/audit-log');
  const events=page.data;
  let userFilter='all', entityFilter='all';
  const userNames=[...new Set(events.map(e=>e.actorName||e.actorEmail).filter(Boolean))];
  const entities=[...new Set(events.map(e=>e.entity))];
  function filtered(){
    return events.filter(e=>{
      if(userFilter!=='all'&&(e.actorName||e.actorEmail)!==userFilter) return false;
      if(entityFilter!=='all'&&e.entity!==entityFilter) return false;
      return true;
    }).slice().reverse();
  }
  function table(){
    const rows=filtered();
    if(!rows.length){
      return statePanel({icon:'history',title:s('auditNoEvents')});
    }
    const tpl='150px minmax(130px,1.2fr) minmax(140px,1.2fr) minmax(160px,1.6fr)';
    let h=`<div class="dt-page"><div class="dt" role="table" style="--tpl:${tpl}">
      <div class="dt-r dt-head"><div class="dt-c l">${esc(s('auditColTime'))}</div><div class="dt-c l">${esc(s('auditColUser'))}</div><div class="dt-c l">${esc(s('auditColAction'))}</div><div class="dt-c l">${esc(s('auditColRecord'))}</div></div>
      <div class="dt-body">`;
    rows.forEach(e=>{
      h+=`<div class="dt-r">
        <div class="dt-c l mono" style="color:var(--muted);font-size:12px">${esc(dateTimeValue(e.occurredAt))}</div>
        <div class="dt-c l"><b style="font-weight:600">${esc(e.actorName||e.actorEmail||s('auditSystem'))}</b></div>
        <div class="dt-c l">${cap(esc(e.action),auditActionTone(e.action))}</div>
        <div class="dt-c l mono" style="font-size:12px;color:var(--accent)">${esc(e.entity)}${e.entityId!=null?' #'+esc(e.entityId):''}</div>
      </div>`;
    });
    h+=`</div></div></div>`; return h;
  }
  root.innerHTML=`<div class="content full"><section class="master"><div class="report">
    <aside class="report-params">
      <h3>${esc(t('common.filter'))}</h3>
      <div class="fld"><span>${esc(s('auditColUser'))}</span><select id="alUser"><option value="all">${esc(s('auditFilterAllUsers'))}</option>${userNames.map(u=>`<option value="${esc(u)}">${esc(u)}</option>`).join('')}</select></div>
      <div class="fld"><span>${esc(s('auditColRecord'))}</span><select id="alEntity"><option value="all">${esc(s('auditFilterAllEntities'))}</option>${entities.map(en=>`<option value="${esc(en)}">${esc(en)}</option>`).join('')}</select></div>
    </aside>
    <div class="report-result">
      <div class="report-toolbar">
        <div><b style="font-size:15px">${esc(s('auditTitle'))}</b><div class="report-meta">${esc(s('auditMeta').replace('{count}',events.length).replace('{truncated}',page.nextCursor?s('auditTruncated'):''))}</div></div>
        <div class="grow"></div>
        ${btn(t('usr.crumb'),{icon:'people',cls:'soft',attrs:'onclick="navigate(\'user-mgmt\')"'})}
      </div>
      <div class="tablewrap" id="alTable">${table()}</div>
    </div>
  </div></section></div>`;
  function rewire(){ $('#alTable').innerHTML=table(); }
  $('#alUser').addEventListener('change',e=>{ userFilter=e.target.value; rewire(); });
  $('#alEntity').addEventListener('change',e=>{ entityFilter=e.target.value; rewire(); });
};

/* ---------------- SYSTEM SETTINGS (config) ---------------- */
SCREENS['sys-settings'] = function(root){
  const numRows=DB.numbering.map(n=>`<tr>
    <td class="l li-name"><b>${esc(n.doc)}</b></td>
    <td class="l mono" style="font-size:12px">${esc(n.format)}</td>
    <td class="tnum">${n.next}</td>
    <td class="l">${esc(n.reset)}</td>
    <td class="l"><button class="btn plain sm" onclick="toast('Edit sequence — ${esc(n.doc)}','info')">${ic('edit')}</button></td></tr>`).join('');
  const taxRows=DB.taxCodes.map(t=>`<tr>
    <td class="l li-name"><b>${esc(t.code)}</b><small>${esc(t.name)}</small></td>
    <td class="tnum">${t.rate.toFixed(1)}%</td>
    <td class="l">${esc(t.type)}</td>
    <td class="l">${cap(t.status,'ok')}</td></tr>`).join('');
  const curRows=DB.currencies.map(c=>`<tr>
    <td class="l li-name"><b>${esc(c.code)}</b><small>${esc(c.name)}</small></td>
    <td class="tnum">${c.base?'—':c.rate.toFixed(4)}</td>
    <td class="l">${c.base?cap('Base','accent'):'<span style="color:var(--muted)">vs USD</span>'}</td></tr>`).join('');

  root.innerHTML=`<div class="content full"><section class="master"><div class="docwrap"><div class="docpage" style="max-width:980px">
    ${crumbs([DB.company.name,'Admin','System Settings'])}
    <div class="dochead">
      <div class="dh-row1"><div><div class="dt">${ic('gear')}System Settings</div>
        <div style="color:var(--muted);font-size:13px;margin-top:4px">Numbering · tax · currency · company configuration</div></div>
        <div class="dactions"><a class="btn soft sm" href="Database Workbench.html" target="_blank" rel="noopener" data-tip="Open in-browser Postgres">${ic('grid')}<span>Database workbench</span></a><span class="env" style="position:static">PRODUCTION</span></div></div>
      <div class="docmeta">
        <div class="dm"><small>Company</small><b>${esc(DB.company.name)}</b></div>
        <div class="dm"><small>Base currency</small><b>USD</b></div>
        <div class="dm"><small>Fiscal year</small><b>FY2026 · Jan–Dec</b></div>
        <div class="dm"><small>Current period</small><b>P06 · June · Open</b></div>
      </div>
    </div>
    <div class="panel" style="margin-bottom:14px">
      <div class="panel-h"><h3>Document numbering</h3><div class="ph-act">${btn('Add sequence',{icon:'plus',cls:'plain',attrs:'onclick="toast(\'New numbering sequence\',\'info\')"'})}</div></div>
      <table class="lines"><thead><tr><th class="l">Document</th><th class="l">Format</th><th>Next no.</th><th class="l">Reset</th><th class="l"></th></tr></thead><tbody>${numRows}</tbody></table>
    </div>
    <div class="panel" style="margin-bottom:14px">
      <div class="panel-h"><h3>Tax codes</h3><div class="ph-act">${btn('Add tax code',{icon:'plus',cls:'plain',attrs:'onclick="toast(\'New tax code\',\'info\')"'})}</div></div>
      <table class="lines"><thead><tr><th class="l">Code</th><th>Rate</th><th class="l">Type</th><th class="l">Status</th></tr></thead><tbody>${taxRows}</tbody></table>
    </div>
    <div class="panel" style="margin-bottom:14px">
      <div class="panel-h"><h3>Currencies &amp; FX rates</h3><span style="margin-left:auto;font-size:12px;color:var(--muted)">auto-updated daily · CIMB feed</span></div>
      <table class="lines"><thead><tr><th class="l">Currency</th><th>Rate</th><th class="l">Role</th></tr></thead><tbody>${curRows}</tbody></table>
    </div>
    <div class="panel">
      <div class="panel-h"><h3>General</h3></div>
      <div class="panel-body">
        <div class="fldrow c3">
          <div class="fld"><span>Company name</span><input value="${esc(DB.company.name)}"></div>
          <div class="fld"><span>Default warehouse</span><input value="KL-Main"></div>
          <div class="fld"><span>Date format</span><select><option>YYYY-MM-DD</option><option>DD/MM/YYYY</option></select></div>
        </div>
        <div class="fldrow c3" style="margin-top:4px">
          <div class="fld"><span>Negative stock</span><select><option>Block</option><option>Allow with warning</option></select></div>
          <div class="fld"><span>Approval threshold</span><input value="$50,000"></div>
          <div class="fld"><span>Session timeout</span><select><option>30 minutes</option><option>1 hour</option><option>4 hours</option></select></div>
        </div>
      </div>
    </div>
    <div style="height:50px"></div>
  </div></div>
  <div style="position:sticky;bottom:0;background:var(--surface);border-top:1px solid var(--hairline);padding:12px 24px;display:flex;gap:10px;align-items:center;flex:none">
    <div style="font-size:12.5px;color:var(--muted)" class="hideonsmall">Changes are logged to the audit trail.</div>
    <div class="grow"></div>
    ${btn('Discard',{cls:'soft',attrs:'onclick="toast(\'Changes discarded\',\'info\')"'})}
    ${btn('Save settings',{icon:'check',cls:'primary',sm:false,attrs:'onclick="toast(\'Settings saved · audit entry created\',\'ok\')"'})}
  </div>
  </section></div>`;
};

/* ---------------- COMPANY ONBOARDING (tenant setup; no module authority) ---------------- */
SCREENS['company-onboarding'] = async function(root){
  if(!userHasAnyPermission('admin.roles.write')){
    root.innerHTML=`<div class="content full"><section class="master">
      <div class="pagehead">${crumbs([DB.company.name,'Admin',t('onboard.title')])}
        <div class="h1row"><h1>${esc(t('onboard.title'))}</h1>${cap('Permission required','warn')}</div>
      </div>
      ${statePanel({icon:'lock',title:t('access.routeDenied'),body:t('access.routeBody',{company:DB.company.name})})}
    </section></div>`;
    return;
  }

  let onboarding=null;
  try{ onboarding=window.ErpSystemData.onboardingStatus?(await window.ErpSystemData.onboardingStatus()).data:null; }catch{}
  function captureScroll(){
    const surface=root.querySelector('.scrollarea');
    return surface?{top:surface.scrollTop,left:surface.scrollLeft}:null;
  }
  function restoreScroll(state){
    if(!state) return;
    const apply=()=>{
      const surface=root.querySelector('.scrollarea');
      if(!surface) return;
      surface.scrollTop=state.top;
      surface.scrollLeft=state.left;
    };
    apply();
    requestAnimationFrame(()=>{
      apply();
      requestAnimationFrame(apply);
    });
    setTimeout(apply,0);
    setTimeout(apply,50);
  }
  function render(preserveScroll=captureScroll()){
    const onboardingStatus=onboarding&&(onboarding.status||'setup');
    const onboardingStage=onboarding&&(onboarding.currentStage||onboarding.current_stage||'company');
    const onboardingVersion=onboarding&&Number(onboarding.version||1);
    const stages=['company','fiscal','warehouse','roles','staff','import','opening_balance','uat'];
    const completed=onboarding&&(onboarding.completedSteps||onboarding.completed_steps)||[];
    const onboardingPanel=onboarding?`<div class="panel" style="margin:0 24px 24px">
      <div class="panel-h"><h3>${esc(t('onboard.title'))}</h3>${cap(t('onboard.status.'+onboardingStatus),onboardingStatus==='live'?'ok':'warn')}</div>
      <div class="panel-body"><ol class="company-onboarding-steps" role="list" aria-label="${esc(t('onboard.title'))}">${stages.map((name,index)=>`<li class="company-onboarding-step ${completed.includes(name)?'is-complete':onboardingStage===name?'is-current':''}" ${onboardingStage===name?'aria-current="step"':''}><span class="company-onboarding-step-number" aria-hidden="true">${index+1}</span><span class="company-onboarding-step-label">${esc(t('onboard.stage.'+name))}</span></li>`).join('')}</ol>
      ${onboardingStatus==='live'?'':`
      ${['import','opening_balance'].includes(onboardingStage)?`<div class="fldrow c3" style="margin-top:12px"><div class="fld"><span>${esc(t('onboard.importTarget'))}</span><select id="obTarget">${['employee','customer','supplier','product','account','warehouse','inventory','ar','ap','gl'].map(item=>`<option value="${item}">${esc(t('onboard.target.'+item))}</option>`).join('')}</select></div><div class="fld"><span>${esc(t('onboard.file'))}</span><input id="obFile" type="file" accept=".csv,.xlsx"></div><div class="fld"><span>${esc(t('onboard.atomicImport'))}</span>${btn(t('onboard.preflightCommit'),{icon:'upload',cls:'soft',attrs:'data-onboarding="import"'})}</div></div>`:''}
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">${onboardingStage==='live'?btn(t('onboard.goLive'),{icon:'check',cls:'primary',attrs:'data-onboarding="go-live"'}):btn(t('onboard.completeStage'),{icon:'check',cls:'primary',attrs:'data-onboarding="complete"'})}</div>`}</div>
    </div>`:'';
    root.innerHTML=`<div class="content full"><section class="master"><div class="scrollarea">
      <div class="pagehead">
        ${crumbs([DB.company.name,'Admin',t('onboard.title')])}
        <div class="h1row"><h1>${esc(t('onboard.title'))}</h1><span class="acct-role" style="font-size:11px">${ic('shield')}${esc(DB.user.role)}</span></div>
        <div class="h1sub">${esc(t(onboardingStatus==='live'?'onboard.liveHint':'onboard.setupHint'))}</div>
      </div>
      ${onboardingPanel}
    </div></section></div>`;
    restoreScroll(preserveScroll);

    root.querySelector('[data-onboarding="complete"]')?.addEventListener('click',async()=>{
      try{ onboarding=(await window.ErpSystemData.completeOnboardingStage(onboardingStage,onboardingVersion)).data; toast(t('onboard.stageDone'),'ok'); render(); }
      catch(error){ toast(error&&error.message?error.message:t('onboard.stageFailed'),'danger'); }
    });
    root.querySelector('[data-onboarding="import"]')?.addEventListener('click',async()=>{
      const file=$('#obFile').files[0]; if(!file){ toast(t('onboard.chooseFile'),'danger'); return; }
      try{ const checked=await window.ErpSystemData.preflightOnboardingImport(file,$('#obTarget').value); const job=checked.data; if(job.errorRows){ toast(t('onboard.rowsError',{count:job.errorRows}),'danger'); return; } await window.ErpSystemData.commitOnboardingImport(job.id,job.version,job.warningRows>0); toast(t('onboard.rowsImported',{count:job.totalRows}),'ok'); }
      catch(error){ toast(error&&error.message?error.message:t('onboard.importFailed'),'danger'); }
    });
    root.querySelector('[data-onboarding="go-live"]')?.addEventListener('click',async()=>{
      try{ onboarding=(await window.ErpSystemData.goLiveCompany(onboardingVersion)).data; toast(t('onboard.companyLive'),'ok'); render(); }
      catch(error){ toast(error&&error.message?error.message:t('onboard.goLiveFailed'),'danger'); }
    });
  }
  render();
};
