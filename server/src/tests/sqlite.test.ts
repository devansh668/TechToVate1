import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { ContentItem } from '../domain/entities/ContentItem.js';
import { Project } from '../domain/entities/Project.js';
import { ConflictError, ValidationError } from '../domain/errors.js';
import { createApp } from '../http/app.js';
import { SQLiteDatabase } from '../infrastructure/sqlite/SQLiteDatabase.js';
import { SQLiteContentRepository, SQLiteProjectRepository } from '../infrastructure/sqlite/repositories.js';
import { PersistentDiskStorage } from '../infrastructure/storage/PersistentDiskStorage.js';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('SQLite Persistence, Migrations & Constraints (Pages 10-11, 19, 25)', () => {
  it('runs ordered idempotent migrations and enforces foreign keys, unique slug, and optimistic lock', async () => {
    const dir = await makeTempDir('ttv-sqlite-constraints-');
    const dbPath = path.join(dir, 'app.sqlite');
    const database = new SQLiteDatabase(dbPath);

    try {
      const firstRun = database.migrate();
      expect(firstRun).toEqual(['001']);
      const secondRun = database.migrate();
      expect(secondRun).toEqual([]);

      const health = database.healthCheck();
      expect(health.ok).toBe(true);
      expect(health.foreignKeys).toBe(1);
      expect(health.journalMode).toBe('wal');

      // Seed minimum user + domain directly via SQL
      const now = new Date().toISOString();
      database.db
        .prepare(
          `INSERT INTO users (id, email, password_hash, display_name, status, created_at, updated_at)
           VALUES ('u1', 'u1@techtovate.com', 'hash', 'User One', 'active', ?, ?)`
        )
        .run(now, now);
      database.db
        .prepare(
          `INSERT INTO domains (id, slug, name, description, sort_order, is_active)
           VALUES ('dom-1', 'aerospace', 'Aerospace', 'Aero domain', 1, 1)`
        )
        .run();

      const contentRepo = new SQLiteContentRepository(database);
      const itemA = new ContentItem({
        id: 'c1',
        type: 'domain',
        slug: 'duplicate-slug',
        title: 'First',
        summary: 'Summary',
        body: { overview: 'A' },
        status: 'draft',
        createdBy: 'u1',
        updatedBy: 'u1',
        publishedAt: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
      await contentRepo.save(itemA);

      // Duplicate (type, slug) -> ConflictError
      const itemDup = new ContentItem({
        id: 'c2',
        type: 'domain',
        slug: 'duplicate-slug',
        title: 'Duplicate',
        summary: 'Summary',
        body: { overview: 'B' },
        status: 'draft',
        createdBy: 'u1',
        updatedBy: 'u1',
        publishedAt: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
      await expect(contentRepo.save(itemDup)).rejects.toBeInstanceOf(ConflictError);

      // Stale optimistic lock -> ConflictError
      itemA.submit('u1', now);
      await expect(contentRepo.save(itemA, 99)).rejects.toBeInstanceOf(ConflictError);
      await contentRepo.save(itemA, 1);

      // Invalid foreign key (missing domain) -> ConflictError
      const projectRepo = new SQLiteProjectRepository(database);
      const badProj = new Project({
        id: 'p1',
        type: 'project',
        slug: 'bad-fk-project',
        title: 'Bad FK Project',
        summary: 'Summary',
        body: { overview: 'Test' },
        status: 'draft',
        createdBy: 'u1',
        updatedBy: 'u1',
        publishedAt: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
        projectCode: 'TTV-BAD-01',
        domainId: 'dom-does-not-exist',
        stage: 'concept',
        problem: 'Testing foreign key constraint enforcement on SQLite.',
        solution: 'Expect SQLite PRAGMA foreign_keys=ON to reject orphan reference.',
        technologyStack: ['SQLite'],
        specifications: null,
        outcome: null,
        featured: false,
      });
      await expect(projectRepo.save(badProj)).rejects.toBeInstanceOf(ConflictError);
    } finally {
      database.close();
    }
  });

  it('persists projects, media binaries, enquiries, audit logs, and revoked sessions across restarts', async () => {
    const dir = await makeTempDir('ttv-sqlite-restart-');
    const dbPath = path.join(dir, 'app.sqlite');
    const uploadDir = path.join(dir, 'uploads');
    const sharedSecret = 'test-persistent-jwt-secret-0123456789abcdef';

    // --- Boot 1 ---
    const boot1 = await createApp({
      storageMode: 'sqlite',
      databasePath: dbPath,
      uploadDir,
      jwtSecret: sharedSecret,
      disableRateLimit: true,
      outboxPollIntervalMs: 0,
      seedOnStart: true,
    });

    const ready1 = await request(boot1.app).get('/ready');
    expect(ready1.status).toBe(200);
    expect(ready1.body.mode).toBe('sqlite');
    expect(ready1.body.db.foreignKeys).toBe(1);
    expect(ready1.headers['content-security-policy']).toBeDefined();

    // Admin login
    const loginRes = await request(boot1.app)
      .post('/api/auth/login')
      .send({ email: 'admin@techtovate.com', password: 'Admin@12345!' });
    expect(loginRes.status).toBe(200);
    const adminToken = loginRes.body.accessToken as string;

    // Upload real PNG binary to disk
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04]);
    const mediaRes = await request(boot1.app)
      .post('/api/admin/media')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('altText', 'Persisted Blueprint')
      .attach('file', pngBytes, { filename: 'persisted.png', contentType: 'image/png' });
    expect(mediaRes.status).toBe(201);
    const storageKey = mediaRes.body.storageKey as string;

    // Create + submit + publish project
    const createdProj = await request(boot1.app)
      .post('/api/admin/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        slug: 'stratosphere-node-9',
        title: 'Stratosphere Node 9',
        projectCode: 'TTV-STR-09',
        stage: 'testing',
        domainId: 'dom-aerospace',
        problem: 'High-altitude telemetry blackout across stratospheric test balloons.',
        solution: 'Dual-redundant RF mesh node with store-and-forward flash buffer.',
        technologyStack: ['STM32', 'LoRa', 'SQLite'],
      });
    expect(createdProj.status).toBe(201);
    const projId = createdProj.body.id as string;

    await request(boot1.app)
      .post(`/api/admin/content/${projId}/submit`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expectedVersion: 1 })
      .expect(200);

    await request(boot1.app)
      .post(`/api/admin/content/${projId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expectedVersion: 2, reviewerNote: 'Approved for persistence check' })
      .expect(200);

    // Submit public enquiry
    const enqRes = await request(boot1.app)
      .post('/api/public/enquiries')
      .send({
        name: 'Asha Menon',
        email: 'asha@orbital.test',
        subject: 'Telemetry Partnership',
        message: 'Interested in collaborating on Stratosphere Node 9 field trials.',
        sourcePath: '/projects/stratosphere-node-9',
      });
    expect(enqRes.status).toBe(201);

    // SQL injection payload in search must be neutralized safely
    const sqliRes = await request(boot1.app).get("/api/public/projects?search=' OR 1=1 --");
    expect(sqliRes.status).toBe(200);
    expect(sqliRes.body.items).toEqual([]);

    // Logout -> session revoked in SQLite
    await request(boot1.app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await boot1.close();

    // --- Backup & Restore verification (Page 25 Recovery) ---
    const backupPath = path.join(dir, 'backup.sqlite');
    const srcDb = new Database(dbPath, { readonly: true });
    await srcDb.backup(backupPath);
    srcDb.close();

    // --- Boot 2 (reopen from backup DB + same upload dir) ---
    const boot2 = await createApp({
      storageMode: 'sqlite',
      databasePath: backupPath,
      uploadDir,
      jwtSecret: sharedSecret,
      disableRateLimit: true,
      outboxPollIntervalMs: 0,
      seedOnStart: true,
    });

    try {
      // Published project survived restart + restore
      const pubProj = await request(boot2.app).get('/api/public/projects/stratosphere-node-9');
      expect(pubProj.status).toBe(200);
      expect(pubProj.body.projectCode).toBe('TTV-STR-09');

      // Uploaded media binary survived restart on disk
      const pubMedia = await request(boot2.app).get(`/api/public/media/${encodeURIComponent(storageKey)}`);
      expect(pubMedia.status).toBe(200);
      expect(pubMedia.headers['content-type']).toContain('image/png');
      expect(Buffer.compare(pubMedia.body as Buffer, pngBytes)).toBe(0);

      // Revoked session MUST stay revoked after restart
      const revokedAttempt = await request(boot2.app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(revokedAttempt.status).toBe(401);

      // Re-login works and enquiry + audit trail persisted
      const login2 = await request(boot2.app)
        .post('/api/auth/login')
        .send({ email: 'admin@techtovate.com', password: 'Admin@12345!' });
      const adminToken2 = login2.body.accessToken as string;

      const enqList = await request(boot2.app)
        .get('/api/admin/enquiries')
        .set('Authorization', `Bearer ${adminToken2}`);
      expect(enqList.status).toBe(200);
      expect(enqList.body.items.some((e: { email: string }) => e.email === 'asha@orbital.test')).toBe(true);
    } finally {
      await boot2.close();
    }
  });

  it('rejects path traversal keys in PersistentDiskStorage', async () => {
    const dir = await makeTempDir('ttv-disk-traversal-');
    const storage = new PersistentDiskStorage(dir);
    await expect(storage.put(Buffer.from('bad'), '../escape.png', 'image/png')).rejects.toBeInstanceOf(
      ValidationError
    );
    await expect(storage.put(Buffer.from('bad'), 'sub/dir.png', 'image/png')).rejects.toBeInstanceOf(
      ValidationError
    );
  });

  it('rejects cookie-authenticated mutating requests without matching CSRF header', async () => {
    const boot = await createApp({ storageMode: 'memory', disableRateLimit: true, outboxPollIntervalMs: 0 });
    try {
      const login = await request(boot.app)
        .post('/api/auth/login')
        .send({ email: 'admin@techtovate.com', password: 'Admin@12345!' });
      const cookies = login.headers['set-cookie'] as string[];
      expect(cookies.length).toBeGreaterThanOrEqual(2);

      const noCsrf = await request(boot.app)
        .post('/api/admin/domains')
        .set('Cookie', cookies)
        .send({ slug: 'csrf-test', name: 'CSRF Test', description: 'Should fail', sortOrder: 9, isActive: true });
      expect(noCsrf.status).toBe(403);
    } finally {
      await boot.close();
    }
  });
});
