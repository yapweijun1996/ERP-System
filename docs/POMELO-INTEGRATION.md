# Pomelo ERP satellite integration

ERP is Pomelo App Contract v1 satellite app `erp` at `https://erp.pomelostem.com/`. `pomelo-config.js` exposes issuer, gateway, feature and `pomelo.read`; localhost-only mock mode supports tests.

`pomelo-session.js` implements OAuth 2.1 authorization-code PKCE, refresh/revoke, account and credit reads, storage-event synchronization, popup sign-in in frames, and the Pomelo OS bridge (`?host=os`) with strict origin checks. Tokens are stored only under `erp.pomelo-session.v1`.

Receipt AI uses the Pomelo gateway OpenAI-compatible chat completions endpoint and company AI credit. GitHub Pages retains its legacy Demo gateway path. ERP business data remains browser/API-owned; a server data backend is pending owner decision.
