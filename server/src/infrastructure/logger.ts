import { type ILogger } from '../domain/repositories.js';

const SECRET_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'token',
  'accesstoken',
  'secret',
  'jwt_secret',
  'session_secret',
  'authorization',
  'cookie',
]);

function redactObject(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactObject);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactObject(v);
      }
    }
    return out;
  }
  return value;
}

export class StructuredLogger implements ILogger {
  private readonly silent: boolean;

  constructor(silent = process.env.NODE_ENV === 'test') {
    this.silent = silent;
  }

  private emit(level: 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>): void {
    if (this.silent) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      message,
      ...(meta ? (redactObject(meta) as Record<string, unknown>) : {}),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.emit('info', message, meta);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    this.emit('warn', message, meta);
  }

  error(message: string, meta?: Record<string, unknown>): void {
    this.emit('error', message, meta);
  }
}
