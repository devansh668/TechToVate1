import { type CompatibilityRuleRecord, type ConfigOption } from '../../domain/configurator/CompatibilityRuleEngine.js';
import { AuditEvent } from '../../domain/entities/AuditEvent.js';
import { ConfiguratorSession } from '../../domain/entities/ConfiguratorSession.js';
import { ContentItem } from '../../domain/entities/ContentItem.js';
import { Enquiry } from '../../domain/entities/Enquiry.js';
import { MediaAsset } from '../../domain/entities/MediaAsset.js';
import { type DomainCategory, type OutboxEvent } from '../../domain/entities/OutboxEvent.js';
import { Product } from '../../domain/entities/Product.js';
import { Project } from '../../domain/entities/Project.js';
import { ResearchArticle } from '../../domain/entities/ResearchArticle.js';
import { type PermissionDefinition, type Role, type User } from '../../domain/entities/User.js';
import { ConflictError } from '../../domain/errors.js';
import {
  type ContentQueryFilter,
  type IAuditRepository,
  type IContentRepository,
  type IDomainRepository,
  type IEnquiryRepository,
  type IMediaRepository,
  type IOptionRepository,
  type IOutboxRepository,
  type IProductRepository,
  type IProjectRepository,
  type IResearchRepository,
  type IRoleRepository,
  type ISettingsRepository,
  type IUserRepository,
  type PlatformSettings,
  type ProductQueryFilter,
  type ProjectQueryFilter,
  type ResearchQueryFilter,
} from '../../domain/repositories.js';
import {
  type ContentType,
  type EnquiryStatus,
  type OutboxStatus,
  type Page,
  type UUID,
} from '../../domain/types.js';
import { type InMemoryStore } from './InMemoryStore.js';

function paginate<T>(items: T[], page = 1, limit = 12): Page<T> {
  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const start = (safePage - 1) * safeLimit;
  return {
    items: items.slice(start, start + safeLimit),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
  };
}

export class InMemoryContentRepository implements IContentRepository {
  constructor(private readonly store: InMemoryStore) {}

  async findPublished(type: ContentType, slug: string): Promise<ContentItem | null> {
    for (const item of this.store.contentItems.values()) {
      if (item.type === type && item.slug === slug && item.status === 'published') {
        return item;
      }
    }
    return null;
  }

  async listPublished(type: ContentType, page: number, limit: number): Promise<Page<ContentItem>> {
    const items = Array.from(this.store.contentItems.values())
      .filter((c) => c.type === type && c.status === 'published')
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
    return paginate(items, page, limit);
  }

  async findById(id: UUID): Promise<ContentItem | null> {
    return this.store.contentItems.get(id)?.clone() ?? null;
  }

  async findByTypeAndSlug(type: ContentType, slug: string): Promise<ContentItem | null> {
    for (const item of this.store.contentItems.values()) {
      if (item.type === type && item.slug === slug && item.status !== 'deleted') {
        return item;
      }
    }
    return null;
  }

  async listAdmin(filter: ContentQueryFilter): Promise<Page<ContentItem>> {
    const search = filter.search?.trim().toLowerCase();
    const items = Array.from(this.store.contentItems.values())
      .filter((c) => c.status !== 'deleted')
      .filter((c) => (!filter.type ? true : c.type === filter.type))
      .filter((c) => (!filter.status ? true : c.status === filter.status))
      .filter((c) =>
        !search
          ? true
          : c.title.toLowerCase().includes(search) ||
            c.slug.toLowerCase().includes(search) ||
            (c.summary?.toLowerCase().includes(search) ?? false)
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return paginate(items, filter.page ?? 1, filter.limit ?? 20);
  }

  async save(item: ContentItem, expectedVersion?: number): Promise<ContentItem> {
    // Enforce UQ(type, slug)
    for (const existing of this.store.contentItems.values()) {
      if (
        existing.id !== item.id &&
        existing.status !== 'deleted' &&
        existing.type === item.type &&
        existing.slug === item.slug
      ) {
        throw new ConflictError(`Content slug '${item.slug}' already exists for type '${item.type}'`);
      }
    }
    const existing = this.store.contentItems.get(item.id);
    if (existing && expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new ConflictError(
        `Stale version conflict: expected version ${expectedVersion}, current version is ${existing.version}`
      );
    }
    this.store.contentItems.set(item.id, item.clone());
    return item.clone();
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    const snap = this.store.snapshot();
    try {
      return await work();
    } catch (err) {
      this.store.restore(snap);
      throw err;
    }
  }
}

export class InMemoryProjectRepository implements IProjectRepository {
  constructor(private readonly store: InMemoryStore) {}

  async findPublishedBySlug(slug: string): Promise<Project | null> {
    for (const p of this.store.projects.values()) {
      if (p.slug === slug && p.status === 'published') {
        return p;
      }
    }
    return null;
  }

  async findById(id: UUID): Promise<Project | null> {
    return this.store.projects.get(id)?.clone() ?? null;
  }

  async findByCode(projectCode: string): Promise<Project | null> {
    const code = projectCode.trim().toUpperCase();
    for (const p of this.store.projects.values()) {
      if (p.projectCode === code && p.status !== 'deleted') {
        return p;
      }
    }
    return null;
  }

  async listPublished(filter: ProjectQueryFilter): Promise<Page<Project>> {
    return this.query({ ...filter, status: 'published' });
  }

  async listAdmin(filter: ProjectQueryFilter): Promise<Page<Project>> {
    return this.query(filter);
  }

  private query(filter: ProjectQueryFilter): Page<Project> {
    const search = filter.search?.trim().toLowerCase();
    let domainIdFilter: string | undefined;
    if (filter.domainSlug) {
      const dom = Array.from(this.store.domains.values()).find((d) => d.slug === filter.domainSlug);
      domainIdFilter = dom?.id ?? '__NO_MATCH__';
    }

    const items = Array.from(this.store.projects.values())
      .filter((p) => p.status !== 'deleted')
      .filter((p) => (!filter.status ? true : p.status === filter.status))
      .filter((p) => (!domainIdFilter ? true : p.domainId === domainIdFilter))
      .filter((p) => (!filter.stage ? true : p.stage === filter.stage))
      .filter((p) => (filter.featured === undefined ? true : p.featured === filter.featured))
      .filter((p) =>
        !search
          ? true
          : p.title.toLowerCase().includes(search) ||
            p.projectCode.toLowerCase().includes(search) ||
            p.technologyStack.some((t) => t.toLowerCase().includes(search))
      );

    items.sort((a, b) => {
      if (filter.sort === 'title') return a.title.localeCompare(b.title);
      if (filter.sort === 'featured') {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
      }
      return (b.publishedAt ?? b.updatedAt).localeCompare(a.publishedAt ?? a.updatedAt);
    });

    return paginate(items, filter.page ?? 1, filter.limit ?? 12);
  }

  async save(project: Project, expectedVersion?: number): Promise<Project> {
    for (const existing of this.store.projects.values()) {
      if (existing.id === project.id || existing.status === 'deleted') continue;
      if (existing.slug === project.slug) {
        throw new ConflictError(`Project slug '${project.slug}' already exists`);
      }
      if (existing.projectCode === project.projectCode) {
        throw new ConflictError(`Project code '${project.projectCode}' already exists`);
      }
    }
    if (!this.store.domains.has(project.domainId)) {
      throw new ConflictError(`Referenced domain '${project.domainId}' does not exist`);
    }
    const existing = this.store.projects.get(project.id);
    if (existing && expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new ConflictError(
        `Stale version conflict: expected ${expectedVersion}, current ${existing.version}`
      );
    }
    this.store.projects.set(project.id, project.clone());
    return project.clone();
  }
}

export class InMemoryProductRepository implements IProductRepository {
  constructor(private readonly store: InMemoryStore) {}

  async findPublishedBySlug(slug: string): Promise<Product | null> {
    for (const p of this.store.products.values()) {
      if (p.slug === slug && p.status === 'published') return p;
    }
    return null;
  }

  async findById(id: UUID): Promise<Product | null> {
    return this.store.products.get(id)?.clone() ?? null;
  }

  async findBySku(sku: string): Promise<Product | null> {
    const clean = sku.trim().toUpperCase();
    for (const p of this.store.products.values()) {
      if (p.sku === clean && p.status !== 'deleted') return p;
    }
    return null;
  }

  async listPublished(filter: ProductQueryFilter): Promise<Page<Product>> {
    return this.query({ ...filter, status: 'published' });
  }

  async listAdmin(filter: ProductQueryFilter): Promise<Page<Product>> {
    return this.query(filter);
  }

  private query(filter: ProductQueryFilter): Page<Product> {
    const search = filter.search?.trim().toLowerCase();
    const avail = filter.availability?.trim().toLowerCase();
    const items = Array.from(this.store.products.values())
      .filter((p) => p.status !== 'deleted')
      .filter((p) => (!filter.status ? true : p.status === filter.status))
      .filter((p) => (!avail ? true : p.availability.toLowerCase().includes(avail)))
      .filter((p) => (filter.featured === undefined ? true : p.featured === filter.featured))
      .filter((p) =>
        !search
          ? true
          : p.title.toLowerCase().includes(search) ||
            p.sku.toLowerCase().includes(search) ||
            (p.summary?.toLowerCase().includes(search) ?? false)
      )
      .sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
    return paginate(items, filter.page ?? 1, filter.limit ?? 12);
  }

  async save(product: Product, expectedVersion?: number): Promise<Product> {
    for (const existing of this.store.products.values()) {
      if (existing.id === product.id || existing.status === 'deleted') continue;
      if (existing.slug === product.slug) {
        throw new ConflictError(`Product slug '${product.slug}' already exists`);
      }
      if (existing.sku === product.sku) {
        throw new ConflictError(`Product SKU '${product.sku}' already exists`);
      }
    }
    const existing = this.store.products.get(product.id);
    if (existing && expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new ConflictError(`Stale version conflict: expected ${expectedVersion}, current ${existing.version}`);
    }
    this.store.products.set(product.id, product.clone());
    return product.clone();
  }
}

export class InMemoryResearchRepository implements IResearchRepository {
  constructor(private readonly store: InMemoryStore) {}

  async findPublishedBySlug(slug: string): Promise<ResearchArticle | null> {
    for (const r of this.store.research.values()) {
      if (r.slug === slug && r.status === 'published') return r;
    }
    return null;
  }

  async findById(id: UUID): Promise<ResearchArticle | null> {
    return this.store.research.get(id)?.clone() ?? null;
  }

  async listPublished(filter: ResearchQueryFilter): Promise<Page<ResearchArticle>> {
    return this.query({ ...filter, status: 'published' });
  }

  async listAdmin(filter: ResearchQueryFilter): Promise<Page<ResearchArticle>> {
    return this.query(filter);
  }

  private query(filter: ResearchQueryFilter): Page<ResearchArticle> {
    const tag = filter.tag?.trim().toLowerCase();
    const search = filter.search?.trim().toLowerCase();
    const items = Array.from(this.store.research.values())
      .filter((r) => r.status !== 'deleted')
      .filter((r) => (!filter.status ? true : r.status === filter.status))
      .filter((r) => (!tag ? true : r.tags.includes(tag)))
      .filter((r) =>
        !search
          ? true
          : r.title.toLowerCase().includes(search) ||
            r.abstract.toLowerCase().includes(search) ||
            r.authors.some((a) => a.toLowerCase().includes(search))
      )
      .sort((a, b) => (b.publishedOn ?? b.updatedAt).localeCompare(a.publishedOn ?? a.updatedAt));
    return paginate(items, filter.page ?? 1, filter.limit ?? 12);
  }

  async save(article: ResearchArticle, expectedVersion?: number): Promise<ResearchArticle> {
    for (const existing of this.store.research.values()) {
      if (existing.id === article.id || existing.status === 'deleted') continue;
      if (existing.slug === article.slug) {
        throw new ConflictError(`Research slug '${article.slug}' already exists`);
      }
    }
    const existing = this.store.research.get(article.id);
    if (existing && expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new ConflictError(`Stale version conflict: expected ${expectedVersion}, current ${existing.version}`);
    }
    this.store.research.set(article.id, article.clone());
    return article.clone();
  }
}

export class InMemoryDomainRepository implements IDomainRepository {
  constructor(private readonly store: InMemoryStore) {}

  async listAll(activeOnly = false): Promise<DomainCategory[]> {
    return Array.from(this.store.domains.values())
      .filter((d) => (!activeOnly ? true : d.isActive))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async findById(id: UUID): Promise<DomainCategory | null> {
    return this.store.domains.get(id) ?? null;
  }

  async findBySlug(slug: string): Promise<DomainCategory | null> {
    for (const d of this.store.domains.values()) {
      if (d.slug === slug) return d;
    }
    return null;
  }

  async save(domain: DomainCategory): Promise<DomainCategory> {
    for (const existing of this.store.domains.values()) {
      if (existing.id !== domain.id && existing.slug === domain.slug) {
        throw new ConflictError(`Domain slug '${domain.slug}' already exists`);
      }
    }
    this.store.domains.set(domain.id, { ...domain });
    return domain;
  }
}

export class InMemoryMediaRepository implements IMediaRepository {
  constructor(private readonly store: InMemoryStore) {}

  async findById(id: UUID): Promise<MediaAsset | null> {
    return this.store.mediaAssets.get(id) ?? null;
  }

  async findByStorageKey(storageKey: string): Promise<MediaAsset | null> {
    for (const m of this.store.mediaAssets.values()) {
      if (m.storageKey === storageKey) return m;
    }
    return null;
  }

  async listAll(): Promise<MediaAsset[]> {
    return Array.from(this.store.mediaAssets.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  async save(asset: MediaAsset): Promise<MediaAsset> {
    this.store.mediaAssets.set(asset.id, asset);
    return asset;
  }

  async delete(id: UUID): Promise<void> {
    this.store.mediaAssets.delete(id);
  }

  private allContentHolders(): ContentItem[] {
    return [
      ...this.store.contentItems.values(),
      ...this.store.projects.values(),
      ...this.store.products.values(),
      ...this.store.research.values(),
    ];
  }

  async countPublishedReferences(mediaId: UUID): Promise<number> {
    let count = 0;
    for (const item of this.allContentHolders()) {
      if (item.status === 'published' && item.mediaLinks.some((m) => m.mediaId === mediaId)) {
        count++;
      }
    }
    return count;
  }

  async countAllReferences(mediaId: UUID): Promise<number> {
    let count = 0;
    for (const item of this.allContentHolders()) {
      if (item.status !== 'deleted' && item.mediaLinks.some((m) => m.mediaId === mediaId)) {
        count++;
      }
    }
    return count;
  }
}

export class InMemoryUserRepository implements IUserRepository {
  constructor(private readonly store: InMemoryStore) {}

  async findById(id: UUID): Promise<User | null> {
    return this.store.users.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const norm = email.trim().toLowerCase();
    for (const u of this.store.users.values()) {
      if (u.email === norm) return u;
    }
    return null;
  }

  async listAll(): Promise<User[]> {
    return Array.from(this.store.users.values()).sort((a, b) => a.email.localeCompare(b.email));
  }

  async save(user: User): Promise<User> {
    for (const existing of this.store.users.values()) {
      if (existing.id !== user.id && existing.email === user.email) {
        throw new ConflictError(`Email '${user.email}' is already registered`);
      }
    }
    this.store.users.set(user.id, user);
    return user;
  }
}

export class InMemoryRoleRepository implements IRoleRepository {
  constructor(private readonly store: InMemoryStore) {}

  async findById(id: UUID): Promise<Role | null> {
    return this.store.roles.get(id) ?? null;
  }

  async findByName(name: string): Promise<Role | null> {
    const norm = name.trim().toLowerCase();
    for (const r of this.store.roles.values()) {
      if (r.name.toLowerCase() === norm) return r;
    }
    return null;
  }

  async listRoles(): Promise<Role[]> {
    return Array.from(this.store.roles.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  async saveRole(role: Role): Promise<Role> {
    this.store.roles.set(role.id, { ...role, permissions: [...role.permissions] });
    return role;
  }

  async listPermissions(): Promise<PermissionDefinition[]> {
    return Array.from(this.store.permissions.values());
  }
}

export class InMemoryEnquiryRepository implements IEnquiryRepository {
  constructor(private readonly store: InMemoryStore) {}

  async findById(id: UUID): Promise<Enquiry | null> {
    return this.store.enquiries.get(id) ?? null;
  }

  async list(filter: { status?: EnquiryStatus; page?: number; limit?: number }): Promise<Page<Enquiry>> {
    const items = Array.from(this.store.enquiries.values())
      .filter((e) => (!filter.status ? true : e.status === filter.status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return paginate(items, filter.page ?? 1, filter.limit ?? 20);
  }

  async save(enquiry: Enquiry): Promise<Enquiry> {
    this.store.enquiries.set(enquiry.id, enquiry);
    return enquiry;
  }
}

export class InMemoryAuditRepository implements IAuditRepository {
  constructor(private readonly store: InMemoryStore) {}

  async append(event: AuditEvent): Promise<void> {
    // Append-only audit log (Page 11)
    this.store.auditEvents.push(event);
  }

  async list(filter: {
    entityType?: string;
    entityId?: UUID;
    actorId?: UUID;
    page?: number;
    limit?: number;
  }): Promise<Page<AuditEvent>> {
    const items = [...this.store.auditEvents]
      .filter((a) => (!filter.entityType ? true : a.entityType === filter.entityType))
      .filter((a) => (!filter.entityId ? true : a.entityId === filter.entityId))
      .filter((a) => (!filter.actorId ? true : a.actorId === filter.actorId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return paginate(items, filter.page ?? 1, filter.limit ?? 25);
  }
}

export class InMemoryOutboxRepository implements IOutboxRepository {
  constructor(private readonly store: InMemoryStore) {}

  async enqueue(event: OutboxEvent): Promise<OutboxEvent> {
    for (const existing of this.store.outboxEvents.values()) {
      if (existing.idempotencyKey === event.idempotencyKey) {
        return existing;
      }
    }
    this.store.outboxEvents.set(event.id, event);
    return event;
  }

  async findById(id: UUID): Promise<OutboxEvent | null> {
    return this.store.outboxEvents.get(id) ?? null;
  }

  async findByIdempotencyKey(key: string): Promise<OutboxEvent | null> {
    for (const ev of this.store.outboxEvents.values()) {
      if (ev.idempotencyKey === key) return ev;
    }
    return null;
  }

  async listDue(nowIso: string, limit = 10): Promise<OutboxEvent[]> {
    return Array.from(this.store.outboxEvents.values())
      .filter((e) => e.status === 'pending' && e.nextAttemptAt <= nowIso)
      .sort((a, b) => a.nextAttemptAt.localeCompare(b.nextAttemptAt))
      .slice(0, limit);
  }

  async listAll(status?: OutboxStatus): Promise<OutboxEvent[]> {
    return Array.from(this.store.outboxEvents.values())
      .filter((e) => (!status ? true : e.status === status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async save(event: OutboxEvent): Promise<OutboxEvent> {
    this.store.outboxEvents.set(event.id, event);
    return event;
  }
}

export class InMemoryOptionRepository implements IOptionRepository {
  constructor(private readonly store: InMemoryStore) {}

  async listOptions(category?: ConfigOption['category'], activeOnly = false): Promise<ConfigOption[]> {
    return Array.from(this.store.configOptions.values())
      .filter((o) => (!category ? true : o.category === category))
      .filter((o) => (!activeOnly ? true : o.active))
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  async findOptionById(id: UUID): Promise<ConfigOption | null> {
    return this.store.configOptions.get(id) ?? null;
  }

  async saveOption(option: ConfigOption): Promise<ConfigOption> {
    for (const existing of this.store.configOptions.values()) {
      if (existing.id !== option.id && existing.category === option.category && existing.code === option.code) {
        throw new ConflictError(`Option code '${option.code}' already exists in category '${option.category}'`);
      }
    }
    this.store.configOptions.set(option.id, structuredClone(option));
    return option;
  }

  async listRules(): Promise<CompatibilityRuleRecord[]> {
    return Array.from(this.store.compatibilityRules.values());
  }

  async saveRule(rule: CompatibilityRuleRecord): Promise<CompatibilityRuleRecord> {
    this.store.compatibilityRules.set(rule.id, structuredClone(rule));
    return rule;
  }

  async deleteRule(id: UUID): Promise<void> {
    this.store.compatibilityRules.delete(id);
  }

  async saveSession(session: ConfiguratorSession): Promise<ConfiguratorSession> {
    this.store.configuratorSessions.set(session.id, session);
    return session;
  }

  async findSessionByKeyHash(keyHash: string): Promise<ConfiguratorSession | null> {
    for (const s of this.store.configuratorSessions.values()) {
      if (s.sessionKeyHash === keyHash) return s;
    }
    return null;
  }
}

export class InMemorySettingsRepository implements ISettingsRepository {
  constructor(private readonly store: InMemoryStore) {}

  async get(): Promise<PlatformSettings> {
    return { ...this.store.settings };
  }

  async update(patch: Partial<PlatformSettings>, actorId: UUID): Promise<PlatformSettings> {
    this.store.settings = {
      ...this.store.settings,
      ...patch,
      updatedAt: new Date().toISOString(),
      updatedBy: actorId,
    };
    return { ...this.store.settings };
  }
}
