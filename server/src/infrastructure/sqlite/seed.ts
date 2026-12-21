import { type IFileStorage, type ILogger } from '../../domain/repositories.js';
import { InMemoryStore, seedInMemoryStore } from '../inMemory/InMemoryStore.js';
import {
  SQLiteAuditRepository,
  SQLiteContentRepository,
  SQLiteDomainRepository,
  SQLiteEnquiryRepository,
  SQLiteMediaRepository,
  SQLiteOptionRepository,
  SQLiteOutboxRepository,
  SQLiteProductRepository,
  SQLiteProjectRepository,
  SQLiteResearchRepository,
  SQLiteRoleRepository,
  SQLiteSettingsRepository,
  SQLiteUserRepository,
} from './repositories.js';
import { type SQLiteDatabase } from './SQLiteDatabase.js';

/**
 * Idempotent SQLite seeding: only seeds when the users table is empty.
 * Reuses the canonical seed fixtures from seedInMemoryStore to prevent drift.
 */
export async function seedSQLiteDatabase(
  database: SQLiteDatabase,
  fileStorage: IFileStorage,
  logger?: ILogger
): Promise<boolean> {
  const countRow = database.db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (countRow.count > 0) {
    return false;
  }

  const tempStore = new InMemoryStore();
  await seedInMemoryStore(tempStore, fileStorage);

  const roleRepo = new SQLiteRoleRepository(database);
  const userRepo = new SQLiteUserRepository(database);
  const domainRepo = new SQLiteDomainRepository(database);
  const mediaRepo = new SQLiteMediaRepository(database);
  const contentRepo = new SQLiteContentRepository(database);
  const projectRepo = new SQLiteProjectRepository(database);
  const productRepo = new SQLiteProductRepository(database);
  const researchRepo = new SQLiteResearchRepository(database);
  const optionRepo = new SQLiteOptionRepository(database);
  const enquiryRepo = new SQLiteEnquiryRepository(database);
  const outboxRepo = new SQLiteOutboxRepository(database);
  const auditRepo = new SQLiteAuditRepository(database);
  const settingsRepo = new SQLiteSettingsRepository(database);

  await database.runInTransaction(async () => {
    for (const perm of tempStore.permissions.values()) {
      await roleRepo.savePermission(perm);
    }
    for (const role of tempStore.roles.values()) {
      await roleRepo.saveRole(role);
    }
    for (const user of tempStore.users.values()) {
      await userRepo.save(user);
    }
    for (const domain of tempStore.domains.values()) {
      await domainRepo.save(domain);
    }
    for (const media of tempStore.mediaAssets.values()) {
      await mediaRepo.save(media);
    }
    for (const item of tempStore.contentItems.values()) {
      await contentRepo.save(item);
    }
    for (const project of tempStore.projects.values()) {
      await projectRepo.save(project);
    }
    for (const product of tempStore.products.values()) {
      await productRepo.save(product);
    }
    for (const article of tempStore.research.values()) {
      await researchRepo.save(article);
    }
    for (const option of tempStore.configOptions.values()) {
      await optionRepo.saveOption(option);
    }
    for (const rule of tempStore.compatibilityRules.values()) {
      await optionRepo.saveRule(rule);
    }
    for (const enquiry of tempStore.enquiries.values()) {
      await enquiryRepo.save(enquiry);
    }
    for (const event of tempStore.outboxEvents.values()) {
      await outboxRepo.enqueue(event);
    }
    for (const audit of tempStore.auditEvents) {
      await auditRepo.append(audit);
    }
    await settingsRepo.update(tempStore.settings, tempStore.settings.updatedBy);
  });

  logger?.info('SQLite database seeded with initial platform fixtures', {
    users: tempStore.users.size,
    domains: tempStore.domains.size,
    projects: tempStore.projects.size,
    products: tempStore.products.size,
    research: tempStore.research.size,
    mediaAssets: tempStore.mediaAssets.size,
  });

  return true;
}
