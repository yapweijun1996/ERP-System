(function(root){
  'use strict';
  function meta(name){ var node=root.document&&root.document.querySelector('meta[name="'+name+'"]'); return node&&node.content||''; }
  function trim(value){ return String(value||'').replace(/\/+$/,''); }
  var params=new URLSearchParams(root.location&&root.location.search||'');
  var localhost=/^(localhost|127\.0\.0\.1)$/.test(root.location&&root.location.hostname||'');
  var mock=meta('pomelo-mock')==='1'||(localhost&&params.get('pomelo_mock')==='1');
  var cfg={APP_ID:'erp',ISSUER:trim(meta('pomelo-issuer')||'https://app.pomelostem.com'),GATEWAY:trim(meta('pomelo-gateway')||'https://gateway.pomelostem.com/v1'),FEATURE:'erp',SCOPES:Object.freeze(['pomelo.read']),MOCK:mock};
  root.PomeloConfig=Object.freeze(cfg);
})(globalThis);
