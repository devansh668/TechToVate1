import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { AsyncLocalStorage } from 'node:async_hooks';
import { SQLITE_MIGRATIONS } from './schema.js';

/**
 * Managed SQLite connection lifecycle (Page 19 & Singleton caution Page 26).
 * - Enforces PRAGMA foreign_keys = ON per connection
 * - Uses WAL mode on persistent disk files
 * - Runs ordered, versioned, idempotent migrations before ready
 * - Supports nested-safe async transaction scoping via BEGIN IMMEDIATE / COMMIT / ROLLBACK
 */
export class SQLiteDatabase {
  public readonly db: Database.Database;
  public readonly dbPath: string;
  private readonly txStorage = new AsyncLocalStorage<{ depth: number }>();
  private closed = false;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      const resolved = path.resolve(dbPath);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      this.db = new Database(resolved);
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
    } else {
      this.db = new Database(':memory:');
    }
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');
  }

  migrate(): string[] {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.db
      .prepare('SELECT version FROM schema_migrations ORDER BY version ASC')
      .all() as Array<{ version: string }>;
    const appliedSet = new Set(appliedRows.map((r) => r.version));
    const newlyApplied: string[] = [];

    for (const migration of SQLITE_MIGRATIONS) {
      if (appliedSet.has(migration.version)) continue;
      const runMigration = this.db.transaction(() => {
        this.db.exec(migration.sql);
        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(migration.version, migration.name, new Date().toISOString());
      });
      runMigration.immediate();
      newlyApplied.push(migration.version);
    }

    return newlyApplied;
  }

  getAppliedMigrations(): Array<{ version: string; name: string; applied_at: string }> {
    return this.db
      .prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC')
      .all() as Array<{ version: string; name: string; applied_at: string }>;
  }

  async runInTransaction<T>(work: () => Promise<T>): Promise<T> {
    const existing = this.txStorage.getStore();
    if (existing) {
      return this.txStorage.run({ depth: existing.depth + 1 }, work);
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await this.txStorage.run({ depth: 1 }, work);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      if (this.db.inTransaction) {
        this.db.exec('ROLLBACK');
      }
      throw err;
    }
  }

  healthCheck(): { ok: boolean; journalMode: string; foreignKeys: number; migrationsCount: number } {
    const ping = this.db.prepare('SELECT 1 AS ok').get() as { ok: number };
    const fk = this.db.pragma('foreign_keys', { simple: true }) as number;
    const jm = this.db.pragma('journal_mode', { simple: true }) as string;
    const mig = this.db.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get() as { count: number };
    return {
      ok: ping.ok === 1,
      journalMode: String(jm),
      foreignKeys: Number(fk),
      migrationsCount: Number(mig.count),
    };
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
