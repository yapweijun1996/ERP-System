import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { TestProject } from 'vitest/node';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createPgliteDb } from '../data/db';

declare module 'vitest' {
  interface ProvidedContext {
    databaseTemplate: string;
  }
}

export default async function setup(project: TestProject) {
  const directory = await mkdtemp(join(tmpdir(), 'erp-vitest-'));
  try {
    const path = join(directory, 'migrated.tar');
    const db = await createPgliteDb();
    try {
      await migrate(db, { migrationsFolder: 'drizzle' });
      await db.$client.exec('CHECKPOINT');
      const snapshot = await db.$client.dumpDataDir('none');
      await pipeline(snapshot.stream(), createWriteStream(path));
    } finally {
      await db.$client.close();
    }
    project.provide('databaseTemplate', path);
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
  return () => rm(directory, { recursive: true, force: true });
}
