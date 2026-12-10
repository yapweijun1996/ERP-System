import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createPgliteDb, schema, type DB } from '../data/db';
import type { Scope } from '../data/repo';
import { testDatabaseFixture } from './databaseFixtures';

export const TEST_SCOPE: Scope = { masterFn: 'TEST-M', companyFn: 'TEST-C' };

export async function freshDb(): Promise<DB> {
  const fixture = testDatabaseFixture();
  if (fixture) {
    // Restore a private in-memory database with the same migrations applied.
    // The template itself is immutable and test writes never reach another fixture.
    const client = new PGlite({ loadDataDir: await fixture.loadTemplate() });
    fixture.clients.push(client);
    await client.waitReady;
    return drizzle(client, { schema });
  }
  // Standalone browser integration scripts run outside the Vitest lifecycle.
  const db = await createPgliteDb();
  await migrate(db, { migrationsFolder: 'drizzle' });
  return db;
}
