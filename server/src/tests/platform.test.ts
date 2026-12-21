import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  CompatibilityRuleEngine,
  evaluateMassBudget,
  evaluateMountCompatibility,
} from '../domain/configurator/CompatibilityRuleEngine.js';
import { AuditEvent } from '../domain/entities/AuditEvent.js';
import { ContentItem } from '../domain/entities/ContentItem.js';
import { ConflictError } from '../domain/errors.js';
import { LRUCache } from '../domain/lruCache.js';
import { createApp } from '../http/app.js';

describe('Unit: LRUCache (Appendix E)', () => {
  it('supports O(1) get/put, update, capacity 0, and LRU eviction', () => {
    const zero = new LRUCache<string, number>(0);
    zero.put('a', 1);
    expect(zero.get('a')).toBeUndefined();

    const cache = new LRUCache<string, number>(2);
    cache.put('a', 1);
    cache.put('b', 2);
    expect(cache.get('a')).toBe(1); // 'b' becomes LRU
    cache.put('c', 3); // evicts 'b'
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);

    cache.put('a', 10);
    expect(cache.get('a')).toBe(10);
  });
});

describe('Unit: ContentItem State Machine & Compatibility Rules', () => {
  it('enforces legal transitions Draft -> InReview -> Published -> Archived -> Published', () => {
    const now = '2026-12-16T00:00:00.000Z';
    const item = new ContentItem({
      id: 'c1',
      type: 'domain',
      slug: 'test-domain',
      title: 'Test Domain',
      summary: 'Summary',
      body: { overview: 'Details' },
      status: 'draft',
      createdBy: 'u1',
      updatedBy: 'u1',
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    expect(() => item.publish('u1', now)).toThrow(ConflictError);
    item.submit('u1', now);
    expect(item.status).toBe('in_review');
    expect(item.version).toBe(2);

    item.publish('u2', now, 'Approved');
    expect(item.status).toBe('published');
    expect(item.publishedAt).toBe(now);

    item.archive('u2', now);
    expect(item.status).toBe('archived');

    item.restore('u2', now);
    expect(item.status).toBe('published');
  });

  it('evaluates mass budget and mount compatibility deterministically', () => {
    expect(evaluateMassBudget(1000, 2000).severity).toBe('PASS');
    expect(evaluateMassBudget(1850, 2000).severity).toBe('WARN');
    expect(evaluateMassBudget(2500, 2000).severity).toBe('BLOCK');

    expect(evaluateMountCompatibility(['TTV-QR-60'], 'TTV-QR-60').severity).toBe('PASS');
    expect(evaluateMountCompatibility(['TTV-QR-60'], 'TTV-QR-120').severity).toBe('BLOCK');
  });

  it('redacts sensitive fields in AuditEvent', () => {
    const ev = new AuditEvent({
      id: 'a1',
      actorId: 'u1',
      action: 'TEST',
      entityType: 'user',
      entityId: 'u1',
      afterData: { email: 'a@b.com', password: 'secret-value', nested: { token: 'jwt-123' } },
      requestId: 'req-1',
      createdAt: '2026-12-16T00:00:00.000Z',
    });
    expect(ev.afterData?.password).toBe('[REDACTED]');
    expect((ev.afterData?.nested as Record<string, unknown>)?.token).toBe('[REDACTED]');
  });
});

describe('API Integration: Public/Admin Separation, RBAC, Lifecycle, Media & Configurator', () => {
  it('hides draft projects/content on public routes and returns 404', async () => {
    process.env.DISABLE_RATE_LIMIT = 'true';
    const { app } = await createApp();

    const health = await request(app).get('/health');
    expect(health.status).toBe(200);

    const pubProj = await request(app).get('/api/public/projects/resqdrone');
    expect(pubProj.status).toBe(200);
    expect(pubProj.body.projectCode).toBe('TTV-UAV-01');

    // Draft project must return 404
    const draftProj = await request(app).get('/api/public/projects/internal-swarm-protocol-draft');
    expect(draftProj.status).toBe(404);

    // Draft content must return 404
    const draftContent = await request(app).get('/api/public/content/domain/orbital-edge-compute-draft');
    expect(draftContent.status).toBe(404);
  });

  it('enforces RBAC (401 unauthenticated, 403 Editor publish) and optimistic locking (409)', async () => {
    process.env.DISABLE_RATE_LIMIT = 'true';
    const { app } = await createApp();

    const unauth = await request(app).get('/api/admin/content');
    expect(unauth.status).toBe(401);

    // Login as Editor
    const editorLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'editor@techtovate.com', password: 'Editor@12345!' });
    expect(editorLogin.status).toBe(200);
    const editorToken = editorLogin.body.accessToken as string;

    // Editor creates draft project
    const created = await request(app)
      .post('/api/admin/projects')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        slug: 'orbital-probe-x',
        title: 'Orbital Probe X',
        projectCode: 'TTV-ORB-10',
        stage: 'prototype',
        domainId: 'dom-aerospace',
        problem: 'Need sub-orbital telemetry verification across extreme thermal gradients.',
        solution: 'Designed modular telemetry probe with isolated bus architecture.',
        technologyStack: ['STM32H7', 'S-Band RF'],
      });
    expect(created.status).toBe(201);
    const projectId = created.body.id as string;

    // Editor submits for review (v1 -> v2)
    const submitted = await request(app)
      .post(`/api/admin/content/${projectId}/submit`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ expectedVersion: 1 });
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe('in_review');
    expect(submitted.body.version).toBe(2);

    // Editor tries to publish -> 403 Forbidden!
    const forbiddenPublish = await request(app)
      .post(`/api/admin/content/${projectId}/publish`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ expectedVersion: 2 });
    expect(forbiddenPublish.status).toBe(403);

    // Login as Reviewer
    const reviewerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'reviewer@techtovate.com', password: 'Review@12345!' });
    const reviewerToken = reviewerLogin.body.accessToken as string;

    // Stale expectedVersion -> 409 Conflict!
    const stalePublish = await request(app)
      .post(`/api/admin/content/${projectId}/publish`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ expectedVersion: 1 });
    expect(stalePublish.status).toBe(409);

    // Valid publish -> 200 and now visible publicly
    const published = await request(app)
      .post(`/api/admin/content/${projectId}/publish`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ expectedVersion: 2, reviewerNote: 'Verified' });
    expect(published.status).toBe(200);
    expect(published.body.status).toBe('published');

    const nowPublic = await request(app).get('/api/public/projects/orbital-probe-x');
    expect(nowPublic.status).toBe(200);
    expect(nowPublic.body.title).toBe('Orbital Probe X');
  });

  it('validates media magic bytes and blocks deletion of published media references', async () => {
    process.env.DISABLE_RATE_LIMIT = 'true';
    const { app } = await createApp();

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@techtovate.com', password: 'Admin@12345!' });
    const adminToken = adminLogin.body.accessToken as string;

    // Spoofed executable disguised as PNG -> 415
    const spoofed = await request(app)
      .post('/api/admin/media')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('altText', 'Malicious payload')
      .attach('file', Buffer.from('MZ\x90\x00executable'), { filename: 'evil.png', contentType: 'image/png' });
    expect(spoofed.status).toBe(415);

    // Valid PNG magic bytes -> 201
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const validUpload = await request(app)
      .post('/api/admin/media')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('altText', 'Valid schematic PNG')
      .attach('file', pngHeader, { filename: 'schematic.png', contentType: 'image/png' });
    expect(validUpload.status).toBe(201);
    expect(validUpload.body.mimeType).toBe('image/png');

    // Deleting seeded media attached to published project -> 409 Conflict
    const deleteInUse = await request(app)
      .delete('/api/admin/media/media-resqdrone')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleteInUse.status).toBe(409);
  });

  it('evaluates drone configurator server-side and converts to enquiry + outbox', async () => {
    process.env.DISABLE_RATE_LIMIT = 'true';
    const { app } = await createApp();

    // Incompatible combination: Helios VTOL + Heavy Cargo Winch -> BLOCK
    const blockedEval = await request(app)
      .post('/api/public/configurator/evaluate')
      .send({
        platformId: 'opt-plat-vtol',
        frameId: 'opt-frame-helios',
        propulsionId: 'opt-prop-400kv',
        payloadIds: ['opt-pay-winch'],
        electronicsIds: ['opt-elec-aegis', 'opt-elec-bat6s'],
      });
    expect(blockedEval.status).toBe(200);
    expect(blockedEval.body.result.overallStatus).toBe('BLOCK');
    expect(blockedEval.body.result.ruleEngineVersion).toBe(CompatibilityRuleEngine.ENGINE_VERSION);

    // Valid combination -> PASS & Enquiry conversion
    const validSelection = {
      platformId: 'opt-plat-quad',
      frameId: 'opt-frame-x4',
      propulsionId: 'opt-prop-400kv',
      payloadIds: ['opt-pay-thermal'],
      electronicsIds: ['opt-elec-aegis', 'opt-elec-bat6s', 'opt-elec-rtk'],
    };
    const passEval = await request(app).post('/api/public/configurator/evaluate').send(validSelection);
    expect(passEval.status).toBe(200);
    expect(passEval.body.result.overallStatus).toBe('PASS');

    const enquiry = await request(app)
      .post('/api/public/configurator/enquiries')
      .send({
        selection: validSelection,
        contact: {
          name: 'Nikhil Rao',
          email: 'nikhil@aerolab.io',
          organization: 'AeroLab',
          consentAccepted: true,
        },
      });
    expect(enquiry.status).toBe(201);
    expect(enquiry.body.receipt.reference).toMatch(/^TTV-ENQ-/);
    expect(enquiry.body.evaluation.overallStatus).toBe('PASS');
  });
});
