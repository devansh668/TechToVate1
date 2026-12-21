import crypto from 'node:crypto';
import { AuditEvent, type AuditInput } from '../domain/entities/AuditEvent.js';
import { type IAuditRepository, type IAuditService } from '../domain/repositories.js';
import { type Page, type UUID } from '../domain/types.js';

export class AuditService implements IAuditService {
  constructor(private readonly auditRepo: IAuditRepository) {}

  async record(input: Omit<AuditInput, 'id' | 'createdAt'>): Promise<AuditEvent> {
    const event = new AuditEvent({
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    });
    await this.auditRepo.append(event);
    return event;
  }

  async list(filter: {
    entityType?: string;
    entityId?: UUID;
    actorId?: UUID;
    page?: number;
    limit?: number;
  }): Promise<Page<AuditEvent>> {
    return this.auditRepo.list(filter);
  }
}
