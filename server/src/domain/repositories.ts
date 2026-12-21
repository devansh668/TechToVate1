import { type CompatibilityRuleRecord, type ConfigOption } from './configurator/CompatibilityRuleEngine.js';
import { type AuditEvent, type AuditInput } from './entities/AuditEvent.js';
import { type ConfiguratorSession } from './entities/ConfiguratorSession.js';
import { type ContentItem } from './entities/ContentItem.js';
import { type Enquiry } from './entities/Enquiry.js';
import { type MediaAsset } from './entities/MediaAsset.js';
import { type DomainCategory, type OutboxEvent } from './entities/OutboxEvent.js';
import { type Product } from './entities/Product.js';
import { type Project } from './entities/Project.js';
import { type ResearchArticle } from './entities/ResearchArticle.js';
import { type PermissionDefinition, type Role, type User } from './entities/User.js';
import {
  type ConfiguratorCategory,
  type ContentStatus,
  type ContentType,
  type EnquiryStatus,
  type OutboxStatus,
  type Page,
  type Principal,
  type ProjectStage,
  type UUID,
} from './types.js';

export interface ContentQueryFilter {
  type?: ContentType;
  status?: ContentStatus;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ProjectQueryFilter {
  domainSlug?: string;
  stage?: ProjectStage;
  featured?: boolean;
  status?: ContentStatus;
  search?: string;
  sort?: 'newest' | 'featured' | 'title';
  page?: number;
  limit?: number;
}

export interface ProductQueryFilter {
  availability?: string;
  featured?: boolean;
  status?: ContentStatus;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ResearchQueryFilter {
  tag?: string;
  status?: ContentStatus;
  search?: string;
  page?: number;
  limit?: number;
}

export interface IContentRepository {
  findPublished(type: ContentType, slug: string): Promise<ContentItem | null>;
  listPublished(type: ContentType, page: number, limit: number): Promise<Page<ContentItem>>;
  findById(id: UUID): Promise<ContentItem | null>;
  findByTypeAndSlug(type: ContentType, slug: string): Promise<ContentItem | null>;
  listAdmin(filter: ContentQueryFilter): Promise<Page<ContentItem>>;
  save(item: ContentItem, expectedVersion?: number): Promise<ContentItem>;
  transaction<T>(work: () => Promise<T>): Promise<T>;
}

export interface IProjectRepository {
  findPublishedBySlug(slug: string): Promise<Project | null>;
  findById(id: UUID): Promise<Project | null>;
  findByCode(projectCode: string): Promise<Project | null>;
  listPublished(filter: ProjectQueryFilter): Promise<Page<Project>>;
  listAdmin(filter: ProjectQueryFilter): Promise<Page<Project>>;
  save(project: Project, expectedVersion?: number): Promise<Project>;
}

export interface IProductRepository {
  findPublishedBySlug(slug: string): Promise<Product | null>;
  findById(id: UUID): Promise<Product | null>;
  findBySku(sku: string): Promise<Product | null>;
  listPublished(filter: ProductQueryFilter): Promise<Page<Product>>;
  listAdmin(filter: ProductQueryFilter): Promise<Page<Product>>;
  save(product: Product, expectedVersion?: number): Promise<Product>;
}

export interface IResearchRepository {
  findPublishedBySlug(slug: string): Promise<ResearchArticle | null>;
  findById(id: UUID): Promise<ResearchArticle | null>;
  listPublished(filter: ResearchQueryFilter): Promise<Page<ResearchArticle>>;
  listAdmin(filter: ResearchQueryFilter): Promise<Page<ResearchArticle>>;
  save(article: ResearchArticle, expectedVersion?: number): Promise<ResearchArticle>;
}

export interface IDomainRepository {
  listAll(activeOnly?: boolean): Promise<DomainCategory[]>;
  findById(id: UUID): Promise<DomainCategory | null>;
  findBySlug(slug: string): Promise<DomainCategory | null>;
  save(domain: DomainCategory): Promise<DomainCategory>;
}

export interface IMediaRepository {
  findById(id: UUID): Promise<MediaAsset | null>;
  findByStorageKey(storageKey: string): Promise<MediaAsset | null>;
  listAll(): Promise<MediaAsset[]>;
  save(asset: MediaAsset): Promise<MediaAsset>;
  delete(id: UUID): Promise<void>;
  countPublishedReferences(mediaId: UUID): Promise<number>;
  countAllReferences(mediaId: UUID): Promise<number>;
}

export interface IUserRepository {
  findById(id: UUID): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  listAll(): Promise<User[]>;
  save(user: User): Promise<User>;
}

export interface IRoleRepository {
  findById(id: UUID): Promise<Role | null>;
  findByName(name: string): Promise<Role | null>;
  listRoles(): Promise<Role[]>;
  saveRole(role: Role): Promise<Role>;
  listPermissions(): Promise<PermissionDefinition[]>;
}

export interface IEnquiryRepository {
  findById(id: UUID): Promise<Enquiry | null>;
  list(filter: { status?: EnquiryStatus; page?: number; limit?: number }): Promise<Page<Enquiry>>;
  save(enquiry: Enquiry): Promise<Enquiry>;
}

export interface IAuditRepository {
  append(event: AuditEvent): Promise<void>;
  list(filter: {
    entityType?: string;
    entityId?: UUID;
    actorId?: UUID;
    page?: number;
    limit?: number;
  }): Promise<Page<AuditEvent>>;
}

export interface IOutboxRepository {
  enqueue(event: OutboxEvent): Promise<OutboxEvent>;
  findById(id: UUID): Promise<OutboxEvent | null>;
  findByIdempotencyKey(key: string): Promise<OutboxEvent | null>;
  listDue(nowIso: string, limit?: number): Promise<OutboxEvent[]>;
  listAll(status?: OutboxStatus): Promise<OutboxEvent[]>;
  save(event: OutboxEvent): Promise<OutboxEvent>;
}

export interface IOptionRepository {
  listOptions(category?: ConfiguratorCategory, activeOnly?: boolean): Promise<ConfigOption[]>;
  findOptionById(id: UUID): Promise<ConfigOption | null>;
  saveOption(option: ConfigOption): Promise<ConfigOption>;
  listRules(): Promise<CompatibilityRuleRecord[]>;
  saveRule(rule: CompatibilityRuleRecord): Promise<CompatibilityRuleRecord>;
  deleteRule(id: UUID): Promise<void>;
  saveSession(session: ConfiguratorSession): Promise<ConfiguratorSession>;
  findSessionByKeyHash(keyHash: string): Promise<ConfiguratorSession | null>;
}

export interface PlatformSettings {
  siteTitle: string;
  tagline: string;
  contactEmail: string;
  enquiryNotificationEmail: string;
  maintenanceMode: boolean;
  configuratorEnabled: boolean;
  publicCacheTtlSeconds: number;
  emailProvider: 'mock' | 'smtp';
  updatedAt: string;
  updatedBy: UUID | null;
}

export interface ISettingsRepository {
  get(): Promise<PlatformSettings>;
  update(patch: Partial<PlatformSettings>, actorId: UUID): Promise<PlatformSettings>;
}

export interface StoredFileMeta {
  key: string;
  checksum: string;
  sizeBytes: number;
}

export interface IFileStorage {
  put(buffer: Buffer, key: string, mimeType: string): Promise<StoredFileMeta>;
  getBuffer(key: string): Promise<{ buffer: Buffer; mimeType: string } | null>;
  remove(key: string): Promise<void>;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
}

export interface IEmailAdapter {
  send(message: EmailMessage): Promise<{ messageId: string }>;
}

export interface TokenPayload {
  sub: UUID;
  email: string;
  displayName: string;
  roles: string[];
  permissions: string[];
  sessionId: string;
  iat: number;
  exp: number;
}

export interface ITokenProvider {
  sign(payload: Omit<TokenPayload, 'iat' | 'exp'>, ttlSeconds: number): string;
  verify(token: string): TokenPayload;
  revokeSession(sessionId: string): void;
  isSessionRevoked(sessionId: string): boolean;
}

export interface ICacheInvalidator {
  invalidate(type?: ContentType, slug?: string): void;
}

export interface IPasswordHasher {
  hash(password: string): string;
  verify(password: string, storedHash: string): boolean;
}

export interface ISessionRevocationStore {
  revoke(sessionId: string): void;
  isRevoked(sessionId: string): boolean;
}

export interface IAuditService {
  record(input: Omit<AuditInput, 'id' | 'createdAt'>): Promise<AuditEvent>;
  list(filter: { entityType?: string; entityId?: UUID; actorId?: UUID; page?: number; limit?: number }): Promise<Page<AuditEvent>>;
}

export interface ILogger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface RequestContext {
  requestId: string;
  ipHash: string;
  principal?: Principal;
}
