import crypto from 'node:crypto';
import { UnauthorizedError } from '../domain/errors.js';
import {
  type ISessionRevocationStore,
  type ITokenProvider,
  type TokenPayload,
} from '../domain/repositories.js';

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export class InMemorySessionRevocationStore implements ISessionRevocationStore {
  private readonly revoked = new Set<string>();

  revoke(sessionId: string): void {
    this.revoked.add(sessionId);
  }

  isRevoked(sessionId: string): boolean {
    return this.revoked.has(sessionId);
  }
}

export class HmacTokenProvider implements ITokenProvider {
  private readonly secret: string;
  private readonly revocationStore: ISessionRevocationStore;

  constructor(secret?: string, revocationStore?: ISessionRevocationStore) {
    this.secret = secret || process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
    this.revocationStore = revocationStore ?? new InMemorySessionRevocationStore();
  }

  sign(payload: Omit<TokenPayload, 'iat' | 'exp'>, ttlSeconds: number): string {
    const now = Math.floor(Date.now() / 1000);
    const fullPayload: TokenPayload = {
      ...payload,
      iat: now,
      exp: now + ttlSeconds,
    };

    const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
    const signingInput = `${headerB64}.${payloadB64}`;
    const signature = crypto.createHmac('sha256', this.secret).update(signingInput).digest();
    return `${signingInput}.${base64UrlEncode(signature)}`;
  }

  verify(token: string): TokenPayload {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedError('Malformed authentication token');
    }
    const [headerB64, payloadB64, signatureB64] = parts;
    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto.createHmac('sha256', this.secret).update(signingInput).digest();
    const providedSig = base64UrlDecode(signatureB64);

    if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
      throw new UnauthorizedError('Invalid token signature');
    }

    let parsed: TokenPayload;
    try {
      parsed = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as TokenPayload;
    } catch {
      throw new UnauthorizedError('Invalid token payload');
    }

    const now = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp <= now) {
      throw new UnauthorizedError('Session has expired');
    }

    if (this.revocationStore.isRevoked(parsed.sessionId)) {
      throw new UnauthorizedError('Session has been revoked');
    }

    return parsed;
  }

  revokeSession(sessionId: string): void {
    this.revocationStore.revoke(sessionId);
  }

  isSessionRevoked(sessionId: string): boolean {
    return this.revocationStore.isRevoked(sessionId);
  }
}
