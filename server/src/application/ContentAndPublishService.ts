import crypto from 'node:crypto';
import { ContentItem } from '../domain/entities/ContentItem.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';
import {
  type ContentQueryFilter,
  type IAuditService,
  type ICacheInvalidator,
  type IContentRepository,
  type IMediaRepository,
  type IProductRepository,
  type IProjectRepository,
  type IResearchRepository,
  type RequestContext,
} from '../domain/repositories.js';
import {
  type AdminContentDTO,
  type ContentMediaLink,
  type ContentType,
  type MediaDTO,
  type MediaRole,
  type Page,
  type Principal,
  type PublicContentDTO,
  type PublishResult,
  type UUID,
} from '../domain/types.js';

export interface CreateContentInput {
  type: ContentType;
  slug: string;
  title: string;
  summary?: string | null;
  body: Record<string, unknown>;
  mediaLinks?: ContentMediaLink[];
  idempotencyKey?: string;
}

export interface UpdateContentInput {
  slug?: string;
  title?: string;
  summary?: string | null;
  body?: Record<string, unknown>;
  mediaLinks?: ContentMediaLink[];
  expectedVersion: number;
}

export async function hydrateMediaLinks(
  mediaLinks: ContentMediaLink[],
  mediaRepo: IMediaRepository
): Promise<Array<MediaDTO & { role: MediaRole; sortOrder: number }>> {
  const result: Array<MediaDTO & { role: MediaRole; sortOrder: number }> = [];
  const sorted = [...mediaLinks].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const link of sorted) {
    const asset = await mediaRepo.findById(link.mediaId);
    if (asset) {
      result.push({
        ...asset.toDTO(),
        role: link.role,
        sortOrder: link.sortOrder,
      });
    }
  }
  return result;
}

export class ContentService {
  private readonly idempotencyResults = new Map<string, AdminContentDTO>();

  constructor(
    private readonly contentRepo: IContentRepository,
    private readonly mediaRepo: IMediaRepository,
    private readonly audit: IAuditService
  ) {}

  async getPublished(type: ContentType, slug: string): Promise<PublicContentDTO> {
    const item = await this.contentRepo.findPublished(type, slug);
    if (!item) {
      throw new NotFoundError(`Published ${type} '${slug}' not found`);
    }
    const dto = item.toPublicDTO();
    dto.media = await hydrateMediaLinks(item.mediaLinks, this.mediaRepo);
    return dto;
  }

  async listPublished(type: ContentType, page = 1, limit = 12): Promise<Page<PublicContentDTO>> {
    const result = await this.contentRepo.listPublished(type, page, limit);
    const items = await Promise.all(
      result.items.map(async (item) => {
        const dto = item.toPublicDTO();
        dto.media = await hydrateMediaLinks(item.mediaLinks, this.mediaRepo);
        return dto;
      })
    );
    return { ...result, items };
  }

  async listAdmin(filter: ContentQueryFilter): Promise<Page<AdminContentDTO>> {
    const result = await this.contentRepo.listAdmin(filter);
    const items = await Promise.all(
      result.items.map(async (item) => {
        const dto = item.toAdminDTO();
        dto.media = await hydrateMediaLinks(item.mediaLinks, this.mediaRepo);
        return dto;
      })
    );
    return { ...result, items };
  }

  async getAdminById(id: UUID): Promise<AdminContentDTO> {
    const item = await this.contentRepo.findById(id);
    if (!item || item.status === 'deleted') {
      throw new NotFoundError('Content item not found');
    }
    const dto = item.toAdminDTO();
    dto.media = await hydrateMediaLinks(item.mediaLinks, this.mediaRepo);
    return dto;
  }

  async createDraft(
    input: CreateContentInput,
    principal: Principal,
    ctx: RequestContext
  ): Promise<AdminContentDTO> {
    if (input.idempotencyKey && this.idempotencyResults.has(input.idempotencyKey)) {
      return this.idempotencyResults.get(input.idempotencyKey)!;
    }

    const now = new Date().toISOString();
    const item = new ContentItem({
      id: crypto.randomUUID(),
      type: input.type,
      slug: input.slug,
      title: input.title,
      summary: input.summary ?? null,
      body: input.body,
      status: 'draft',
      createdBy: principal.userId,
      updatedBy: principal.userId,
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      mediaLinks: input.mediaLinks ?? [],
    });

    const validation = item.validateForPublish();
    if (!validation.valid) {
      throw new ValidationError('Invalid content draft fields', validation.errors);
    }

    const saved = await this.contentRepo.save(item);
    await this.audit.record({
      actorId: principal.userId,
      action: 'CONTENT_CREATE',
      entityType: saved.type,
      entityId: saved.id,
      afterData: saved.toAdminDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });

    const dto = saved.toAdminDTO();
    dto.media = await hydrateMediaLinks(saved.mediaLinks, this.mediaRepo);
    if (input.idempotencyKey) {
      this.idempotencyResults.set(input.idempotencyKey, dto);
    }
    return dto;
  }

  async updateDraft(
    id: UUID,
    input: UpdateContentInput,
    principal: Principal,
    ctx: RequestContext
  ): Promise<AdminContentDTO> {
    const existing = await this.contentRepo.findById(id);
    if (!existing || existing.status === 'deleted') {
      throw new NotFoundError('Content item not found');
    }
    if (existing.version !== input.expectedVersion) {
      throw new ConflictError(
        `Stale version conflict: expected ${input.expectedVersion}, current is ${existing.version}`
      );
    }
    const before = existing.toAdminDTO() as unknown as Record<string, unknown>;
    existing.revise(
      {
        slug: input.slug,
        title: input.title,
        summary: input.summary,
        body: input.body,
        mediaLinks: input.mediaLinks,
      },
      principal.userId,
      new Date().toISOString()
    );
    const saved = await this.contentRepo.save(existing, input.expectedVersion);
    await this.audit.record({
      actorId: principal.userId,
      action: 'CONTENT_UPDATE',
      entityType: saved.type,
      entityId: saved.id,
      beforeData: before,
      afterData: saved.toAdminDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    const dto = saved.toAdminDTO();
    dto.media = await hydrateMediaLinks(saved.mediaLinks, this.mediaRepo);
    return dto;
  }
}

/**
 * Command Pattern (Page 26) + Atomic Draft -> Review -> Publish Lifecycle (Page 13, 16, 17)
 */
export class PublishService {
  constructor(
    private readonly contentRepo: IContentRepository,
    private readonly projectRepo: IProjectRepository,
    private readonly productRepo: IProductRepository,
    private readonly researchRepo: IResearchRepository,
    private readonly audit: IAuditService,
    private readonly cacheInvalidator?: ICacheInvalidator
  ) {}

  private async resolveItem(id: UUID): Promise<{
    entity: ContentItem;
    save: (expectedVersion: number) => Promise<void>;
  }> {
    const content = await this.contentRepo.findById(id);
    if (content) {
      return {
        entity: content,
        save: async (expectedVersion) => {
          await this.contentRepo.save(content, expectedVersion);
        },
      };
    }
    const project = await this.projectRepo.findById(id);
    if (project) {
      return {
        entity: project,
        save: async (expectedVersion) => {
          await this.projectRepo.save(project, expectedVersion);
        },
      };
    }
    const product = await this.productRepo.findById(id);
    if (product) {
      return {
        entity: product,
        save: async (expectedVersion) => {
          await this.productRepo.save(product, expectedVersion);
        },
      };
    }
    const research = await this.researchRepo.findById(id);
    if (research) {
      return {
        entity: research,
        save: async (expectedVersion) => {
          await this.researchRepo.save(research, expectedVersion);
        },
      };
    }
    throw new NotFoundError('Content item not found');
  }

  private assertPermission(principal: Principal, perm: Principal['permissions'][number]): void {
    if (!principal.permissions.includes(perm)) {
      throw new ForbiddenError(`Missing required permission: ${perm}`);
    }
  }

  async submitForReview(
    id: UUID,
    expectedVersion: number,
    principal: Principal,
    ctx: RequestContext
  ): Promise<PublishResult> {
    this.assertPermission(principal, 'CONTENT_EDIT');
    return this.contentRepo.transaction(async () => {
      const { entity, save } = await this.resolveItem(id);
      if (entity.version !== expectedVersion) {
        throw new ConflictError(`Stale version conflict: expected ${expectedVersion}, current ${entity.version}`);
      }
      const beforeStatus = entity.status;
      entity.submit(principal.userId, new Date().toISOString());
      await save(expectedVersion);
      await this.audit.record({
        actorId: principal.userId,
        action: 'CONTENT_SUBMIT_REVIEW',
        entityType: entity.type,
        entityId: entity.id,
        beforeData: { status: beforeStatus, version: expectedVersion },
        afterData: { status: entity.status, version: entity.version },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      return {
        id: entity.id,
        status: entity.status,
        version: entity.version,
        publishedAt: entity.publishedAt ?? entity.updatedAt,
      };
    });
  }

  async requestChanges(
    id: UUID,
    expectedVersion: number,
    note: string,
    principal: Principal,
    ctx: RequestContext
  ): Promise<PublishResult> {
    this.assertPermission(principal, 'CONTENT_REVIEW');
    if (!note || note.trim().length < 3) {
      throw new ValidationError('Reviewer note is required when requesting changes');
    }
    return this.contentRepo.transaction(async () => {
      const { entity, save } = await this.resolveItem(id);
      if (entity.version !== expectedVersion) {
        throw new ConflictError(`Stale version conflict: expected ${expectedVersion}, current ${entity.version}`);
      }
      const beforeStatus = entity.status;
      entity.requestChanges(principal.userId, note, new Date().toISOString());
      await save(expectedVersion);
      await this.audit.record({
        actorId: principal.userId,
        action: 'CONTENT_REQUEST_CHANGES',
        entityType: entity.type,
        entityId: entity.id,
        beforeData: { status: beforeStatus, version: expectedVersion },
        afterData: { status: entity.status, version: entity.version, reviewerNote: entity.reviewerNote },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      return {
        id: entity.id,
        status: entity.status,
        version: entity.version,
        publishedAt: entity.publishedAt ?? entity.updatedAt,
      };
    });
  }

  async publish(
    id: UUID,
    expectedVersion: number,
    principal: Principal,
    ctx: RequestContext,
    reviewerNote?: string
  ): Promise<PublishResult> {
    this.assertPermission(principal, 'CONTENT_PUBLISH');

    const result = await this.contentRepo.transaction(async () => {
      const { entity, save } = await this.resolveItem(id);
      if (entity.version !== expectedVersion) {
        throw new ConflictError(`Stale version conflict: expected ${expectedVersion}, current ${entity.version}`);
      }
      const beforeStatus = entity.status;
      const now = new Date().toISOString();
      entity.publish(principal.userId, now, reviewerNote);
      await save(expectedVersion);
      await this.audit.record({
        actorId: principal.userId,
        action: 'CONTENT_PUBLISH',
        entityType: entity.type,
        entityId: entity.id,
        beforeData: { status: beforeStatus, version: expectedVersion },
        afterData: {
          status: entity.status,
          version: entity.version,
          publishedAt: entity.publishedAt,
          reviewerNote: entity.reviewerNote,
        },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      return {
        type: entity.type,
        slug: entity.slug,
        dto: {
          id: entity.id,
          status: entity.status,
          version: entity.version,
          publishedAt: entity.publishedAt!,
        },
      };
    });

    // Invalidate cache ONLY after successful commit (Page 13)
    this.cacheInvalidator?.invalidate(result.type, result.slug);
    return result.dto;
  }

  async unpublish(
    id: UUID,
    expectedVersion: number,
    principal: Principal,
    ctx: RequestContext
  ): Promise<PublishResult> {
    this.assertPermission(principal, 'CONTENT_PUBLISH');
    const result = await this.contentRepo.transaction(async () => {
      const { entity, save } = await this.resolveItem(id);
      if (entity.version !== expectedVersion) {
        throw new ConflictError(`Stale version conflict: expected ${expectedVersion}, current ${entity.version}`);
      }
      const beforeStatus = entity.status;
      entity.unpublish(principal.userId, new Date().toISOString());
      await save(expectedVersion);
      await this.audit.record({
        actorId: principal.userId,
        action: 'CONTENT_UNPUBLISH',
        entityType: entity.type,
        entityId: entity.id,
        beforeData: { status: beforeStatus, version: expectedVersion },
        afterData: { status: entity.status, version: entity.version },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      return {
        type: entity.type,
        slug: entity.slug,
        dto: {
          id: entity.id,
          status: entity.status,
          version: entity.version,
          publishedAt: entity.publishedAt ?? entity.updatedAt,
        },
      };
    });
    this.cacheInvalidator?.invalidate(result.type, result.slug);
    return result.dto;
  }

  async archive(
    id: UUID,
    expectedVersion: number,
    principal: Principal,
    ctx: RequestContext
  ): Promise<PublishResult> {
    this.assertPermission(principal, 'ARCHIVE_CONTENT');
    const result = await this.contentRepo.transaction(async () => {
      const { entity, save } = await this.resolveItem(id);
      if (entity.version !== expectedVersion) {
        throw new ConflictError(`Stale version conflict: expected ${expectedVersion}, current ${entity.version}`);
      }
      const beforeStatus = entity.status;
      entity.archive(principal.userId, new Date().toISOString());
      await save(expectedVersion);
      await this.audit.record({
        actorId: principal.userId,
        action: 'CONTENT_ARCHIVE',
        entityType: entity.type,
        entityId: entity.id,
        beforeData: { status: beforeStatus, version: expectedVersion },
        afterData: { status: entity.status, version: entity.version },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      return {
        type: entity.type,
        slug: entity.slug,
        dto: {
          id: entity.id,
          status: entity.status,
          version: entity.version,
          publishedAt: entity.publishedAt ?? entity.updatedAt,
        },
      };
    });
    this.cacheInvalidator?.invalidate(result.type, result.slug);
    return result.dto;
  }

  async restore(
    id: UUID,
    expectedVersion: number,
    principal: Principal,
    ctx: RequestContext
  ): Promise<PublishResult> {
    this.assertPermission(principal, 'ARCHIVE_CONTENT');
    const result = await this.contentRepo.transaction(async () => {
      const { entity, save } = await this.resolveItem(id);
      if (entity.version !== expectedVersion) {
        throw new ConflictError(`Stale version conflict: expected ${expectedVersion}, current ${entity.version}`);
      }
      const beforeStatus = entity.status;
      entity.restore(principal.userId, new Date().toISOString());
      await save(expectedVersion);
      await this.audit.record({
        actorId: principal.userId,
        action: 'CONTENT_RESTORE',
        entityType: entity.type,
        entityId: entity.id,
        beforeData: { status: beforeStatus, version: expectedVersion },
        afterData: { status: entity.status, version: entity.version },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      return {
        type: entity.type,
        slug: entity.slug,
        dto: {
          id: entity.id,
          status: entity.status,
          version: entity.version,
          publishedAt: entity.publishedAt ?? entity.updatedAt,
        },
      };
    });
    this.cacheInvalidator?.invalidate(result.type, result.slug);
    return result.dto;
  }
}
