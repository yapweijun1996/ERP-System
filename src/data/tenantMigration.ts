import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { createPlacedDb } from './placedDb';
import { assertTenantAvailable, tenantIdentifier, workspaceUpdating, type TenantPlacement } from './tenantPlacement';
import type { TenantPoolManager } from './tenantPool';
import { setLocalStatementTimeout } from './tenantTransaction';

const MIGRATIONS_TABLE = '__drizzle_migrations';
const OVERLAY_KEY = 'pomelo_production_rls';

function canonicalMigrations(schema: string) {
  const migrations = readMigrationFiles({
    migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)),
    migrationsSchema: schema,
  });
  const overlay = readFileSync(new URL('../../deploy/sql/production-rls.sql', import.meta.url), 'utf8');
  const overlayHash = createHash('sha256').update(overlay).digest('hex');
  // The shared overlay remains a transactional psql script. The runner already
  // owns the transaction and holds the lock through both the DDL and overlay.
  const overlayBody = overlay.match(/^([\s\S]*?)^BEGIN;[ \t]*\r?\n([\s\S]*)^COMMIT;[ \t]*\s*$/m)?.[2];
  if (!overlayBody) throw new Error('Unexpected production RLS overlay transaction framing');
  return { migrations, overlayBody, overlayHash };
}

function placedMigrationSql(statement: string, schema: string): string {
  // Historical Drizzle FKs qualify their targets as "public". Preserve the
  // canonical files and their hashes, and retarget only this generated form.
  const placed = statement.replace(/\bREFERENCES\s+"public"\./gi, `REFERENCES ${tenantIdentifier(schema)}.`);
  if (/(?:\bpublic|"public")\s*\./i.test(placed)) {
    throw new Error('Unsupported public schema qualification in a canonical tenant migration');
  }
  return placed;
}

/** The same ordered journal and hashes as Drizzle, stored in the placed schema. */
export function createTenantMigrator(pools: TenantPoolManager) {
  const manifest = canonicalMigrations('erp');

  return async function migrateTenant(placement: TenantPlacement): Promise<void> {
    assertTenantAvailable(placement);
    const journalName = `${tenantIdentifier(placement.schema)}."${MIGRATIONS_TABLE}"`;
    const journal = sql.raw(journalName);
    const db = createPlacedDb(pools, placement);

    async function getStatus(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
      const { rows: [relation] } = await tx.execute<{ journal: string | null }>(
        sql`select to_regclass(${journalName}) as journal`,
      );
      if (!relation.journal) return { count: 0, overlayCurrent: false };
      const { rows } = await tx.execute<{ hash: string; created_at: string }>(
        sql`select hash, created_at from ${journal} order by id`,
      );
      if (rows.some((row, index) => {
        const migration = manifest.migrations[index];
        return !migration || row.hash !== migration.hash || Number(row.created_at) !== migration.folderMillis;
      })) throw new Error('Tenant Drizzle journal does not match the canonical migration history');
      if (rows.length < manifest.migrations.length) return { count: rows.length, overlayCurrent: false };
      const { rows: [overlay] } = await tx.execute<{ current: boolean }>(
        sql`select "value" = to_jsonb(${manifest.overlayHash}::text) as current from system_state where "key" = ${OVERLAY_KEY}`,
      );
      return { count: rows.length, overlayCurrent: overlay?.current === true };
    }

    await db.transaction(async (tx) => {
      if ((await getStatus(tx)).overlayCurrent) return;
      if (placement.state === 'read_only') throw workspaceUpdating();

      await setLocalStatementTimeout(tx, 30_000);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`erp:migrations:${placement.schema}`}, 0))`);
      const status = await getStatus(tx);
      if (status.overlayCurrent) return;

      await tx.execute(sql`create table if not exists ${journal} (
        id serial primary key, hash text not null, created_at bigint
      )`);
      for (const migration of manifest.migrations.slice(status.count)) {
        for (const statement of migration.sql) {
          if (statement.trim()) await tx.execute(sql.raw(placedMigrationSql(statement, placement.schema)));
        }
        await tx.execute(sql`insert into ${journal} (hash, created_at) values (${migration.hash}, ${migration.folderMillis})`);
      }
      await tx.execute(sql.raw(manifest.overlayBody));
      await tx.execute(sql`insert into system_state ("key", "value") values (${OVERLAY_KEY}, to_jsonb(${manifest.overlayHash}::text))
        on conflict ("key") do update set "value" = excluded."value"`);
    });
  };
}
