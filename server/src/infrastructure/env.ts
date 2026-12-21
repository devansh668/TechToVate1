import path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  STORAGE_MODE: z.enum(['sqlite', 'memory']).optional(),
  DATABASE_PATH: z.string().optional(),
  UPLOAD_DIR: z.string().optional(),
  CORS_ORIGIN: z.string().optional(),
  JWT_SECRET: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  IP_HASH_SALT: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['mock', 'smtp', 'gmail_oauth2']).default('mock'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().default('noreply@techtovate.com'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),
  GMAIL_USER: z.string().optional(),
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(0).default(15_000),
  DISABLE_RATE_LIMIT: z.string().optional(),
  SEED_ON_START: z.enum(['true', 'false']).default('true'),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  storageMode: 'sqlite' | 'memory';
  databasePath: string;
  uploadDir: string;
  corsOrigins: string[];
  jwtSecret: string;
  ipHashSalt: string;
  emailProvider: 'mock' | 'smtp' | 'gmail_oauth2';
  smtp: {
    host?: string;
    port: number;
    user?: string;
    password?: string;
    from: string;
  };
  gmail: {
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
    refreshToken?: string;
    user?: string;
  };
  outboxPollIntervalMs: number;
  disableRateLimit: boolean;
  seedOnStart: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);

  const storageMode = parsed.STORAGE_MODE ?? (parsed.NODE_ENV === 'test' ? 'memory' : 'sqlite');
  const defaultDbPath = path.resolve(process.cwd(), 'data', 'app.sqlite');
  const defaultUploadDir = path.resolve(process.cwd(), 'data', 'uploads');

  const jwtSecret = parsed.JWT_SECRET || parsed.SESSION_SECRET || '';
  if (parsed.NODE_ENV === 'production' && !jwtSecret) {
    throw new Error('JWT_SECRET (or SESSION_SECRET) must be set in production environment');
  }
  if (parsed.NODE_ENV === 'production' && storageMode === 'sqlite' && !parsed.DATABASE_PATH) {
    throw new Error('DATABASE_PATH must be set explicitly in production (e.g. /var/data/app.sqlite)');
  }
  if (parsed.NODE_ENV === 'production' && storageMode === 'sqlite' && !parsed.UPLOAD_DIR) {
    throw new Error('UPLOAD_DIR must be set explicitly in production (e.g. /var/data/uploads)');
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    storageMode,
    databasePath: parsed.DATABASE_PATH || defaultDbPath,
    uploadDir: parsed.UPLOAD_DIR || defaultUploadDir,
    corsOrigins: (parsed.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    jwtSecret,
    ipHashSalt: parsed.IP_HASH_SALT || 'techtovate-ip-salt-2026',
    emailProvider: parsed.EMAIL_PROVIDER,
    smtp: {
      host: parsed.SMTP_HOST,
      port: parsed.SMTP_PORT,
      user: parsed.SMTP_USER,
      password: parsed.SMTP_PASSWORD,
      from: parsed.SMTP_FROM,
    },
    gmail: {
      clientId: parsed.GOOGLE_CLIENT_ID,
      clientSecret: parsed.GOOGLE_CLIENT_SECRET,
      redirectUri: parsed.GOOGLE_REDIRECT_URI,
      refreshToken: parsed.GOOGLE_REFRESH_TOKEN,
      user: parsed.GMAIL_USER,
    },
    outboxPollIntervalMs: parsed.OUTBOX_POLL_INTERVAL_MS,
    disableRateLimit: parsed.DISABLE_RATE_LIMIT === 'true',
    seedOnStart: parsed.SEED_ON_START === 'true',
  };
}
