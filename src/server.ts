// Production process bootstrap. HTTP behavior lives in createApp() so the same
// app can be exercised against PGlite and PostgreSQL without opening a port.
import { createApp } from './api/app';
import { createPomeloSatellite } from './api/pomeloSatellite';
import { validateTenantProvisioning } from './data/tenantProvisioning';
import { createPostgresDb } from './data/db';
import { receiptAssistantOptionsFromEnvironment } from './receiptAssistantBootstrap';

const port = Number(process.env.PORT) || 3000;
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('[erp-system-api] DATABASE_URL is required. Example:');
  console.error('  DATABASE_URL=postgres://user:pass@localhost:5432/erp_system npm run server');
  process.exit(1);
}

validateTenantProvisioning();
const authMode = process.env.ERP_AUTH_MODE ?? 'default';
if (authMode !== 'pomelo' && authMode !== 'default') {
  throw new Error('ERP_AUTH_MODE must be pomelo or default');
}
const pomeloMode = authMode === 'pomelo';
const secureCookies = process.env.COOKIE_SECURE === 'true';
const db = await createPostgresDb(databaseUrl, pomeloMode ? 2 : undefined);
const pomelo = pomeloMode ? createPomeloSatellite(db, { secureCookies }) : undefined;
const app = createApp(db, {
  // Local Docker runs over HTTP; real TLS deployments must set COOKIE_SECURE=true.
  secureCookies,
  pomelo,
  trustProxy: process.env.TRUST_PROXY === 'true',
  tokenEncryptionKey: process.env.ERP_TOKEN_ENCRYPTION_KEY,
  publicUrl: process.env.ERP_PUBLIC_URL,
  revision: process.env.ERP_RELEASE_COMMIT,
  receiptAssistant: receiptAssistantOptionsFromEnvironment(process.env),
});

const server = app.listen(port, () => {
  console.log(`[erp-system-api] listening on :${port} — durable auth + canonical API ready`);
});

if (pomelo) {
  const shutdown = () => server.close(() => {
    void Promise.all([pomelo.close(), db.$client.end()]).catch(() => {
      process.exitCode = 1;
    });
  });
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
