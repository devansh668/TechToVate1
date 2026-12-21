import crypto from 'node:crypto';
import { type IPasswordHasher } from '../domain/repositories.js';

export { detectImageMimeType } from '../domain/mediaSignature.js';

const IP_HASH_SALT = process.env.IP_HASH_SALT || 'techtovate-ip-salt-2026';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export class ScryptPasswordHasher implements IPasswordHasher {
  hash(password: string): string {
    return hashPassword(password);
  }
  verify(password: string, storedHash: string): boolean {
    return verifyPassword(password, storedHash);
  }
}

export function hashIp(ip: string, salt = IP_HASH_SALT): string {
  return crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 16);
}

export function computeChecksum(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
