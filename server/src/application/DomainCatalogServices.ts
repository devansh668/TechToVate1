import crypto from 'node:crypto';
import { Product } from '../domain/entities/Product.js';
import { Project } from '../domain/entities/Project.js';
import { ResearchArticle } from '../domain/entities/ResearchArticle.js';
import { ConflictError, NotFoundError, ValidationError } from '../domain/errors.js';
import {
  type IAuditService,
  type IDomainRepository,
  type IMediaRepository,
  type IProductRepository,
  type IProjectRepository,
  type IResearchRepository,
  type ProductQueryFilter,
  type ProjectQueryFilter,
  type RequestContext,
  type ResearchQueryFilter,
} from '../domain/repositories.js';
import {
  type AdminProductDTO,
  type AdminProjectDTO,
  type AdminResearchDTO,
  type ContentMediaLink,
  type Page,
  type Principal,
  type ProductDTO,
  type ProjectDTO,
  type ProjectStage,
  type ResearchDTO,
  type UUID,
} from '../domain/types.js';
import { hydrateMediaLinks } from './ContentAndPublishService.js';

export class ProjectService {
  constructor(
    private readonly projectRepo: IProjectRepository,
    private readonly domainRepo: IDomainRepository,
    private readonly mediaRepo: IMediaRepository,
    private readonly audit: IAuditService
  ) {}

  private async toPublic(p: Project): Promise<ProjectDTO> {
    const dom = await this.domainRepo.findById(p.domainId);
    const dto = p.toProjectDTO(dom ? { slug: dom.slug, name: dom.name } : undefined);
    dto.media = await hydrateMediaLinks(p.mediaLinks, this.mediaRepo);
    return dto;
  }

  private async toAdmin(p: Project): Promise<AdminProjectDTO> {
    const dom = await this.domainRepo.findById(p.domainId);
    const dto = p.toAdminProjectDTO(dom ? { slug: dom.slug, name: dom.name } : undefined);
    dto.media = await hydrateMediaLinks(p.mediaLinks, this.mediaRepo);
    return dto;
  }

  async getPublishedBySlug(slug: string): Promise<ProjectDTO> {
    const project = await this.projectRepo.findPublishedBySlug(slug);
    if (!project) {
      // Never reveal draft existence (Page 12)
      throw new NotFoundError(`Project '${slug}' not found`);
    }
    return this.toPublic(project);
  }

  async listPublished(filter: ProjectQueryFilter): Promise<Page<ProjectDTO>> {
    const res = await this.projectRepo.listPublished(filter);
    const items = await Promise.all(res.items.map((p) => this.toPublic(p)));
    return { ...res, items };
  }

  async listAdmin(filter: ProjectQueryFilter): Promise<Page<AdminProjectDTO>> {
    const res = await this.projectRepo.listAdmin(filter);
    const items = await Promise.all(res.items.map((p) => this.toAdmin(p)));
    return { ...res, items };
  }

  async createDraft(
    input: {
      slug: string;
      title: string;
      summary?: string | null;
      body?: Record<string, unknown>;
      projectCode: string;
      stage: ProjectStage;
      domainId: UUID;
      problem: string;
      solution: string;
      technologyStack: string[];
      specifications?: Record<string, unknown> | null;
      outcome?: string | null;
      featured?: boolean;
      mediaLinks?: ContentMediaLink[];
    },
    principal: Principal,
    ctx: RequestContext
  ): Promise<AdminProjectDTO> {
    const now = new Date().toISOString();
    const project = new Project({
      id: crypto.randomUUID(),
      type: 'project',
      slug: input.slug,
      title: input.title,
      summary: input.summary ?? null,
      body: input.body ?? { overview: input.solution },
      status: 'draft',
      createdBy: principal.userId,
      updatedBy: principal.userId,
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      projectCode: input.projectCode,
      stage: input.stage,
      domainId: input.domainId,
      problem: input.problem,
      solution: input.solution,
      technologyStack: input.technologyStack,
      specifications: input.specifications ?? null,
      outcome: input.outcome ?? null,
      featured: Boolean(input.featured),
      mediaLinks: input.mediaLinks ?? [],
    });

    const validation = project.validateProject();
    if (!validation.valid) {
      throw new ValidationError('Invalid project fields', validation.errors);
    }

    const saved = await this.projectRepo.save(project);
    await this.audit.record({
      actorId: principal.userId,
      action: 'PROJECT_CREATE',
      entityType: 'project',
      entityId: saved.id,
      afterData: saved.toAdminProjectDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return this.toAdmin(saved);
  }

  async updateDraft(
    id: UUID,
    input: Partial<{
      slug: string;
      title: string;
      summary: string | null;
      body: Record<string, unknown>;
      projectCode: string;
      stage: ProjectStage;
      domainId: UUID;
      problem: string;
      solution: string;
      technologyStack: string[];
      specifications: Record<string, unknown> | null;
      outcome: string | null;
      featured: boolean;
      mediaLinks: ContentMediaLink[];
    }> & { expectedVersion: number },
    principal: Principal,
    ctx: RequestContext
  ): Promise<AdminProjectDTO> {
    const existing = await this.projectRepo.findById(id);
    if (!existing || existing.status === 'deleted') {
      throw new NotFoundError('Project not found');
    }
    if (existing.version !== input.expectedVersion) {
      throw new ConflictError(`Stale version conflict: expected ${input.expectedVersion}, current ${existing.version}`);
    }
    const before = existing.toAdminProjectDTO() as unknown as Record<string, unknown>;
    existing.reviseProject(input, principal.userId, new Date().toISOString());
    const saved = await this.projectRepo.save(existing, input.expectedVersion);
    await this.audit.record({
      actorId: principal.userId,
      action: 'PROJECT_UPDATE',
      entityType: 'project',
      entityId: saved.id,
      beforeData: before,
      afterData: saved.toAdminProjectDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return this.toAdmin(saved);
  }
}

export class ProductService {
  constructor(
    private readonly productRepo: IProductRepository,
    private readonly mediaRepo: IMediaRepository,
    private readonly audit: IAuditService
  ) {}

  async listPublished(filter: ProductQueryFilter): Promise<Page<ProductDTO>> {
    const res = await this.productRepo.listPublished(filter);
    const items = await Promise.all(
      res.items.map(async (p) => {
        const dto = p.toPublicDTO();
        dto.media = await hydrateMediaLinks(p.mediaLinks, this.mediaRepo);
        return dto;
      })
    );
    return { ...res, items };
  }

  async getPublishedBySlug(slug: string): Promise<ProductDTO> {
    const prod = await this.productRepo.findPublishedBySlug(slug);
    if (!prod) throw new NotFoundError(`Product '${slug}' not found`);
    const dto = prod.toPublicDTO();
    dto.media = await hydrateMediaLinks(prod.mediaLinks, this.mediaRepo);
    return dto;
  }

  async listAdmin(filter: ProductQueryFilter): Promise<Page<AdminProductDTO>> {
    const res = await this.productRepo.listAdmin(filter);
    const items = await Promise.all(
      res.items.map(async (p) => {
        const dto = p.toAdminProductDTO();
        dto.media = await hydrateMediaLinks(p.mediaLinks, this.mediaRepo);
        return dto;
      })
    );
    return { ...res, items };
  }

  async createDraft(
    input: {
      slug: string;
      title: string;
      summary?: string | null;
      body?: Record<string, unknown>;
      sku: string;
      availability: string;
      priceLabel?: string | null;
      featured?: boolean;
      mediaLinks?: ContentMediaLink[];
    },
    principal: Principal,
    ctx: RequestContext
  ): Promise<AdminProductDTO> {
    const now = new Date().toISOString();
    const product = new Product({
      id: crypto.randomUUID(),
      type: 'product',
      slug: input.slug,
      title: input.title,
      summary: input.summary ?? null,
      body: input.body ?? { description: input.summary ?? input.title },
      status: 'draft',
      createdBy: principal.userId,
      updatedBy: principal.userId,
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      sku: input.sku,
      availability: input.availability,
      priceLabel: input.priceLabel ?? null,
      featured: Boolean(input.featured),
      mediaLinks: input.mediaLinks ?? [],
    });

    const validation = product.validateForPublish();
    if (!validation.valid) {
      throw new ValidationError('Invalid product fields', validation.errors);
    }
    const saved = await this.productRepo.save(product);
    await this.audit.record({
      actorId: principal.userId,
      action: 'PRODUCT_CREATE',
      entityType: 'product',
      entityId: saved.id,
      afterData: saved.toAdminProductDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    const dto = saved.toAdminProductDTO();
    dto.media = await hydrateMediaLinks(saved.mediaLinks, this.mediaRepo);
    return dto;
  }

  async updateDraft(
    id: UUID,
    input: Partial<{
      slug: string;
      title: string;
      summary: string | null;
      body: Record<string, unknown>;
      sku: string;
      availability: string;
      priceLabel: string | null;
      featured: boolean;
      mediaLinks: ContentMediaLink[];
    }> & { expectedVersion: number },
    principal: Principal,
    ctx: RequestContext
  ): Promise<AdminProductDTO> {
    const existing = await this.productRepo.findById(id);
    if (!existing || existing.status === 'deleted') {
      throw new NotFoundError('Product not found');
    }
    if (existing.version !== input.expectedVersion) {
      throw new ConflictError(`Stale version conflict: expected ${input.expectedVersion}, current ${existing.version}`);
    }
    const before = existing.toAdminProductDTO() as unknown as Record<string, unknown>;
    existing.reviseProduct(input, principal.userId, new Date().toISOString());
    const saved = await this.productRepo.save(existing, input.expectedVersion);
    await this.audit.record({
      actorId: principal.userId,
      action: 'PRODUCT_UPDATE',
      entityType: 'product',
      entityId: saved.id,
      beforeData: before,
      afterData: saved.toAdminProductDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    const dto = saved.toAdminProductDTO();
    dto.media = await hydrateMediaLinks(saved.mediaLinks, this.mediaRepo);
    return dto;
  }
}

export class ResearchService {
  constructor(
    private readonly researchRepo: IResearchRepository,
    private readonly mediaRepo: IMediaRepository,
    private readonly audit: IAuditService
  ) {}

  async listPublished(filter: ResearchQueryFilter): Promise<Page<ResearchDTO>> {
    const res = await this.researchRepo.listPublished(filter);
    const items = await Promise.all(
      res.items.map(async (r) => {
        const dto = r.toPublicDTO();
        dto.media = await hydrateMediaLinks(r.mediaLinks, this.mediaRepo);
        return dto;
      })
    );
    return { ...res, items };
  }

  async getPublishedBySlug(slug: string): Promise<ResearchDTO> {
    const article = await this.researchRepo.findPublishedBySlug(slug);
    if (!article) throw new NotFoundError(`Research article '${slug}' not found`);
    const dto = article.toPublicDTO();
    dto.media = await hydrateMediaLinks(article.mediaLinks, this.mediaRepo);
    return dto;
  }

  async listAdmin(filter: ResearchQueryFilter): Promise<Page<AdminResearchDTO>> {
    const res = await this.researchRepo.listAdmin(filter);
    const items = await Promise.all(
      res.items.map(async (r) => {
        const dto = r.toAdminResearchDTO();
        dto.media = await hydrateMediaLinks(r.mediaLinks, this.mediaRepo);
        return dto;
      })
    );
    return { ...res, items };
  }

  async createDraft(
    input: {
      slug: string;
      title: string;
      summary?: string | null;
      body?: Record<string, unknown>;
      abstract: string;
      authors: string[];
      tags: string[];
      publishedOn?: string | null;
      mediaLinks?: ContentMediaLink[];
    },
    principal: Principal,
    ctx: RequestContext
  ): Promise<AdminResearchDTO> {
    const now = new Date().toISOString();
    const article = new ResearchArticle({
      id: crypto.randomUUID(),
      type: 'research',
      slug: input.slug,
      title: input.title,
      summary: input.summary ?? null,
      body: input.body ?? { sections: [{ heading: 'Abstract', content: input.abstract }] },
      status: 'draft',
      createdBy: principal.userId,
      updatedBy: principal.userId,
      publishedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      abstract: input.abstract,
      authors: input.authors,
      tags: input.tags,
      publishedOn: input.publishedOn ?? null,
      mediaLinks: input.mediaLinks ?? [],
    });

    const validation = article.validateMetadata();
    if (!validation.valid) {
      throw new ValidationError('Invalid research metadata', validation.errors);
    }
    const saved = await this.researchRepo.save(article);
    await this.audit.record({
      actorId: principal.userId,
      action: 'RESEARCH_CREATE',
      entityType: 'research',
      entityId: saved.id,
      afterData: saved.toAdminResearchDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    const dto = saved.toAdminResearchDTO();
    dto.media = await hydrateMediaLinks(saved.mediaLinks, this.mediaRepo);
    return dto;
  }

  async updateDraft(
    id: UUID,
    input: Partial<{
      slug: string;
      title: string;
      summary: string | null;
      body: Record<string, unknown>;
      abstract: string;
      authors: string[];
      tags: string[];
      publishedOn: string | null;
      mediaLinks: ContentMediaLink[];
    }> & { expectedVersion: number },
    principal: Principal,
    ctx: RequestContext
  ): Promise<AdminResearchDTO> {
    const existing = await this.researchRepo.findById(id);
    if (!existing || existing.status === 'deleted') {
      throw new NotFoundError('Research article not found');
    }
    if (existing.version !== input.expectedVersion) {
      throw new ConflictError(`Stale version conflict: expected ${input.expectedVersion}, current ${existing.version}`);
    }
    const before = existing.toAdminResearchDTO() as unknown as Record<string, unknown>;
    existing.reviseResearch(input, principal.userId, new Date().toISOString());
    const saved = await this.researchRepo.save(existing, input.expectedVersion);
    await this.audit.record({
      actorId: principal.userId,
      action: 'RESEARCH_UPDATE',
      entityType: 'research',
      entityId: saved.id,
      beforeData: before,
      afterData: saved.toAdminResearchDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    const dto = saved.toAdminResearchDTO();
    dto.media = await hydrateMediaLinks(saved.mediaLinks, this.mediaRepo);
    return dto;
  }
}
