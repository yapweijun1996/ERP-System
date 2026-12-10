import { AsyncLocalStorage } from 'node:async_hooks';
import type { PGlite } from '@electric-sql/pglite';

let loadTemplate: (() => Promise<Blob>) | undefined;
const databases = new AsyncLocalStorage<PGlite[]>();

export function configureTestDatabase(load: () => Promise<Blob>): void {
  loadTemplate = load;
}

export function testDatabaseFixture() {
  if (!loadTemplate) return undefined;
  const clients = databases.getStore();
  if (!clients) throw new Error('Open freshDb() in a Vitest test or lifecycle hook');
  return { clients, loadTemplate };
}

export async function withTestDatabases(run: () => Promise<void>): Promise<void> {
  const clients: PGlite[] = [];
  try {
    await databases.run(clients, run);
  } finally {
    await Promise.all(clients.filter(client => !client.closed).map(client => client.close()));
  }
}
