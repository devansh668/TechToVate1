import { type DateTime, type OutboxStatus, type UUID } from '../types.js';

export interface OutboxEventProps {
  id: UUID;
  eventType: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: DateTime;
  idempotencyKey: string;
  lastError?: string | null;
  messageId?: string | null;
  createdAt: DateTime;
  updatedAt: DateTime;
}

export class OutboxEvent {
  public readonly id: UUID;
  public readonly eventType: string;
  public readonly payload: Record<string, unknown>;
  public status: OutboxStatus;
  public attempts: number;
  public readonly maxAttempts: number;
  public nextAttemptAt: DateTime;
  public readonly idempotencyKey: string;
  public lastError: string | null;
  public messageId: string | null;
  public readonly createdAt: DateTime;
  public updatedAt: DateTime;

  constructor(props: OutboxEventProps) {
    this.id = props.id;
    this.eventType = props.eventType;
    this.payload = structuredClone(props.payload);
    this.status = props.status;
    this.attempts = props.attempts;
    this.maxAttempts = props.maxAttempts;
    this.nextAttemptAt = props.nextAttemptAt;
    this.idempotencyKey = props.idempotencyKey;
    this.lastError = props.lastError ?? null;
    this.messageId = props.messageId ?? null;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  markSent(messageId: string, now: DateTime): void {
    this.status = 'sent';
    this.messageId = messageId;
    this.lastError = null;
    this.updatedAt = now;
  }

  recordFailure(errorMessage: string, nowMs: number, jitterMs = 0): void {
    this.attempts += 1;
    this.lastError = errorMessage;
    this.updatedAt = new Date(nowMs).toISOString();
    if (this.attempts >= this.maxAttempts) {
      this.status = 'dead_letter';
      return;
    }
    this.status = 'pending';
    // Exponential backoff + jitter (Page 22)
    const delayMs = Math.min(60_000, Math.pow(2, this.attempts) * 1000) + jitterMs;
    this.nextAttemptAt = new Date(nowMs + delayMs).toISOString();
  }

  replay(now: DateTime): void {
    this.status = 'pending';
    this.attempts = 0;
    this.nextAttemptAt = now;
    this.lastError = null;
    this.updatedAt = now;
  }
}

export interface DomainCategory {
  id: UUID;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}
