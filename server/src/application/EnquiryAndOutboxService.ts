import crypto from 'node:crypto';
import { Enquiry } from '../domain/entities/Enquiry.js';
import { OutboxEvent } from '../domain/entities/OutboxEvent.js';
import { NotFoundError, ValidationError } from '../domain/errors.js';
import {
  type IAuditService,
  type IEmailAdapter,
  type IEnquiryRepository,
  type ILogger,
  type IOutboxRepository,
  type ISettingsRepository,
  type RequestContext,
} from '../domain/repositories.js';
import {
  type EnquiryReceipt,
  type EnquiryStatus,
  type OutboxStatus,
  type Page,
  type Principal,
  type UUID,
} from '../domain/types.js';

export interface CreateEnquiryInput {
  name: string;
  email: string;
  organization?: string | null;
  subject: string;
  message: string;
  sourcePath?: string;
  honeypot?: string;
  metadata?: Record<string, unknown> | null;
}

export class OutboxWorker {
  constructor(
    private readonly outboxRepo: IOutboxRepository,
    private readonly emailAdapter: IEmailAdapter,
    private readonly settingsRepo: ISettingsRepository,
    private readonly audit: IAuditService,
    private readonly logger: ILogger
  ) {}

  async processPending(): Promise<{ processed: number; sent: number; failed: number }> {
    const nowIso = new Date().toISOString();
    const due = await this.outboxRepo.listDue(nowIso, 20);
    const settings = await this.settingsRepo.get();

    let sent = 0;
    let failed = 0;
    for (const event of due) {
      event.status = 'processing';
      await this.outboxRepo.save(event);

      try {
        const res = await this.emailAdapter.send({
          to: settings.enquiryNotificationEmail,
          subject: `[TechToVate] ${String(event.payload.reference ?? '')} — ${String(event.payload.subject ?? 'Notification')}`,
          text: `New ${event.eventType} (${String(event.payload.reference ?? event.id)}) from ${String(event.payload.senderName ?? 'Visitor')}.`,
          idempotencyKey: event.idempotencyKey,
        });
        event.markSent(res.messageId, new Date().toISOString());
        await this.outboxRepo.save(event);
        sent += 1;
      } catch (err) {
        const jitter = Math.floor(Math.random() * 500);
        event.recordFailure((err as Error).message, Date.now(), jitter);
        await this.outboxRepo.save(event);
        failed += 1;
        this.logger.warn('Outbox delivery failed; scheduled retry or dead-letter', {
          outboxId: event.id,
          attempts: event.attempts,
          status: event.status,
        });
      }
    }
    return { processed: due.length, sent, failed };
  }

  async list(status?: OutboxStatus) {
    return this.outboxRepo.listAll(status);
  }

  async replay(outboxId: UUID, principal: Principal, ctx: RequestContext): Promise<OutboxEvent> {
    const event = await this.outboxRepo.findById(outboxId);
    if (!event) {
      throw new NotFoundError('Outbox event not found');
    }
    const before = { status: event.status, attempts: event.attempts };
    event.replay(new Date().toISOString());
    await this.outboxRepo.save(event);

    await this.audit.record({
      actorId: principal.userId,
      action: 'OUTBOX_REPLAY',
      entityType: 'outbox_event',
      entityId: event.id,
      beforeData: before,
      afterData: { status: event.status, attempts: event.attempts },
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });

    await this.processPending();
    return (await this.outboxRepo.findById(outboxId)) ?? event;
  }
}

export class EnquiryService {
  constructor(
    private readonly enquiryRepo: IEnquiryRepository,
    private readonly outboxRepo: IOutboxRepository,
    private readonly outboxWorker: OutboxWorker,
    private readonly audit: IAuditService,
    private readonly logger: ILogger
  ) {}

  async create(input: CreateEnquiryInput, ctx: RequestContext): Promise<EnquiryReceipt> {
    // Anti-abuse honeypot check (Page 15 & Page 20)
    if (input.honeypot && input.honeypot.trim().length > 0) {
      this.logger.warn('Honeypot field triggered on enquiry submission', { requestId: ctx.requestId });
      // Return synthetic receipt without persisting spam
      return {
        id: crypto.randomUUID(),
        reference: `TTV-ENQ-${Date.now().toString().slice(-4)}`,
        status: 'new',
        createdAt: new Date().toISOString(),
      };
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const reference = `TTV-ENQ-${id.slice(0, 6).toUpperCase()}`;

    const enquiry = new Enquiry({
      id,
      reference,
      name: input.name,
      email: input.email,
      organization: input.organization ?? null,
      subject: input.subject,
      message: input.message,
      status: 'new',
      sourcePath: input.sourcePath || '/contact',
      assignedTo: null,
      metadata: input.metadata ?? null,
      createdAt: now,
      reviewedAt: null,
    });

    const validation = enquiry.validate();
    if (!validation.valid) {
      throw new ValidationError('Enquiry validation failed', validation.errors);
    }

    // Persist enquiry BEFORE sending email (Page 15)
    await this.enquiryRepo.save(enquiry);

    // Enqueue transactional outbox event with idempotency key (Page 22)
    const outboxEvent = new OutboxEvent({
      id: crypto.randomUUID(),
      eventType: 'EnquiryCreated',
      payload: {
        enquiryId: enquiry.id,
        reference: enquiry.reference,
        subject: enquiry.subject,
        senderName: enquiry.name,
        sourcePath: enquiry.sourcePath,
      },
      status: 'pending',
      attempts: 0,
      maxAttempts: 8,
      nextAttemptAt: now,
      idempotencyKey: `enq:${enquiry.id}`,
      createdAt: now,
      updatedAt: now,
    });
    await this.outboxRepo.enqueue(outboxEvent);

    // Do not echo full message in logs (Page 15 privacy control)
    this.logger.info('Enquiry persisted and outbox event queued', {
      enquiryId: enquiry.id,
      reference: enquiry.reference,
      sourcePath: enquiry.sourcePath,
      requestId: ctx.requestId,
    });

    // Fire-and-forget outbox dispatch; notification failure must never lose enquiry
    void this.outboxWorker.processPending().catch((err) => {
      this.logger.warn('Async outbox dispatch failed', { error: (err as Error).message });
    });

    return enquiry.toReceipt();
  }

  async list(filter: { status?: EnquiryStatus; page?: number; limit?: number }): Promise<Page<ReturnType<Enquiry['toDTO']>>> {
    const res = await this.enquiryRepo.list(filter);
    return {
      ...res,
      items: res.items.map((e) => e.toDTO()),
    };
  }

  async markReviewed(id: UUID, principal: Principal, ctx: RequestContext) {
    const enquiry = await this.enquiryRepo.findById(id);
    if (!enquiry) throw new NotFoundError('Enquiry not found');
    const before = { status: enquiry.status, assignedTo: enquiry.assignedTo };
    enquiry.markReviewed(principal.userId, new Date().toISOString());
    await this.enquiryRepo.save(enquiry);
    await this.audit.record({
      actorId: principal.userId,
      action: 'ENQUIRY_MARK_REVIEWED',
      entityType: 'enquiry',
      entityId: enquiry.id,
      beforeData: before,
      afterData: { status: enquiry.status, assignedTo: enquiry.assignedTo },
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return enquiry.toDTO();
  }

  async close(id: UUID, reason: string, principal: Principal, ctx: RequestContext) {
    const enquiry = await this.enquiryRepo.findById(id);
    if (!enquiry) throw new NotFoundError('Enquiry not found');
    const before = { status: enquiry.status };
    enquiry.close(reason, principal.userId, new Date().toISOString());
    await this.enquiryRepo.save(enquiry);
    await this.audit.record({
      actorId: principal.userId,
      action: 'ENQUIRY_CLOSE',
      entityType: 'enquiry',
      entityId: enquiry.id,
      beforeData: before,
      afterData: { status: enquiry.status, closeReason: enquiry.closeReason },
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
    return enquiry.toDTO();
  }
}
