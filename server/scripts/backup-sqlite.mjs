import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

/**
 * Consistent SQLite backup helper using SQLite online backup API (PDF Pages 5, 19, 25).
 * Usage: node server/scripts/backup-sqlite.mjs [sourceDbPath] [backupOutputDir]
 */
const sourceDb = path.resolve(process.argv[2] || process.env.DATABASE_PATH || './data/app.sqlite');
const backupDir = path.resolve(process.argv[3] || './backups');

if (!fs.existsSync(sourceDb)) {
  console.error(`Source SQLite database not found: ${sourceDb}`);
  process.exit(1);
}

fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const destPath = path.join(backupDir, `techtovate-backup-${stamp}.sqlite`);

const db = new Database(sourceDb, { readonly: true });
try {
  await db.backup(destPath);
  const check = new Database(destPath, { readonly: true });
  const integrity = check.pragma('integrity_check', { simple: true });
  check.close();
  if (integrity !== 'ok') {
    throw new Error(`Backup integrity check failed: ${integrity}`);
  }
  console.log(JSON.stringify({ ok: true, sourceDb, destPath, integrity }));
} finally {
  db.close();
}
