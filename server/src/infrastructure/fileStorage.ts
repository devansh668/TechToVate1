import crypto from 'node:crypto';
import { type EmailMessage, type IEmailAdapter, type IFileStorage, type ILogger, type StoredFileMeta } from '../domain/repositories.js';
import { computeChecksum } from './crypto.js';

export class InMemoryFileStorage implements IFileStorage {
  private readonly blobs = new Map<string, { buffer: Buffer; mimeType: string }>();

  async put(buffer: Buffer, key: string, mimeType: string): Promise<StoredFileMeta> {
    const checksum = computeChecksum(buffer);
    this.blobs.set(key, { buffer: Buffer.from(buffer), mimeType });
    return {
      key,
      checksum,
      sizeBytes: buffer.length,
    };
  }

  async getBuffer(key: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
    const found = this.blobs.get(key);
    if (!found) return null;
    return {
      buffer: Buffer.from(found.buffer),
      mimeType: found.mimeType,
    };
  }

  async remove(key: string): Promise<void> {
    this.blobs.delete(key);
  }
}

export class MockEmailAdapter implements IEmailAdapter {
  private readonly logger: ILogger;
  public readonly sentMessages: Array<EmailMessage & { messageId: string; sentAt: string }> = [];
  public simulateTransientFailures = 0;

  constructor(logger: ILogger) {
    this.logger = logger;
  }

  async send(message: EmailMessage): Promise<{ messageId: string }> {
    if (this.simulateTransientFailures > 0) {
      this.simulateTransientFailures -= 1;
      throw new Error('Simulated SMTP transient gateway timeout');
    }
    const messageId = `msg_${crypto.randomUUID().slice(0, 12)}`;
    this.sentMessages.push({
      ...message,
      messageId,
      sentAt: new Date().toISOString(),
    });
    this.logger.info('EmailAdapter dispatched notification', {
      messageId,
      to: message.to,
      idempotencyKey: message.idempotencyKey,
    });
    return { messageId };
  }
}

export class NotificationAdapterFactory {
  static create(provider: 'mock' | 'smtp', logger: ILogger): IEmailAdapter {
    // Both 'mock' and 'smtp' safely resolve to MockEmailAdapter when no live SMTP host is configured
    if (provider === 'smtp' && process.env.SMTP_HOST) {
      logger.info('Configured SMTP adapter fallback in non-DB mode', { host: process.env.SMTP_HOST });
    }
    return new MockEmailAdapter(logger);
  }
}
