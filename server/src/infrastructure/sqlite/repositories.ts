import {
  type CompatibilityRuleRecord,
  type CompatibilityRuleType,
  type ConfigOption,
} from '../../domain/configurator/CompatibilityRuleEngine.js';
import { AuditEvent } from '../../domain/entities/AuditEvent.js';
import { ConfiguratorSession } from '../../domain/entities/ConfiguratorSession.js';
import { ContentItem } from '../../domain/entities/ContentItem.js';
import { Enquiry } from '../../domain/entities/Enquiry.js';
import { MediaAsset } from '../../domain/entities/MediaAsset.js';
import { type DomainCategory, OutboxEvent } from '../../domain/entities/OutboxEvent.js';
import { Product } from '../../domain/entities/Product.js';
import { Project } from '../../domain/entities/Project.js';
import { ResearchArticle } from '../../domain/entities/ResearchArticle.js';
import { type PermissionDefinition, type Role, User } from '../../domain/entities/User.js';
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
  type CompatibilityResult,
  type ConfiguratorCategory,
  type ConfiguratorSelection,
  type ContentMediaLink,
  type ContentStatus,
  type ContentType,
  type EnquiryStatus,
  type MediaRole,
  type OutboxStatus,
  type Page,
  type PermissionCode,
  type ProjectStage,
  type RuleSeverity,
  type UserStatus,
  type UUID,
} from '../../domain/types.js';
import { type SQLiteDatabase } from './SQLiteDatabase.js';

function paginateMeta<T>(items: T[], total: number, page = 1, limit = 12): Page<T> {
  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  return { items, total, page: safePage, limit: safeLimit, totalPages };
}

function clampPagination(page = 1, limit = 12): { safePage: number; safeLimit: number; offset: number } {
  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  return { safePage, safeLimit, offset: (safePage - 1) * safeLimit };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isSqliteConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  return typeof code === 'string' && code.startsWith('SQLITE_CONSTRAINT');
}

function rethrowConstraint(err: unknown, message: string): never {
  if (isSqliteConstraintError(err)) {
    throw new ConflictError(message);
  }
  throw err;
}

interface ContentRow {
  id: string;
  type: ContentType;
  slug: string;
  title: string;
  summary: string | null;
  body_json: string;
  status: ContentStatus;
  reviewer_note: string | null;
  created_by: string;
  updated_by: string;
  published_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

function loadMediaLinks(database: SQLiteDatabase, contentId: string): ContentMediaLink[] {
  const rows = database.db
    .prepare(
      'SELECT media_id, role, sort_order FROM content_media WHERE content_id = ? ORDER BY sort_order ASC'
    )
    .all(contentId) as Array<{ media_id: string; role: MediaRole; sort_order: number }>;
  return rows.map((r) => ({
    mediaId: r.media_id,
    role: r.role,
    sortOrder: r.sort_order,
  }));
}

function replaceMediaLinks(database: SQLiteDatabase, contentId: string, links: ContentMediaLink[]): void {
  database.db.prepare('DELETE FROM content_media WHERE content_id = ?').run(contentId);
  const insert = database.db.prepare(
    'INSERT INTO content_media (content_id, media_id, role, sort_order) VALUES (?, ?, ?, ?)'
  );
  const seen = new Set<string>();
  links.forEach((link, idx) => {
    const dedupKey = `${link.mediaId}:${link.role}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    insert.run(contentId, link.mediaId, link.role, link.sortOrder ?? idx);
  });
}

function upsertBaseContent(database: SQLiteDatabase, item: ContentItem, expectedVersion?: number): void {
  const existing = database.db
    .prepare('SELECT version FROM content_items WHERE id = ?')
    .get(item.id) as { version: number } | undefined;

  try {
    if (!existing) {
      database.db
        .prepare(
          `INSERT INTO content_items (
            id, type, slug, title, summary, body_json, status, reviewer_note,
            created_by, updated_by, published_at, version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          item.id,
          item.type,
          item.slug,
          item.title,
          item.summary,
          JSON.stringify(item.body),
          item.status,
          item.reviewerNote,
          item.createdBy,
          item.updatedBy,
          item.publishedAt,
          item.version,
          item.createdAt,
          item.updatedAt
        );
    } else if (expectedVersion !== undefined) {
      // Optimistic lock predicate (Page 13 & Page 19)
      const info = database.db
        .prepare(
          `UPDATE content_items SET
            type = ?, slug = ?, title = ?, summary = ?, body_json = ?, status = ?, reviewer_note = ?,
            updated_by = ?, published_at = ?, version = ?, updated_at = ?
           WHERE id = ? AND version = ?`
        )
        .run(
          item.type,
          item.slug,
          item.title,
          item.summary,
          JSON.stringify(item.body),
          item.status,
          item.reviewerNote,
          item.updatedBy,
          item.publishedAt,
          item.version,
          item.updatedAt,
          item.id,
          expectedVersion
        );
      if (info.changes === 0) {
        throw new ConflictError(
          `Stale version conflict: expected version ${expectedVersion}, current version is ${existing.version}`
        );
      }
    } else {
      database.db
        .prepare(
          `UPDATE content_items SET
            type = ?, slug = ?, title = ?, summary = ?, body_json = ?, status = ?, reviewer_note = ?,
            updated_by = ?, published_at = ?, version = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          item.type,
          item.slug,
          item.title,
          item.summary,
          JSON.stringify(item.body),
          item.status,
          item.reviewerNote,
          item.updatedBy,
          item.publishedAt,
          item.version,
          item.updatedAt,
          item.id
        );
    }
    replaceMediaLinks(database, item.id, item.mediaLinks);
  } catch (err) {
    rethrowConstraint(err, `Constraint violation saving ${item.type} '${item.slug}'`);
  }
}

function hydrateContentItem(database: SQLiteDatabase, row: ContentRow): ContentItem {
  return new ContentItem({
    id: row.id,
    type: row.type,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    body: safeJsonParse<Record<string, unknown>>(row.body_json, {}),
    status: row.status,
    reviewerNote: row.reviewer_note,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    publishedAt: row.published_at,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mediaLinks: loadMediaLinks(database, row.id),
  });
}

export class SQLiteContentRepository implements IContentRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async findPublished(type: ContentType, slug: string): Promise<ContentItem | null> {
    const row = this.database.db
      .prepare(
        `SELECT * FROM content_items
         WHERE type = ? AND slug = ? AND status = 'published'`
      )
      .get(type, slug) as ContentRow | undefined;
    return row ? hydrateContentItem(this.database, row) : null;
  }

  async listPublished(type: ContentType, page: number, limit: number): Promise<Page<ContentItem>> {
    const { safePage, safeLimit, offset } = clampPagination(page, limit);
    const totalRow = this.database.db
      .prepare(`SELECT COUNT(*) AS count FROM content_items WHERE type = ? AND status = 'published'`)
      .get(type) as { count: number };
    const rows = this.database.db
      .prepare(
        `SELECT * FROM content_items
         WHERE type = ? AND status = 'published'
         ORDER BY COALESCE(published_at, '') DESC
         LIMIT ? OFFSET ?`
      )
      .all(type, safeLimit, offset) as ContentRow[];
    return paginateMeta(
      rows.map((r) => hydrateContentItem(this.database, r)),
      totalRow.count,
      safePage,
      safeLimit
    );
  }

  async findById(id: UUID): Promise<ContentItem | null> {
    // Only return base content items (exclude subtype rows resolved by subtype repos in PublishService)
    const row = this.database.db
      .prepare(
        `SELECT * FROM content_items
         WHERE id = ? AND type NOT IN ('project', 'product', 'research')`
      )
      .get(id) as ContentRow | undefined;
    return row ? hydrateContentItem(this.database, row) : null;
  }

  async findByTypeAndSlug(type: ContentType, slug: string): Promise<ContentItem | null> {
    const row = this.database.db
      .prepare(
        `SELECT * FROM content_items
         WHERE type = ? AND slug = ? AND status != 'deleted'`
      )
      .get(type, slug) as ContentRow | undefined;
    return row ? hydrateContentItem(this.database, row) : null;
  }

  async listAdmin(filter: ContentQueryFilter): Promise<Page<ContentItem>> {
    const { safePage, safeLimit, offset } = clampPagination(filter.page ?? 1, filter.limit ?? 20);
    const clauses: string[] = [`status != 'deleted'`, `type NOT IN ('project', 'product', 'research')`];
    const params: unknown[] = [];

    if (filter.type) {
      clauses.push('type = ?');
      params.push(filter.type);
    }
    if (filter.status) {
      clauses.push('status = ?');
      params.push(filter.status);
    }
    if (filter.search?.trim()) {
      const q = `%${filter.search.trim().toLowerCase()}%`;
      clauses.push(`(LOWER(title) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(COALESCE(summary, '')) LIKE ?)`);
      params.push(q, q, q);
    }

    const where = clauses.join(' AND ');
    const totalRow = this.database.db
      .prepare(`SELECT COUNT(*) AS count FROM content_items WHERE ${where}`)
      .get(...params) as { count: number };
    const rows = this.database.db
      .prepare(`SELECT * FROM content_items WHERE ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`)
      .all(...params, safeLimit, offset) as ContentRow[];

    return paginateMeta(
      rows.map((r) => hydrateContentItem(this.database, r)),
      totalRow.count,
      safePage,
      safeLimit
    );
  }

  async save(item: ContentItem, expectedVersion?: number): Promise<ContentItem> {
    upsertBaseContent(this.database, item, expectedVersion);
    return item.clone();
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    return this.database.runInTransaction(work);
  }
}

interface ProjectJoinRow extends ContentRow {
  project_code: string;
  domain_id: string;
  stage: ProjectStage;
  problem: string;
  solution: string;
  tech_stack_json: string;
  specs_json: string | null;
  outcome: string | null;
  featured: number;
}

function hydrateProject(database: SQLiteDatabase, row: ProjectJoinRow): Project {
  return new Project({
    id: row.id,
    type: 'project',
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    body: safeJsonParse<Record<string, unknown>>(row.body_json, {}),
    status: row.status,
    reviewerNote: row.reviewer_note,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    publishedAt: row.published_at,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mediaLinks: loadMediaLinks(database, row.id),
    projectCode: row.project_code,
    domainId: row.domain_id,
    stage: row.stage,
    problem: row.problem,
    solution: row.solution,
    technologyStack: safeJsonParse<string[]>(row.tech_stack_json, []),
    specifications: safeJsonParse<Record<string, unknown> | null>(row.specs_json, null),
    outcome: row.outcome,
    featured: row.featured === 1,
  });
}

export class SQLiteProjectRepository implements IProjectRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async findPublishedBySlug(slug: string): Promise<Project | null> {
    const row = this.database.db
      .prepare(
        `SELECT c.*, p.project_code, p.domain_id, p.stage, p.problem, p.solution,
                p.tech_stack_json, p.specs_json, p.outcome, p.featured
         FROM content_items c
         JOIN projects p ON p.content_id = c.id
         WHERE c.type = 'project' AND c.slug = ? AND c.status = 'published'`
      )
      .get(slug) as ProjectJoinRow | undefined;
    return row ? hydrateProject(this.database, row) : null;
  }

  async findById(id: UUID): Promise<Project | null> {
    const row = this.database.db
      .prepare(
        `SELECT c.*, p.project_code, p.domain_id, p.stage, p.problem, p.solution,
                p.tech_stack_json, p.specs_json, p.outcome, p.featured
         FROM content_items c
         JOIN projects p ON p.content_id = c.id
         WHERE c.id = ?`
      )
      .get(id) as ProjectJoinRow | undefined;
    return row ? hydrateProject(this.database, row) : null;
  }

  async findByCode(projectCode: string): Promise<Project | null> {
    const row = this.database.db
      .prepare(
        `SELECT c.*, p.project_code, p.domain_id, p.stage, p.problem, p.solution,
                p.tech_stack_json, p.specs_json, p.outcome, p.featured
         FROM content_items c
         JOIN projects p ON p.content_id = c.id
         WHERE p.project_code = ? AND c.status != 'deleted'`
      )
      .get(projectCode.trim().toUpperCase()) as ProjectJoinRow | undefined;
    return row ? hydrateProject(this.database, row) : null;
  }

  async listPublished(filter: ProjectQueryFilter): Promise<Page<Project>> {
    return this.query({ ...filter, status: 'published' });
  }

  async listAdmin(filter: ProjectQueryFilter): Promise<Page<Project>> {
    return this.query(filter);
  }

  private query(filter: ProjectQueryFilter): Page<Project> {
    const { safePage, safeLimit, offset } = clampPagination(filter.page ?? 1, filter.limit ?? 12);
    const clauses: string[] = [`c.type = 'project'`, `c.status != 'deleted'`];
    const params: unknown[] = [];

    if (filter.status) {
      clauses.push('c.status = ?');
      params.push(filter.status);
    }
    if (filter.domainSlug) {
      clauses.push('d.slug = ?');
      params.push(filter.domainSlug);
    }
    if (filter.stage) {
      clauses.push('p.stage = ?');
      params.push(filter.stage);
    }
    if (filter.featured !== undefined) {
      clauses.push('p.featured = ?');
      params.push(filter.featured ? 1 : 0);
    }
    if (filter.search?.trim()) {
      const q = `%${filter.search.trim().toLowerCase()}%`;
      clauses.push(
        '(LOWER(c.title) LIKE ? OR LOWER(p.project_code) LIKE ? OR LOWER(p.tech_stack_json) LIKE ?)'
      );
      params.push(q, q, q);
    }

    // Allowlisted ORDER BY keys only (Page 20 SQL injection control)
    let orderBy = 'COALESCE(c.published_at, c.updated_at) DESC';
    if (filter.sort === 'title') {
      orderBy = 'c.title ASC';
    } else if (filter.sort === 'featured') {
      orderBy = 'p.featured DESC, COALESCE(c.published_at, c.updated_at) DESC';
    }

    const where = clauses.join(' AND ');
    const baseFrom = `FROM content_items c JOIN projects p ON p.content_id = c.id LEFT JOIN domains d ON d.id = p.domain_id`;
    const totalRow = this.database.db
      .prepare(`SELECT COUNT(*) AS count ${baseFrom} WHERE ${where}`)
      .get(...params) as { count: number };
    const rows = this.database.db
      .prepare(
        `SELECT c.*, p.project_code, p.domain_id, p.stage, p.problem, p.solution,
                p.tech_stack_json, p.specs_json, p.outcome, p.featured
         ${baseFrom}
         WHERE ${where}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`
      )
      .all(...params, safeLimit, offset) as ProjectJoinRow[];

    return paginateMeta(
      rows.map((r) => hydrateProject(this.database, r)),
      totalRow.count,
      safePage,
      safeLimit
    );
  }

  async save(project: Project, expectedVersion?: number): Promise<Project> {
    await this.database.runInTransaction(async () => {
      upsertBaseContent(this.database, project, expectedVersion);
      try {
        this.database.db
          .prepare(
            `INSERT INTO projects (
              content_id, project_code, domain_id, stage, problem, solution,
              tech_stack_json, specs_json, outcome, featured
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(content_id) DO UPDATE SET
              project_code = excluded.project_code,
              domain_id = excluded.domain_id,
              stage = excluded.stage,
              problem = excluded.problem,
              solution = excluded.solution,
              tech_stack_json = excluded.tech_stack_json,
              specs_json = excluded.specs_json,
              outcome = excluded.outcome,
              featured = excluded.featured`
          )
          .run(
            project.id,
            project.projectCode,
            project.domainId,
            project.stage,
            project.problem,
            project.solution,
            JSON.stringify(project.technologyStack),
            project.specifications ? JSON.stringify(project.specifications) : null,
            project.outcome,
            project.featured ? 1 : 0
          );
      } catch (err) {
        rethrowConstraint(err, `Constraint violation saving project '${project.projectCode}'`);
      }
    });
    return project.clone();
  }
}

interface ProductJoinRow extends ContentRow {
  sku: string;
  availability: string;
  price_label: string | null;
  featured: number;
}

function hydrateProduct(database: SQLiteDatabase, row: ProductJoinRow): Product {
  return new Product({
    id: row.id,
    type: 'product',
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    body: safeJsonParse<Record<string, unknown>>(row.body_json, {}),
    status: row.status,
    reviewerNote: row.reviewer_note,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    publishedAt: row.published_at,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mediaLinks: loadMediaLinks(database, row.id),
    sku: row.sku,
    availability: row.availability,
    priceLabel: row.price_label,
    featured: row.featured === 1,
  });
}

export class SQLiteProductRepository implements IProductRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async findPublishedBySlug(slug: string): Promise<Product | null> {
    const row = this.database.db
      .prepare(
        `SELECT c.*, pr.sku, pr.availability, pr.price_label, pr.featured
         FROM content_items c
         JOIN products pr ON pr.content_id = c.id
         WHERE c.type = 'product' AND c.slug = ? AND c.status = 'published'`
      )
      .get(slug) as ProductJoinRow | undefined;
    return row ? hydrateProduct(this.database, row) : null;
  }

  async findById(id: UUID): Promise<Product | null> {
    const row = this.database.db
      .prepare(
        `SELECT c.*, pr.sku, pr.availability, pr.price_label, pr.featured
         FROM content_items c
         JOIN products pr ON pr.content_id = c.id
         WHERE c.id = ?`
      )
      .get(id) as ProductJoinRow | undefined;
    return row ? hydrateProduct(this.database, row) : null;
  }

  async findBySku(sku: string): Promise<Product | null> {
    const row = this.database.db
      .prepare(
        `SELECT c.*, pr.sku, pr.availability, pr.price_label, pr.featured
         FROM content_items c
         JOIN products pr ON pr.content_id = c.id
         WHERE pr.sku = ? AND c.status != 'deleted'`
      )
      .get(sku.trim().toUpperCase()) as ProductJoinRow | undefined;
    return row ? hydrateProduct(this.database, row) : null;
  }

  async listPublished(filter: ProductQueryFilter): Promise<Page<Product>> {
    return this.query({ ...filter, status: 'published' });
  }

  async listAdmin(filter: ProductQueryFilter): Promise<Page<Product>> {
    return this.query(filter);
  }

  private query(filter: ProductQueryFilter): Page<Product> {
    const { safePage, safeLimit, offset } = clampPagination(filter.page ?? 1, filter.limit ?? 12);
    const clauses: string[] = [`c.type = 'product'`, `c.status != 'deleted'`];
    const params: unknown[] = [];

    if (filter.status) {
      clauses.push('c.status = ?');
      params.push(filter.status);
    }
    if (filter.availability?.trim()) {
      clauses.push('LOWER(pr.availability) LIKE ?');
      params.push(`%${filter.availability.trim().toLowerCase()}%`);
    }
    if (filter.featured !== undefined) {
      clauses.push('pr.featured = ?');
      params.push(filter.featured ? 1 : 0);
    }
    if (filter.search?.trim()) {
      const q = `%${filter.search.trim().toLowerCase()}%`;
      clauses.push(
        `(LOWER(c.title) LIKE ? OR LOWER(pr.sku) LIKE ? OR LOWER(COALESCE(c.summary, '')) LIKE ?)`
      );
      params.push(q, q, q);
    }

    const where = clauses.join(' AND ');
    const baseFrom = 'FROM content_items c JOIN products pr ON pr.content_id = c.id';
    const totalRow = this.database.db
      .prepare(`SELECT COUNT(*) AS count ${baseFrom} WHERE ${where}`)
      .get(...params) as { count: number };
    const rows = this.database.db
      .prepare(
        `SELECT c.*, pr.sku, pr.availability, pr.price_label, pr.featured
         ${baseFrom}
         WHERE ${where}
         ORDER BY pr.featured DESC, c.updated_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, safeLimit, offset) as ProductJoinRow[];

    return paginateMeta(
      rows.map((r) => hydrateProduct(this.database, r)),
      totalRow.count,
      safePage,
      safeLimit
    );
  }

  async save(product: Product, expectedVersion?: number): Promise<Product> {
    await this.database.runInTransaction(async () => {
      upsertBaseContent(this.database, product, expectedVersion);
      try {
        this.database.db
          .prepare(
            `INSERT INTO products (content_id, sku, availability, price_label, featured)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(content_id) DO UPDATE SET
               sku = excluded.sku,
               availability = excluded.availability,
               price_label = excluded.price_label,
               featured = excluded.featured`
          )
          .run(product.id, product.sku, product.availability, product.priceLabel, product.featured ? 1 : 0);
      } catch (err) {
        rethrowConstraint(err, `Constraint violation saving product SKU '${product.sku}'`);
      }
    });
    return product.clone();
  }
}

interface ResearchJoinRow extends ContentRow {
  abstract: string;
  authors_json: string;
  tags_json: string;
  published_on: string | null;
}

function hydrateResearch(database: SQLiteDatabase, row: ResearchJoinRow): ResearchArticle {
  return new ResearchArticle({
    id: row.id,
    type: 'research',
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    body: safeJsonParse<Record<string, unknown>>(row.body_json, {}),
    status: row.status,
    reviewerNote: row.reviewer_note,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    publishedAt: row.published_at,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mediaLinks: loadMediaLinks(database, row.id),
    abstract: row.abstract,
    authors: safeJsonParse<string[]>(row.authors_json, []),
    tags: safeJsonParse<string[]>(row.tags_json, []),
    publishedOn: row.published_on,
  });
}

export class SQLiteResearchRepository implements IResearchRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async findPublishedBySlug(slug: string): Promise<ResearchArticle | null> {
    const row = this.database.db
      .prepare(
        `SELECT c.*, r.abstract, r.authors_json, r.tags_json, r.published_on
         FROM content_items c
         JOIN research_articles r ON r.content_id = c.id
         WHERE c.type = 'research' AND c.slug = ? AND c.status = 'published'`
      )
      .get(slug) as ResearchJoinRow | undefined;
    return row ? hydrateResearch(this.database, row) : null;
  }

  async findById(id: UUID): Promise<ResearchArticle | null> {
    const row = this.database.db
      .prepare(
        `SELECT c.*, r.abstract, r.authors_json, r.tags_json, r.published_on
         FROM content_items c
         JOIN research_articles r ON r.content_id = c.id
         WHERE c.id = ?`
      )
      .get(id) as ResearchJoinRow | undefined;
    return row ? hydrateResearch(this.database, row) : null;
  }

  async listPublished(filter: ResearchQueryFilter): Promise<Page<ResearchArticle>> {
    return this.query({ ...filter, status: 'published' });
  }

  async listAdmin(filter: ResearchQueryFilter): Promise<Page<ResearchArticle>> {
    return this.query(filter);
  }

  private query(filter: ResearchQueryFilter): Page<ResearchArticle> {
    const { safePage, safeLimit, offset } = clampPagination(filter.page ?? 1, filter.limit ?? 12);
    const clauses: string[] = [`c.type = 'research'`, `c.status != 'deleted'`];
    const params: unknown[] = [];

    if (filter.status) {
      clauses.push('c.status = ?');
      params.push(filter.status);
    }
    if (filter.tag?.trim()) {
      clauses.push('LOWER(r.tags_json) LIKE ?');
      params.push(`%"${filter.tag.trim().toLowerCase()}"%`);
    }
    if (filter.search?.trim()) {
      const q = `%${filter.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(c.title) LIKE ? OR LOWER(r.abstract) LIKE ? OR LOWER(r.authors_json) LIKE ?)');
      params.push(q, q, q);
    }

    const where = clauses.join(' AND ');
    const baseFrom = 'FROM content_items c JOIN research_articles r ON r.content_id = c.id';
    const totalRow = this.database.db
      .prepare(`SELECT COUNT(*) AS count ${baseFrom} WHERE ${where}`)
      .get(...params) as { count: number };
    const rows = this.database.db
      .prepare(
        `SELECT c.*, r.abstract, r.authors_json, r.tags_json, r.published_on
         ${baseFrom}
         WHERE ${where}
         ORDER BY COALESCE(r.published_on, c.updated_at) DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, safeLimit, offset) as ResearchJoinRow[];

    return paginateMeta(
      rows.map((r) => hydrateResearch(this.database, r)),
      totalRow.count,
      safePage,
      safeLimit
    );
  }

  async save(article: ResearchArticle, expectedVersion?: number): Promise<ResearchArticle> {
    await this.database.runInTransaction(async () => {
      upsertBaseContent(this.database, article, expectedVersion);
      try {
        this.database.db
          .prepare(
            `INSERT INTO research_articles (content_id, abstract, authors_json, tags_json, published_on)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(content_id) DO UPDATE SET
               abstract = excluded.abstract,
               authors_json = excluded.authors_json,
               tags_json = excluded.tags_json,
               published_on = excluded.published_on`
          )
          .run(
            article.id,
            article.abstract,
            JSON.stringify(article.authors),
            JSON.stringify(article.tags),
            article.publishedOn
          );
      } catch (err) {
        rethrowConstraint(err, `Constraint violation saving research article '${article.slug}'`);
      }
    });
    return article.clone();
  }
}

export class SQLiteDomainRepository implements IDomainRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async listAll(activeOnly = false): Promise<DomainCategory[]> {
    const sql = activeOnly
      ? 'SELECT * FROM domains WHERE is_active = 1 ORDER BY sort_order ASC'
      : 'SELECT * FROM domains ORDER BY sort_order ASC';
    const rows = this.database.db.prepare(sql).all() as Array<{
      id: string;
      slug: string;
      name: string;
      description: string | null;
      sort_order: number;
      is_active: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description ?? '',
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
    }));
  }

  async findById(id: UUID): Promise<DomainCategory | null> {
    const r = this.database.db.prepare('SELECT * FROM domains WHERE id = ?').get(id) as
      | { id: string; slug: string; name: string; description: string | null; sort_order: number; is_active: number }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description ?? '',
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
    };
  }

  async findBySlug(slug: string): Promise<DomainCategory | null> {
    const r = this.database.db.prepare('SELECT * FROM domains WHERE slug = ?').get(slug) as
      | { id: string; slug: string; name: string; description: string | null; sort_order: number; is_active: number }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description ?? '',
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
    };
  }

  async save(domain: DomainCategory): Promise<DomainCategory> {
    try {
      this.database.db
        .prepare(
          `INSERT INTO domains (id, slug, name, description, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             slug = excluded.slug,
             name = excluded.name,
             description = excluded.description,
             sort_order = excluded.sort_order,
             is_active = excluded.is_active`
        )
        .run(domain.id, domain.slug, domain.name, domain.description, domain.sortOrder, domain.isActive ? 1 : 0);
    } catch (err) {
      rethrowConstraint(err, `Domain slug '${domain.slug}' already exists`);
    }
    return domain;
  }
}

export class SQLiteMediaRepository implements IMediaRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  private map(r: {
    id: string;
    storage_key: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    alt_text: string | null;
    checksum: string;
    uploaded_by: string;
    created_at: string;
  }): MediaAsset {
    return new MediaAsset({
      id: r.id,
      storageKey: r.storage_key,
      originalName: r.original_name,
      mimeType: r.mime_type,
      sizeBytes: r.size_bytes,
      altText: r.alt_text ?? '',
      checksum: r.checksum,
      uploadedBy: r.uploaded_by,
      createdAt: r.created_at,
    });
  }

  async findById(id: UUID): Promise<MediaAsset | null> {
    const r = this.database.db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as
      | Parameters<SQLiteMediaRepository['map']>[0]
      | undefined;
    return r ? this.map(r) : null;
  }

  async findByStorageKey(storageKey: string): Promise<MediaAsset | null> {
    const r = this.database.db
      .prepare('SELECT * FROM media_assets WHERE storage_key = ?')
      .get(storageKey) as Parameters<SQLiteMediaRepository['map']>[0] | undefined;
    return r ? this.map(r) : null;
  }

  async listAll(): Promise<MediaAsset[]> {
    const rows = this.database.db
      .prepare('SELECT * FROM media_assets ORDER BY created_at DESC')
      .all() as Array<Parameters<SQLiteMediaRepository['map']>[0]>;
    return rows.map((r) => this.map(r));
  }

  async save(asset: MediaAsset): Promise<MediaAsset> {
    try {
      this.database.db
        .prepare(
          `INSERT INTO media_assets (
            id, storage_key, original_name, mime_type, size_bytes, alt_text, checksum, uploaded_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            alt_text = excluded.alt_text`
        )
        .run(
          asset.id,
          asset.storageKey,
          asset.originalName,
          asset.mimeType,
          asset.sizeBytes,
          asset.altText,
          asset.checksum,
          asset.uploadedBy,
          asset.createdAt
        );
    } catch (err) {
      rethrowConstraint(err, `Constraint violation saving media '${asset.originalName}'`);
    }
    return asset;
  }

  async delete(id: UUID): Promise<void> {
    try {
      this.database.db.prepare('DELETE FROM media_assets WHERE id = ?').run(id);
    } catch (err) {
      rethrowConstraint(err, `Cannot delete media asset '${id}' while it is referenced by content`);
    }
  }

  async countPublishedReferences(mediaId: UUID): Promise<number> {
    const row = this.database.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM content_media cm
         JOIN content_items c ON c.id = cm.content_id
         WHERE cm.media_id = ? AND c.status = 'published'`
      )
      .get(mediaId) as { count: number };
    return row.count;
  }

  async countAllReferences(mediaId: UUID): Promise<number> {
    const row = this.database.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM content_media cm
         JOIN content_items c ON c.id = cm.content_id
         WHERE cm.media_id = ? AND c.status != 'deleted'`
      )
      .get(mediaId) as { count: number };
    return row.count;
  }
}

export class SQLiteUserRepository implements IUserRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  private loadRoleIds(userId: string): string[] {
    const rows = this.database.db
      .prepare('SELECT role_id FROM user_roles WHERE user_id = ?')
      .all(userId) as Array<{ role_id: string }>;
    return rows.map((r) => r.role_id);
  }

  private map(r: {
    id: string;
    email: string;
    password_hash: string;
    display_name: string;
    status: UserStatus;
    created_at: string;
    updated_at: string;
  }): User {
    return new User({
      id: r.id,
      email: r.email,
      passwordHash: r.password_hash,
      displayName: r.display_name,
      status: r.status,
      roleIds: this.loadRoleIds(r.id),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    });
  }

  async findById(id: UUID): Promise<User | null> {
    const r = this.database.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
      | Parameters<SQLiteUserRepository['map']>[0]
      | undefined;
    return r ? this.map(r) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const r = this.database.db
      .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
      .get(email.trim()) as Parameters<SQLiteUserRepository['map']>[0] | undefined;
    return r ? this.map(r) : null;
  }

  async listAll(): Promise<User[]> {
    const rows = this.database.db.prepare('SELECT * FROM users ORDER BY email ASC').all() as Array<
      Parameters<SQLiteUserRepository['map']>[0]
    >;
    return rows.map((r) => this.map(r));
  }

  async save(user: User): Promise<User> {
    await this.database.runInTransaction(async () => {
      try {
        this.database.db
          .prepare(
            `INSERT INTO users (id, email, password_hash, display_name, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               email = excluded.email,
               password_hash = excluded.password_hash,
               display_name = excluded.display_name,
               status = excluded.status,
               updated_at = excluded.updated_at`
          )
          .run(
            user.id,
            user.email,
            user.passwordHash,
            user.displayName,
            user.status,
            user.createdAt,
            user.updatedAt
          );
        this.database.db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(user.id);
        const ins = this.database.db.prepare(
          'INSERT INTO user_roles (user_id, role_id, assigned_at, assigned_by) VALUES (?, ?, ?, ?)'
        );
        for (const roleId of new Set(user.roleIds)) {
          ins.run(user.id, roleId, user.updatedAt, null);
        }
      } catch (err) {
        rethrowConstraint(err, `Email '${user.email}' is already registered or references invalid role`);
      }
    });
    return user;
  }
}

export class SQLiteRoleRepository implements IRoleRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  private loadPermissions(roleId: string): PermissionCode[] {
    const rows = this.database.db
      .prepare(
        `SELECT p.code FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
         WHERE rp.role_id = ?`
      )
      .all(roleId) as Array<{ code: PermissionCode }>;
    return rows.map((r) => r.code);
  }

  async findById(id: UUID): Promise<Role | null> {
    const r = this.database.db.prepare('SELECT * FROM roles WHERE id = ?').get(id) as
      | { id: string; name: string; description: string | null; created_at: string }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      description: r.description ?? '',
      permissions: this.loadPermissions(r.id),
      createdAt: r.created_at,
    };
  }

  async findByName(name: string): Promise<Role | null> {
    const r = this.database.db
      .prepare('SELECT * FROM roles WHERE LOWER(name) = LOWER(?)')
      .get(name.trim()) as { id: string; name: string; description: string | null; created_at: string } | undefined;
    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      description: r.description ?? '',
      permissions: this.loadPermissions(r.id),
      createdAt: r.created_at,
    };
  }

  async listRoles(): Promise<Role[]> {
    const rows = this.database.db.prepare('SELECT * FROM roles ORDER BY name ASC').all() as Array<{
      id: string;
      name: string;
      description: string | null;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description ?? '',
      permissions: this.loadPermissions(r.id),
      createdAt: r.created_at,
    }));
  }

  async savePermission(perm: PermissionDefinition): Promise<void> {
    this.database.db
      .prepare(
        `INSERT INTO permissions (id, code, description)
         VALUES (?, ?, ?)
         ON CONFLICT(code) DO UPDATE SET description = excluded.description`
      )
      .run(perm.id, perm.code, perm.description);
  }

  async saveRole(role: Role): Promise<Role> {
    await this.database.runInTransaction(async () => {
      this.database.db
        .prepare(
          `INSERT INTO roles (id, name, description, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             description = excluded.description`
        )
        .run(role.id, role.name, role.description, role.createdAt);

      this.database.db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(role.id);
      const findPerm = this.database.db.prepare('SELECT id FROM permissions WHERE code = ?');
      const ins = this.database.db.prepare(
        'INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)'
      );
      for (const code of new Set(role.permissions)) {
        const perm = findPerm.get(code) as { id: string } | undefined;
        if (perm) {
          ins.run(role.id, perm.id);
        }
      }
    });
    return { ...role, permissions: [...role.permissions] };
  }

  async listPermissions(): Promise<PermissionDefinition[]> {
    return this.database.db
      .prepare('SELECT id, code, description FROM permissions ORDER BY code ASC')
      .all() as PermissionDefinition[];
  }
}

export class SQLiteEnquiryRepository implements IEnquiryRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  private map(r: {
    id: string;
    reference: string;
    name: string;
    email: string;
    organization: string | null;
    subject: string;
    message: string;
    status: EnquiryStatus;
    source_path: string | null;
    assigned_to: string | null;
    close_reason: string | null;
    metadata_json: string | null;
    created_at: string;
    reviewed_at: string | null;
  }): Enquiry {
    return new Enquiry({
      id: r.id,
      reference: r.reference,
      name: r.name,
      email: r.email,
      organization: r.organization,
      subject: r.subject,
      message: r.message,
      status: r.status,
      sourcePath: r.source_path ?? '/contact',
      assignedTo: r.assigned_to,
      closeReason: r.close_reason,
      metadata: safeJsonParse<Record<string, unknown> | null>(r.metadata_json, null),
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at,
    });
  }

  async findById(id: UUID): Promise<Enquiry | null> {
    const r = this.database.db.prepare('SELECT * FROM enquiries WHERE id = ?').get(id) as
      | Parameters<SQLiteEnquiryRepository['map']>[0]
      | undefined;
    return r ? this.map(r) : null;
  }

  async list(filter: { status?: EnquiryStatus; page?: number; limit?: number }): Promise<Page<Enquiry>> {
    const { safePage, safeLimit, offset } = clampPagination(filter.page ?? 1, filter.limit ?? 20);
    const clauses: string[] = ['1=1'];
    const params: unknown[] = [];
    if (filter.status) {
      clauses.push('status = ?');
      params.push(filter.status);
    }
    const where = clauses.join(' AND ');
    const totalRow = this.database.db
      .prepare(`SELECT COUNT(*) AS count FROM enquiries WHERE ${where}`)
      .get(...params) as { count: number };
    const rows = this.database.db
      .prepare(`SELECT * FROM enquiries WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, safeLimit, offset) as Array<Parameters<SQLiteEnquiryRepository['map']>[0]>;
    return paginateMeta(
      rows.map((r) => this.map(r)),
      totalRow.count,
      safePage,
      safeLimit
    );
  }

  async save(enquiry: Enquiry): Promise<Enquiry> {
    this.database.db
      .prepare(
        `INSERT INTO enquiries (
          id, reference, name, email, organization, subject, message, status,
          source_path, assigned_to, close_reason, metadata_json, created_at, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          assigned_to = excluded.assigned_to,
          close_reason = excluded.close_reason,
          reviewed_at = excluded.reviewed_at`
      )
      .run(
        enquiry.id,
        enquiry.reference,
        enquiry.name,
        enquiry.email,
        enquiry.organization,
        enquiry.subject,
        enquiry.message,
        enquiry.status,
        enquiry.sourcePath,
        enquiry.assignedTo,
        enquiry.closeReason,
        enquiry.metadata ? JSON.stringify(enquiry.metadata) : null,
        enquiry.createdAt,
        enquiry.reviewedAt
      );
    return enquiry;
  }
}

export class SQLiteAuditRepository implements IAuditRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async append(event: AuditEvent): Promise<void> {
    // Append-only audit trail (Page 11)
    this.database.db
      .prepare(
        `INSERT INTO audit_events (
          id, actor_id, action, entity_type, entity_id,
          before_json, after_json, request_id, ip_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        event.id,
        event.actorId,
        event.action,
        event.entityType,
        event.entityId,
        event.beforeData ? JSON.stringify(event.beforeData) : null,
        event.afterData ? JSON.stringify(event.afterData) : null,
        event.requestId,
        event.ipHash,
        event.createdAt
      );
  }

  async list(filter: {
    entityType?: string;
    entityId?: UUID;
    actorId?: UUID;
    page?: number;
    limit?: number;
  }): Promise<Page<AuditEvent>> {
    const { safePage, safeLimit, offset } = clampPagination(filter.page ?? 1, filter.limit ?? 25);
    const clauses: string[] = ['1=1'];
    const params: unknown[] = [];
    if (filter.entityType) {
      clauses.push('entity_type = ?');
      params.push(filter.entityType);
    }
    if (filter.entityId) {
      clauses.push('entity_id = ?');
      params.push(filter.entityId);
    }
    if (filter.actorId) {
      clauses.push('actor_id = ?');
      params.push(filter.actorId);
    }
    const where = clauses.join(' AND ');
    const totalRow = this.database.db
      .prepare(`SELECT COUNT(*) AS count FROM audit_events WHERE ${where}`)
      .get(...params) as { count: number };
    const rows = this.database.db
      .prepare(`SELECT * FROM audit_events WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, safeLimit, offset) as Array<{
      id: string;
      actor_id: string | null;
      action: string;
      entity_type: string;
      entity_id: string;
      before_json: string | null;
      after_json: string | null;
      request_id: string;
      ip_hash: string | null;
      created_at: string;
    }>;

    return paginateMeta(
      rows.map(
        (r) =>
          new AuditEvent({
            id: r.id,
            actorId: r.actor_id,
            action: r.action,
            entityType: r.entity_type,
            entityId: r.entity_id,
            beforeData: safeJsonParse<Record<string, unknown> | null>(r.before_json, null),
            afterData: safeJsonParse<Record<string, unknown> | null>(r.after_json, null),
            requestId: r.request_id,
            ipHash: r.ip_hash,
            createdAt: r.created_at,
          })
      ),
      totalRow.count,
      safePage,
      safeLimit
    );
  }
}

export class SQLiteOutboxRepository implements IOutboxRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  private map(r: {
    id: string;
    event_type: string;
    payload_json: string;
    status: OutboxStatus;
    attempts: number;
    max_attempts: number;
    next_attempt_at: string;
    idempotency_key: string;
    last_error: string | null;
    message_id: string | null;
    created_at: string;
    updated_at: string;
  }): OutboxEvent {
    return new OutboxEvent({
      id: r.id,
      eventType: r.event_type,
      payload: safeJsonParse<Record<string, unknown>>(r.payload_json, {}),
      status: r.status,
      attempts: r.attempts,
      maxAttempts: r.max_attempts,
      nextAttemptAt: r.next_attempt_at,
      idempotencyKey: r.idempotency_key,
      lastError: r.last_error,
      messageId: r.message_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    });
  }

  async enqueue(event: OutboxEvent): Promise<OutboxEvent> {
    const existing = await this.findByIdempotencyKey(event.idempotencyKey);
    if (existing) return existing;
    this.database.db
      .prepare(
        `INSERT INTO outbox_events (
          id, event_type, payload_json, status, attempts, max_attempts,
          next_attempt_at, idempotency_key, last_error, message_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        event.id,
        event.eventType,
        JSON.stringify(event.payload),
        event.status,
        event.attempts,
        event.maxAttempts,
        event.nextAttemptAt,
        event.idempotencyKey,
        event.lastError,
        event.messageId,
        event.createdAt,
        event.updatedAt
      );
    return event;
  }

  async findById(id: UUID): Promise<OutboxEvent | null> {
    const r = this.database.db.prepare('SELECT * FROM outbox_events WHERE id = ?').get(id) as
      | Parameters<SQLiteOutboxRepository['map']>[0]
      | undefined;
    return r ? this.map(r) : null;
  }

  async findByIdempotencyKey(key: string): Promise<OutboxEvent | null> {
    const r = this.database.db
      .prepare('SELECT * FROM outbox_events WHERE idempotency_key = ?')
      .get(key) as Parameters<SQLiteOutboxRepository['map']>[0] | undefined;
    return r ? this.map(r) : null;
  }

  async listDue(nowIso: string, limit = 10): Promise<OutboxEvent[]> {
    const rows = this.database.db
      .prepare(
        `SELECT * FROM outbox_events
         WHERE status = 'pending' AND next_attempt_at <= ?
         ORDER BY next_attempt_at ASC
         LIMIT ?`
      )
      .all(nowIso, limit) as Array<Parameters<SQLiteOutboxRepository['map']>[0]>;
    return rows.map((r) => this.map(r));
  }

  async listAll(status?: OutboxStatus): Promise<OutboxEvent[]> {
    const rows = status
      ? (this.database.db
          .prepare('SELECT * FROM outbox_events WHERE status = ? ORDER BY created_at DESC')
          .all(status) as Array<Parameters<SQLiteOutboxRepository['map']>[0]>)
      : (this.database.db
          .prepare('SELECT * FROM outbox_events ORDER BY created_at DESC')
          .all() as Array<Parameters<SQLiteOutboxRepository['map']>[0]>);
    return rows.map((r) => this.map(r));
  }

  async save(event: OutboxEvent): Promise<OutboxEvent> {
    this.database.db
      .prepare(
        `UPDATE outbox_events SET
          status = ?, attempts = ?, next_attempt_at = ?, last_error = ?, message_id = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        event.status,
        event.attempts,
        event.nextAttemptAt,
        event.lastError,
        event.messageId,
        event.updatedAt,
        event.id
      );
    return event;
  }
}

export class SQLiteOptionRepository implements IOptionRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async listOptions(category?: ConfiguratorCategory, activeOnly = false): Promise<ConfigOption[]> {
    const clauses: string[] = ['1=1'];
    const params: unknown[] = [];
    if (category) {
      clauses.push('category = ?');
      params.push(category);
    }
    if (activeOnly) {
      clauses.push('active = 1');
    }
    const rows = this.database.db
      .prepare(`SELECT * FROM config_options WHERE ${clauses.join(' AND ')} ORDER BY code ASC`)
      .all(...params) as Array<{
      id: string;
      category: ConfiguratorCategory;
      code: string;
      label: string;
      specs_json: string;
      active: number;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      code: r.code,
      label: r.label,
      specs: safeJsonParse<Record<string, unknown>>(r.specs_json, {}),
      active: r.active === 1,
      createdAt: r.created_at,
    }));
  }

  async findOptionById(id: UUID): Promise<ConfigOption | null> {
    const r = this.database.db.prepare('SELECT * FROM config_options WHERE id = ?').get(id) as
      | {
          id: string;
          category: ConfiguratorCategory;
          code: string;
          label: string;
          specs_json: string;
          active: number;
          created_at: string;
        }
      | undefined;
    if (!r) return null;
    return {
      id: r.id,
      category: r.category,
      code: r.code,
      label: r.label,
      specs: safeJsonParse<Record<string, unknown>>(r.specs_json, {}),
      active: r.active === 1,
      createdAt: r.created_at,
    };
  }

  async saveOption(option: ConfigOption): Promise<ConfigOption> {
    try {
      this.database.db
        .prepare(
          `INSERT INTO config_options (id, category, code, label, specs_json, active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             category = excluded.category,
             code = excluded.code,
             label = excluded.label,
             specs_json = excluded.specs_json,
             active = excluded.active`
        )
        .run(
          option.id,
          option.category,
          option.code,
          option.label,
          JSON.stringify(option.specs),
          option.active ? 1 : 0,
          option.createdAt
        );
    } catch (err) {
      rethrowConstraint(err, `Option code '${option.code}' already exists in category '${option.category}'`);
    }
    return option;
  }

  async listRules(): Promise<CompatibilityRuleRecord[]> {
    const rows = this.database.db.prepare('SELECT * FROM compatibility_rules').all() as Array<{
      id: string;
      source_option_id: string;
      target_option_id: string | null;
      rule_type: CompatibilityRuleType;
      expression_json: string;
      severity: RuleSeverity;
      message: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      sourceOptionId: r.source_option_id,
      targetOptionId: r.target_option_id,
      ruleType: r.rule_type,
      expression: safeJsonParse<Record<string, unknown>>(r.expression_json, {}),
      severity: r.severity,
      message: r.message,
    }));
  }

  async saveRule(rule: CompatibilityRuleRecord): Promise<CompatibilityRuleRecord> {
    try {
      this.database.db
        .prepare(
          `INSERT INTO compatibility_rules (
            id, source_option_id, target_option_id, rule_type, expression_json, severity, message
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            source_option_id = excluded.source_option_id,
            target_option_id = excluded.target_option_id,
            rule_type = excluded.rule_type,
            expression_json = excluded.expression_json,
            severity = excluded.severity,
            message = excluded.message`
        )
        .run(
          rule.id,
          rule.sourceOptionId,
          rule.targetOptionId,
          rule.ruleType,
          JSON.stringify(rule.expression),
          rule.severity,
          rule.message
        );
    } catch (err) {
      rethrowConstraint(err, 'Compatibility rule references an invalid option ID');
    }
    return rule;
  }

  async deleteRule(id: UUID): Promise<void> {
    this.database.db.prepare('DELETE FROM compatibility_rules WHERE id = ?').run(id);
  }

  async saveSession(session: ConfiguratorSession): Promise<ConfiguratorSession> {
    this.database.db
      .prepare(
        `INSERT INTO configurator_sessions (
          id, session_key_hash, selections_json, result_json, enquiry_id, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          selections_json = excluded.selections_json,
          result_json = excluded.result_json,
          enquiry_id = excluded.enquiry_id,
          expires_at = excluded.expires_at`
      )
      .run(
        session.id,
        session.sessionKeyHash,
        JSON.stringify(session.selections),
        session.result ? JSON.stringify(session.result) : null,
        session.enquiryId,
        session.createdAt,
        session.expiresAt
      );
    return session;
  }

  async findSessionByKeyHash(keyHash: string): Promise<ConfiguratorSession | null> {
    const r = this.database.db
      .prepare('SELECT * FROM configurator_sessions WHERE session_key_hash = ? ORDER BY created_at DESC LIMIT 1')
      .get(keyHash) as
      | {
          id: string;
          session_key_hash: string;
          selections_json: string;
          result_json: string | null;
          enquiry_id: string | null;
          created_at: string;
          expires_at: string;
        }
      | undefined;
    if (!r) return null;
    return new ConfiguratorSession({
      id: r.id,
      sessionKeyHash: r.session_key_hash,
      selections: safeJsonParse<ConfiguratorSelection>(r.selections_json, {
        platformId: null,
        frameId: null,
        propulsionId: null,
        payloadIds: [],
        electronicsIds: [],
      }),
      result: safeJsonParse<CompatibilityResult | null>(r.result_json, null),
      enquiryId: r.enquiry_id,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
    });
  }
}

export class SQLiteSettingsRepository implements ISettingsRepository {
  constructor(private readonly database: SQLiteDatabase) {}

  async get(): Promise<PlatformSettings> {
    const r = this.database.db.prepare('SELECT * FROM platform_settings WHERE id = 1').get() as
      | {
          site_title: string;
          tagline: string;
          contact_email: string;
          enquiry_notification_email: string;
          maintenance_mode: number;
          configurator_enabled: number;
          public_cache_ttl_seconds: number;
          email_provider: 'mock' | 'smtp';
          updated_at: string;
          updated_by: string | null;
        }
      | undefined;
    if (!r) {
      return {
        siteTitle: 'TechToVate',
        tagline: 'Engineering Beyond Boundaries',
        contactEmail: 'engineering@techtovate.com',
        enquiryNotificationEmail: 'ops@techtovate.com',
        maintenanceMode: false,
        configuratorEnabled: true,
        publicCacheTtlSeconds: 60,
        emailProvider: 'mock',
        updatedAt: '2026-12-15T01:00:00.000Z',
        updatedBy: null,
      };
    }
    return {
      siteTitle: r.site_title,
      tagline: r.tagline,
      contactEmail: r.contact_email,
      enquiryNotificationEmail: r.enquiry_notification_email,
      maintenanceMode: r.maintenance_mode === 1,
      configuratorEnabled: r.configurator_enabled === 1,
      publicCacheTtlSeconds: r.public_cache_ttl_seconds,
      emailProvider: r.email_provider,
      updatedAt: r.updated_at,
      updatedBy: r.updated_by,
    };
  }

  async update(patch: Partial<PlatformSettings>, actorId: UUID | null): Promise<PlatformSettings> {
    const current = await this.get();
    const next: PlatformSettings = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
      updatedBy: actorId,
    };
    this.database.db
      .prepare(
        `INSERT INTO platform_settings (
          id, site_title, tagline, contact_email, enquiry_notification_email,
          maintenance_mode, configurator_enabled, public_cache_ttl_seconds,
          email_provider, updated_at, updated_by
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          site_title = excluded.site_title,
          tagline = excluded.tagline,
          contact_email = excluded.contact_email,
          enquiry_notification_email = excluded.enquiry_notification_email,
          maintenance_mode = excluded.maintenance_mode,
          configurator_enabled = excluded.configurator_enabled,
          public_cache_ttl_seconds = excluded.public_cache_ttl_seconds,
          email_provider = excluded.email_provider,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by`
      )
      .run(
        next.siteTitle,
        next.tagline,
        next.contactEmail,
        next.enquiryNotificationEmail,
        next.maintenanceMode ? 1 : 0,
        next.configuratorEnabled ? 1 : 0,
        next.publicCacheTtlSeconds,
        next.emailProvider,
        next.updatedAt,
        next.updatedBy
      );
    return next;
  }
}

export class SQLiteRevokedSessionStore {
  constructor(private readonly database: SQLiteDatabase) {}

  revoke(sessionId: string): void {
    this.database.db
      .prepare(
        `INSERT INTO revoked_sessions (session_id, revoked_at)
         VALUES (?, ?)
         ON CONFLICT(session_id) DO NOTHING`
      )
      .run(sessionId, new Date().toISOString());
  }

  isRevoked(sessionId: string): boolean {
    const row = this.database.db
      .prepare('SELECT 1 FROM revoked_sessions WHERE session_id = ?')
      .get(sessionId);
    return Boolean(row);
  }
}
