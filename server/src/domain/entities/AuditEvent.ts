import { type DateTime, type UUID } from '../types.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'token',
  'secret',
  'authorization',
  'sessionSecret',
]);

export interface AuditInput {
  id: UUID;
  actorId: UUID | null;
  action: string;
  entityType: string;
  entityId: UUID;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  requestId: string;
  ipHash?: string | null;
  createdAt: DateTime;
}

export class AuditEvent {
  public readonly id: UUID;
  public readonly actorId: UUID | null;
  public readonly action: string;
  public readonly entityType: string;
  public readonly entityId: UUID;
  public beforeData: Record<string, unknown> | null;
  public afterData: Record<string, unknown> | null;
  public readonly requestId: string;
  public readonly ipHash: string | null;
  public readonly createdAt: DateTime;

  constructor(input: AuditInput) {
    this.id = input.id;
    this.actorId = input.actorId;
    this.action = input.action;
    this.entityType = input.entityType;
    this.entityId = input.entityId;
    this.beforeData = input.beforeData ? structuredClone(input.beforeData) : null;
    this.afterData = input.afterData ? structuredClone(input.afterData) : null;
    this.requestId = input.requestId;
    this.ipHash = input.ipHash ?? null;
    this.createdAt = input.createdAt;
    this.redactSensitive();
  }

  redactSensitive(): void {
    const scrub = (obj: unknown): unknown => {
      if (Array.isArray(obj)) return obj.map(scrub);
      if (obj && typeof obj === 'object') {
        const clean: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
          if (SENSITIVE_KEYS.has(k)) {
            clean[k] = '[REDACTED]';
          } else {
            clean[k] = scrub(v);
          }
        }
        return clean;
      }
      return obj;
    };

    if (this.beforeData) {
      this.beforeData = scrub(this.beforeData) as Record<string, unknown>;
    }
    if (this.afterData) {
      this.afterData = scrub(this.afterData) as Record<string, unknown>;
    }
  }
}
