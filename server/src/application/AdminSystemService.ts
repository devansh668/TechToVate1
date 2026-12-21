import crypto from 'node:crypto';
import {
  type CompatibilityRuleRecord,
  type CompatibilityRuleType,
  type ConfigOption,
} from '../domain/configurator/CompatibilityRuleEngine.js';
import { type DomainCategory } from '../domain/entities/OutboxEvent.js';
import { type Role, User } from '../domain/entities/User.js';
import { NotFoundError, ValidationError } from '../domain/errors.js';
import {
  type IAuditService,
  type IContentRepository,
  type IDomainRepository,
  type IEnquiryRepository,
  type IMediaRepository,
  type IOptionRepository,
  type IOutboxRepository,
  type IPasswordHasher,
  type IProductRepository,
  type IProjectRepository,
  type IResearchRepository,
  type IRoleRepository,
  type ISettingsRepository,
  type IUserRepository,
  type PlatformSettings,
  type RequestContext,
} from '../domain/repositories.js';
import {
  type ConfiguratorCategory,
  type PermissionCode,
  type Principal,
  type RuleSeverity,
  type UserStatus,
  type UUID,
  normalizeSlug,
  sanitizeJsonValue,
  sanitizeString,
} from '../domain/types.js';

export class AdminSystemService {
  constructor(
    private readonly domainRepo: IDomainRepository,
    private readonly userRepo: IUserRepository,
    private readonly roleRepo: IRoleRepository,
    private readonly settingsRepo: ISettingsRepository,
    private readonly optionRepo: IOptionRepository,
    private readonly contentRepo: IContentRepository,
    private readonly projectRepo: IProjectRepository,
    private readonly productRepo: IProductRepository,
    private readonly researchRepo: IResearchRepository,
    private readonly mediaRepo: IMediaRepository,
    private readonly enquiryRepo: IEnquiryRepository,
    private readonly outboxRepo: IOutboxRepository,
    private readonly audit: IAuditService,
    private readonly passwordHasher: IPasswordHasher
  ) {}

  async getOverviewStats() {
    const [contents, projects, products, research, media, enquiries, outbox, domains] = await Promise.all([
      this.contentRepo.listAdmin({ page: 1, limit: 100 }),
      this.projectRepo.listAdmin({ page: 1, limit: 100 }),
      this.productRepo.listAdmin({ page: 1, limit: 100 }),
      this.researchRepo.listAdmin({ page: 1, limit: 100 }),
      this.mediaRepo.listAll(),
      this.enquiryRepo.list({ page: 1, limit: 100 }),
      this.outboxRepo.listAll(),
      this.domainRepo.listAll(false),
    ]);

    const allItems = [
      ...contents.items.map((c) => ({ id: c.id, type: c.type, title: c.title, status: c.status, updatedAt: c.updatedAt, version: c.version })),
      ...projects.items.map((p) => ({ id: p.id, type: p.type, title: p.title, status: p.status, updatedAt: p.updatedAt, version: p.version })),
      ...products.items.map((p) => ({ id: p.id, type: p.type, title: p.title, status: p.status, updatedAt: p.updatedAt, version: p.version })),
      ...research.items.map((r) => ({ id: r.id, type: r.type, title: r.title, status: r.status, updatedAt: r.updatedAt, version: r.version })),
    ];

    return {
      counts: {
        publishedTotal: allItems.filter((i) => i.status === 'published').length,
        draftsTotal: allItems.filter((i) => i.status === 'draft').length,
        inReviewTotal: allItems.filter((i) => i.status === 'in_review').length,
        archivedTotal: allItems.filter((i) => i.status === 'archived').length,
        projectsTotal: projects.total,
        productsTotal: products.total,
        researchTotal: research.total,
        domainsTotal: domains.length,
        mediaTotal: media.length,
        newEnquiries: enquiries.items.filter((e) => e.status === 'new').length,
        totalEnquiries: enquiries.total,
        outboxPending: outbox.filter((o) => o.status === 'pending').length,
        outboxDeadLetter: outbox.filter((o) => o.status === 'dead_letter').length,
      },
      reviewQueue: allItems.filter((i) => i.status === 'in_review'),
      recentItems: allItems.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8),
    };
  }

  // Domains
  async listDomains(activeOnly = false) {
    return this.domainRepo.listAll(activeOnly);
  }

  async saveDomain(
    input: { id?: UUID; slug: string; name: string; description: string; sortOrder: number; isActive: boolean },
    principal: Principal,
    ctx: RequestContext
  ): Promise<DomainCategory> {
    const existing = input.id ? await this.domainRepo.findById(input.id) : null;
    const domain: DomainCategory = {
      id: existing?.id ?? crypto.randomUUID(),
      slug: normalizeSlug(input.slug),
      name: sanitizeString(input.name),
      description: sanitizeString(input.description),
      sortOrder: Number(input.sortOrder) || 1,
      isActive: Boolean(input.isActive),
    };
    if (!domain.slug || !domain.name) {
      throw new ValidationError('Domain slug and name are required');
    }
    const saved = await this.domainRepo.save(domain);
    await this.audit.record({
      actorId: principal.userId,
      action: existing ? 'DOMAIN_UPDATE' : 'DOMAIN_CREATE',
      entityType: 'domain',
      entityId: saved.id,
      beforeData: existing as unknown as Record<string, unknown> | null,
      afterData: saved as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return saved;
  }

  // Users
  async listUsers() {
    const [users, roles] = await Promise.all([this.userRepo.listAll(), this.roleRepo.listRoles()]);
    const roleMap = new Map(roles.map((r) => [r.id, r]));
    return users.map((u) => ({
      ...u.toSafeDTO(),
      roles: u.roleIds.map((rid) => roleMap.get(rid)?.name ?? rid),
    }));
  }

  async createUser(
    input: { email: string; password: string; displayName: string; roleIds: UUID[] },
    principal: Principal,
    ctx: RequestContext
  ) {
    if (!input.email || !input.password || input.password.length < 8) {
      throw new ValidationError('Valid email and password (min 8 chars) are required');
    }
    const now = new Date().toISOString();
    const user = new User({
      id: crypto.randomUUID(),
      email: input.email,
      passwordHash: this.passwordHasher.hash(input.password),
      displayName: input.displayName,
      status: 'active',
      roleIds: input.roleIds,
      createdAt: now,
      updatedAt: now,
    });
    const saved = await this.userRepo.save(user);
    await this.audit.record({
      actorId: principal.userId,
      action: 'USER_CREATE',
      entityType: 'user',
      entityId: saved.id,
      afterData: saved.toSafeDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return saved.toSafeDTO();
  }

  async updateUser(
    id: UUID,
    input: { displayName?: string; status?: UserStatus; roleIds?: UUID[]; password?: string },
    principal: Principal,
    ctx: RequestContext
  ) {
    const user = await this.userRepo.findById(id);
    if (!user) throw new NotFoundError('User not found');
    const before = user.toSafeDTO() as unknown as Record<string, unknown>;
    const now = new Date().toISOString();
    user.updateProfile(
      {
        displayName: input.displayName,
        status: input.status,
        roleIds: input.roleIds,
      },
      now
    );
    if (input.password && input.password.length >= 8) {
      user.changePassword(this.passwordHasher.hash(input.password), now);
    }
    const saved = await this.userRepo.save(user);
    await this.audit.record({
      actorId: principal.userId,
      action: 'USER_UPDATE',
      entityType: 'user',
      entityId: saved.id,
      beforeData: before,
      afterData: saved.toSafeDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return saved.toSafeDTO();
  }

  // Roles & Permissions
  async listRolesAndPermissions() {
    const [roles, permissions] = await Promise.all([
      this.roleRepo.listRoles(),
      this.roleRepo.listPermissions(),
    ]);
    return { roles, permissions };
  }

  async updateRolePermissions(
    roleId: UUID,
    permissions: PermissionCode[],
    description: string | undefined,
    principal: Principal,
    ctx: RequestContext
  ): Promise<Role> {
    const role = await this.roleRepo.findById(roleId);
    if (!role) throw new NotFoundError('Role not found');
    const before = { ...role };
    const updated: Role = {
      ...role,
      description: description !== undefined ? sanitizeString(description) : role.description,
      permissions: Array.from(new Set(permissions)),
    };
    const saved = await this.roleRepo.saveRole(updated);
    await this.audit.record({
      actorId: principal.userId,
      action: 'ROLE_UPDATE',
      entityType: 'role',
      entityId: saved.id,
      beforeData: before as unknown as Record<string, unknown>,
      afterData: saved as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return saved;
  }

  // Settings
  async getSettings() {
    return this.settingsRepo.get();
  }

  async updateSettings(patch: Partial<PlatformSettings>, principal: Principal, ctx: RequestContext) {
    const before = await this.settingsRepo.get();
    const updated = await this.settingsRepo.update(patch, principal.userId);
    await this.audit.record({
      actorId: principal.userId,
      action: 'SETTINGS_UPDATE',
      entityType: 'settings',
      entityId: 'platform-settings',
      beforeData: before as unknown as Record<string, unknown>,
      afterData: updated as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return updated;
  }

  // Configurator options & rules management
  async listConfiguratorAdmin() {
    const [options, rules] = await Promise.all([
      this.optionRepo.listOptions(undefined, false),
      this.optionRepo.listRules(),
    ]);
    return { options, rules };
  }

  async saveConfigOption(
    input: {
      id?: UUID;
      category: ConfiguratorCategory;
      code: string;
      label: string;
      specs: Record<string, unknown>;
      active: boolean;
    },
    principal: Principal,
    ctx: RequestContext
  ): Promise<ConfigOption> {
    const existing = input.id ? await this.optionRepo.findOptionById(input.id) : null;
    const option: ConfigOption = {
      id: existing?.id ?? crypto.randomUUID(),
      category: input.category,
      code: sanitizeString(input.code).toUpperCase(),
      label: sanitizeString(input.label),
      specs: (sanitizeJsonValue(input.specs) as Record<string, unknown>) ?? {},
      active: Boolean(input.active),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    const saved = await this.optionRepo.saveOption(option);
    await this.audit.record({
      actorId: principal.userId,
      action: existing ? 'CONFIG_OPTION_UPDATE' : 'CONFIG_OPTION_CREATE',
      entityType: 'config_option',
      entityId: saved.id,
      afterData: saved as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return saved;
  }

  async saveCompatibilityRule(
    input: {
      id?: UUID;
      sourceOptionId: UUID;
      targetOptionId: UUID | null;
      ruleType: CompatibilityRuleType;
      expression: Record<string, unknown>;
      severity: RuleSeverity;
      message: string;
    },
    principal: Principal,
    ctx: RequestContext
  ): Promise<CompatibilityRuleRecord> {
    const rule: CompatibilityRuleRecord = {
      id: input.id ?? crypto.randomUUID(),
      sourceOptionId: input.sourceOptionId,
      targetOptionId: input.targetOptionId ?? null,
      ruleType: input.ruleType,
      expression: (sanitizeJsonValue(input.expression) as Record<string, unknown>) ?? {},
      severity: input.severity,
      message: sanitizeString(input.message),
    };
    const saved = await this.optionRepo.saveRule(rule);
    await this.audit.record({
      actorId: principal.userId,
      action: 'COMPATIBILITY_RULE_SAVE',
      entityType: 'compatibility_rule',
      entityId: saved.id,
      afterData: saved as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return saved;
  }

  async deleteCompatibilityRule(id: UUID, principal: Principal, ctx: RequestContext) {
    await this.optionRepo.deleteRule(id);
    await this.audit.record({
      actorId: principal.userId,
      action: 'COMPATIBILITY_RULE_DELETE',
      entityType: 'compatibility_rule',
      entityId: id,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
  }
}
