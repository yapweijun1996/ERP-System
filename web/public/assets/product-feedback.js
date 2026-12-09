/* Product feedback uses the shared ERP modal and the current data adapter. */
const feedbackErrorKeys={
  feedback_invalid:'invalid',
  feedback_idempotency_conflict:'conflict',
  not_authenticated:'signInRequired',
  pomelo_auth_required:'signInRequired',
  pomelo_auth_invalid:'signInRequired',
  pomelo_feedback_identity_mismatch:'wrongAccount',
  pomelo_feedback_scope_denied:'scopeDenied',
  permission_denied:'scopeDenied',
  request_too_large:'filesInvalid',
  pomelo_feedback_rate_limited:'rateLimited',
  pomelo_feedback_not_configured:'unavailable',
  pomelo_feedback_unavailable:'unavailable',
  workspace_read_only:'readOnly',
  workspace_updating:'unavailable',
};

function feedbackSignInMessage(){
  return window.PomeloSession.signInOpen?'signInRequired':'signInGated';
}

function feedbackText(key,params){
  return t('feedback.'+key,params);
}

function currentFeedbackAudience(){
  if(window.erpDataMode?.()==='api') return [];
  const session=window.PomeloSession;
  const account=session.isSignedIn()&&session.getAccount();
  return account?.company_id&&account?.sub?[account.company_id,account.sub]:[];
}

function feedbackFileData(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',',2)[1]);
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}

function feedbackTicketLink(ref){
  const url=new URL(ref.ticketUrl);
  if(!['https:','http:'].includes(url.protocol)) return '';
  return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer" data-business-text>${esc(ref.ticketNumber)}</a>`;
}

async function openProductFeedback(){
  const helpers=window.ErpFeedbackForm;
  const session=window.PomeloSession;
  const adapter=window.ErpSystemData;
  const scope=[window.erpDataMode?.(),...adapter.feedbackDraftScope()];
  const audience=currentFeedbackAudience();
  const keyFor=async parts=>'erp.feedback.draft.v1.'+await helpers.feedbackDigest(JSON.stringify([...scope,...parts]));
  const [boundKey,unboundKey]=await Promise.all([keyFor(audience),keyFor([])]);
  function readDraft(key){
    try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}
  }
  const draft=readDraft(boundKey)||readDraft(unboundKey)||{};
  const ownedKey=readDraft(boundKey)?boundKey:unboundKey;
  let savedAttempt=draft.attempt;
  let files=[];
  let pending=false;
  let mounted=true;
  let fileError='';
  let reportError='';
  const route=String(window.location.hash).slice(1).split(/[/?&]/,1)[0];
  const pageUrl=new URL(window.PomeloConfig.BASE_PATH,window.location.origin);
  if(Object.hasOwn(SCREENS,route)) pageUrl.hash=route;

  function label(key){
    return `<span data-i18n="feedback.${key}">${esc(feedbackText(key))}</span>`;
  }
  appModal({
    icon:'list',title:feedbackText('send'),className:'feedback-modal',width:600,
    body:`<form id="feedback-form">
      <div class="fld"><label for="feedback-kind">${label('kind')}</label>
        <select id="feedback-kind" name="kind">${helpers.FEEDBACK_KINDS.map(kind=>`<option value="${kind}" data-i18n="feedback.kind.${kind}">${esc(feedbackText('kind.'+kind))}</option>`).join('')}</select>
      </div>
      <div class="fld"><label for="feedback-subject">${label('subject')}</label><input id="feedback-subject" name="subject" required maxlength="200"></div>
      <div class="fld"><label for="feedback-body">${label('description')}</label><textarea id="feedback-body" name="body" rows="4" required maxlength="8000"></textarea></div>
      <div class="fld"><label for="feedback-page-url">${label('pageUrl')}</label><input id="feedback-page-url" name="pageUrl" type="url" maxlength="2000"></div>
      <div class="fld"><label for="feedback-files">${label('screenshots')}</label>
        <input id="feedback-files" type="file" multiple accept="image/png,image/jpeg,image/webp" aria-describedby="feedback-files-hint">
        <small class="hint" id="feedback-files-hint" data-i18n="feedback.filesHint">${esc(feedbackText('filesHint'))}</small>
        <ul class="feedback-file-list" hidden></ul>
      </div>
      <p class="hint feedback-privacy" data-i18n="feedback.privacy">${esc(feedbackText('privacy'))}</p>
      <p class="feedback-message" role="status" hidden></p>
    </form>`,
    actions:`<button type="button" class="btn soft" onclick="closeModal()" data-i18n="common.close">${esc(t('common.close'))}</button>
      <button type="button" class="btn soft" data-feedback-signin hidden data-i18n="feedback.signIn">${esc(feedbackText('signIn'))}</button>
      <button type="submit" class="btn primary" form="feedback-form" data-i18n="feedback.send">${esc(feedbackText('send'))}</button>`,
    onClose(){
      mounted=false;
      window.removeEventListener('pomelo-session-changed',syncState);
      window.removeEventListener('erp:localechange',syncState);
    },
  });
  const modal=document.getElementById('modalEl');
  const form=modal.querySelector('form');
  const submit=modal.querySelector('[type="submit"]');
  const signin=modal.querySelector('[data-feedback-signin]');
  const message=modal.querySelector('.feedback-message');
  const fileInput=modal.querySelector('#feedback-files');
  const fileList=modal.querySelector('.feedback-file-list');
  const fields=form.elements;
  fields.kind.value=helpers.FEEDBACK_KINDS.includes(draft.kind)?draft.kind:'feedback';
  fields.subject.value=typeof draft.subject==='string'?draft.subject:'';
  fields.body.value=typeof draft.body==='string'?draft.body:'';
  fields.pageUrl.value=typeof draft.pageUrl==='string'?draft.pageUrl:pageUrl.href;
  modal.querySelector('.modal-head h3').dataset.i18n='feedback.send';
  modal.querySelector('.modal-head button').dataset.i18nAriaLabel='common.close';
  const draftValue=()=>({
    kind:fields.kind.value,
    subject:helpers.redactFeedbackText(fields.subject.value,session.getToken()).slice(0,200),
    body:helpers.redactFeedbackText(fields.body.value,session.getToken()).slice(0,8000),
    pageUrl:helpers.sanitizeFeedbackUrl(fields.pageUrl.value,session.getToken())??'',
    attempt:savedAttempt,
  });

  function persist(){
    const value=draftValue();
    try{
      localStorage.setItem(boundKey,JSON.stringify(value));
      if(ownedKey!==boundKey) localStorage.removeItem(ownedKey);
    }catch{}
  }

  function syncState(){
    const signedIn=session.isSignedIn();
    const wrongAccount=audience.length>0&&signedIn&&JSON.stringify(currentFeedbackAudience())!==JSON.stringify(audience);
    const error=fileError||reportError||(wrongAccount?'wrongAccount':'');
    const key=error||(!signedIn?feedbackSignInMessage():pending?'sending':'');
    message.hidden=!key;
    message.textContent=key?feedbackText(key):'';
    message.classList.toggle('danger',Boolean(error));
    signin.hidden=!session.signInOpen||(signedIn&&reportError!=='signInRequired');
    submit.disabled=pending||!signedIn||wrongAccount;
    form.setAttribute('aria-busy',String(pending));
    Array.from(fields).forEach(field=>{if(field!==submit)field.disabled=pending;});
    fileList.querySelectorAll('button').forEach(button=>{button.disabled=pending;});
  }

  function renderFiles(){
    fileList.hidden=!files.length;
    fileList.innerHTML=files.map((file,index)=>`<li><span data-business-text>${esc(file.name)}</span>
      <button type="button" class="btn soft sm" data-remove="${index}" data-i18n="feedback.remove">${esc(feedbackText('remove'))}</button></li>`).join('');
  }

  form.addEventListener('input',()=>{ reportError=''; persist(); syncState(); });
  fileInput.addEventListener('change',()=>{
    const added=Array.from(fileInput.files);
    fileInput.value='';
    if(files.length+added.length>3||added.some(file=>!['image/png','image/jpeg','image/webp'].includes(file.type)
      ||!file.size||file.size>helpers.FEEDBACK_SCREENSHOT_BYTES||file.name.length>120)){
      fileError='filesInvalid';
    }else{
      files=files.concat(added);
      fileError='';
      renderFiles();
    }
    syncState();
  });
  fileList.addEventListener('click',event=>{
    const remove=event.target.closest('[data-remove]');
    if(!remove||pending)return;
    const index=Number(remove.dataset.remove);
    files=files.filter((_file,position)=>position!==index);
    fileError='';
    renderFiles();
    (fileList.querySelectorAll('button')[Math.min(index,files.length-1)]||fileInput).focus();
    syncState();
  });
  signin.addEventListener('click',async()=>{
    persist();
    try{await session.beginSignIn();}catch{reportError='signInFailed';syncState();}
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submit.disabled||pending)return;
    const token=session.getToken();
    pending=true;
    fileError=reportError='';
    syncState();
    try{
      const value=draftValue();
      const screenshots=await Promise.all(files.map(async file=>({
        filename:file.name,mimeType:file.type,data:await feedbackFileData(file),
      })));
      const payload=helpers.parseTicketReport({
        kind:value.kind,subject:value.subject,body:value.body,
        ...(value.pageUrl?{pageUrl:value.pageUrl}:{}),...(screenshots.length?{screenshots}:{}),
      },token);
      const digest=await helpers.feedbackDigest(JSON.stringify(payload));
      if(savedAttempt?.digest!==digest) savedAttempt={digest,key:crypto.randomUUID()};
      persist();
      if(session.getToken()!==token){
        reportError='signInRequired';
        return;
      }
      const {data}=await adapter.submitFeedback(payload,savedAttempt.key);
      try{
        const saved=readDraft(boundKey);
        if(saved?.attempt?.key===savedAttempt.key)localStorage.removeItem(boundKey);
      }catch{}
      if(!mounted)return;
      mounted=false;
      window.removeEventListener('pomelo-session-changed',syncState);
      window.removeEventListener('erp:localechange',syncState);
      appModal({
        icon:'check',title:feedbackText('sent'),className:'feedback-modal',width:440,
        body:`<p role="status">${feedbackTicketLink(data)}</p>`,
        actions:`<button type="button" class="btn primary" onclick="closeModal()">${esc(t('common.close'))}</button>`,
      });
      window.dispatchEvent(new Event('erp:feedback-submitted'));
    }catch(error){
      if(mounted) reportError=feedbackErrorKeys[error?.code]||'unavailable';
    }finally{
      pending=false;
      if(mounted)syncState();
    }
  });
  window.addEventListener('pomelo-session-changed',syncState);
  window.addEventListener('erp:localechange',syncState);
  syncState();
}

function mountMyFeedback(root){
  const adapter=window.ErpSystemData;
  const demo=window.erpDataMode?.()!=='api';
  const session=window.PomeloSession;
  let cursor=null;
  let generation=0;
  let previousToken=session.getToken();
  root.innerHTML=`<p role="status" class="hint feedback-list-message"></p><ul class="feedback-refs"></ul>
    <button type="button" class="btn soft sm" data-feedback-more hidden>${esc(feedbackText('more'))}</button>`;
  const status=root.querySelector('p');
  const list=root.querySelector('ul');
  const more=root.querySelector('button');

  async function load(append=false){
    const request=++generation;
    if(!append){
      list.replaceChildren();
      cursor=null;
    }
    more.hidden=true;
    if(demo&&!session.isSignedIn()){
      status.textContent=feedbackText(feedbackSignInMessage());
      return;
    }
    status.textContent=feedbackText('loading');
    try{
      const {data,meta}=await adapter.listFeedback(cursor??undefined);
      if(request!==generation||!root.isConnected)return;
      cursor=meta.nextBefore;
      status.textContent=list.childElementCount||data.length?'':feedbackText('empty');
      const date=new Intl.DateTimeFormat(document.documentElement.lang,{dateStyle:'medium'});
      list.insertAdjacentHTML('beforeend',data.map(row=>{
        const known=['submitted','open','triaged','in_progress','resolved','closed'].includes(row.status);
        return `<li><span class="feedback-ref-subject" data-business-text>${esc(row.subject)}</span>
          <span class="feedback-ref-detail">${feedbackTicketLink(row)}<span>${esc(known?feedbackText('status.'+row.status):row.status)}</span>
          <time datetime="${esc(new Date(row.createdAt).toISOString())}">${esc(date.format(new Date(row.createdAt)))}</time></span></li>`;
      }).join(''));
      more.hidden=!cursor;
    }catch(error){
      if(request===generation&&root.isConnected){
        status.textContent=feedbackText(feedbackErrorKeys[error?.code]||'unavailable');
        more.hidden=!cursor;
      }
    }
  }
  more.addEventListener('click',()=>void load(true));
  root.addEventListener('erp:feedback-submitted',()=>void load());
  if(demo)root.addEventListener('pomelo-session-changed',()=>{
    const token=session.getToken();
    if(token===previousToken)return;
    previousToken=token;
    void load();
  });
  void load();
}

for(const event of ['erp:feedback-submitted','pomelo-session-changed']){
  window.addEventListener(event,()=>document.querySelector('[data-feedback-list]')?.dispatchEvent(new Event(event)));
}
