import { AsyncLocalStorage } from 'node:async_hooks';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createPgliteDb, schema, type DB } from '../data/db';
import type { Scope } from '../data/repo';

export const TEST_SCOPE: Scope = { masterFn: 'TEST-M', companyFn: 'TEST-C' };

let loadTemplate: (() => Promise<Blob>) | undefined;
const databases = new AsyncLocalStorage<PGlite[]>();

export function configureTestDatabase(load: () => Promise<Blob>): void {
  loadTemplate = load;
}

export async function withTestDatabases(run: () => Promise<void>): Promise<void> {
  const clients: PGlite[] = [];
  try {
    await databases.run(clients, run);
  } finally {
    await Promise.all(clients.filter(client => !client.closed).map(client => client.close()));
  }
}

export async function freshDb(): Promise<DB> {
  if (loadTemplate) {
    const clients = databases.getStore();
    if (!clients) throw new Error('Open freshDb() in a Vitest test or lifecycle hook');
    // Restore a private in-memory database with the same migrations applied.
    // The template itself is immutable and test writes never reach another fixture.
    const client = new PGlite({ loadDataDir: await loadTemplate() });
    clients.push(client);
    await client.waitReady;
    return drizzle(client, { schema });
  }
  // Standalone browser integration scripts run outside the Vitest lifecycle.
  const db = await createPgliteDb();
  await migrate(db, { migrationsFolder: 'drizzle' });
  return db;
}
