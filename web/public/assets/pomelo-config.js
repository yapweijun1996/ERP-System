/* Pomelo App Contract v1 for the ERP satellite. */
(function (root) {
  'use strict';

  function meta(name) {
    return root.document.querySelector(`meta[name="${name}"]`)?.content.trim() || '';
  }

  function endpoint(name, fallback) {
    return (meta(name) || fallback).replace(/\/+$/, '');
  }

  const params = new URLSearchParams(root.location.search);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(root.location.hostname);
  const mock = meta('pomelo-mock') === '1' || (local && params.get('pomelo_mock') === '1');
  const base = meta('erp-base');
  const basePath = base.startsWith('/') ? new URL(base, root.location.origin).pathname : '/';
  const appId = 'erp';

  root.PomeloConfig = Object.freeze({
    APP_ID: appId,
    ISSUER: endpoint('pomelo-issuer', 'https://app.pomelostem.com'),
    GATEWAY: endpoint('pomelo-gateway', 'https://gateway.pomelostem.com/v1'),
    FEATURE: appId,
    SCOPES: Object.freeze(['pomelo.read', 'pomelo.tickets.report']),
    COMPANY_MCP_URL: meta('pomelo-company-mcp-url'),
    COMPANY_MCP_COMPANY_ID: meta('pomelo-company-mcp-company-id'),
    BASE_PATH: basePath,
    MOCK: mock,
    // TK-1225: the issuer must accept satellite clients before standalone sign-in opens.
    SIGN_IN_OPEN: mock || meta('pomelo-signin') === '1',
  });
})(globalThis);
