import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { StorageError, ValidationError } from '../../domain/errors.js';
import { type IFileStorage, type StoredFileMeta } from '../../domain/repositories.js';
import { computeChecksum } from '../crypto.js';

const SAFE_KEY_REGEX = /^[a-zA-Z0-9._-]+$/;

/**
 * PersistentDiskStorage implements IFileStorage for Render Persistent Disk (Page 5, 9, 14, 20).
 * - Confines all writes/reads strictly inside UPLOAD_DIR
 * - Rejects path traversal keys
 * - Writes atomically via temp file + rename
 * - Never executes uploaded files
 */
export class PersistentDiskStorage implements IFileStorage {
  private readonly rootDir: string;

  constructor(uploadDir: string) {
    this.rootDir = path.resolve(uploadDir);
  }

  async init(): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
  }

  private resolveSafePath(key: string): string {
    if (!key || !SAFE_KEY_REGEX.test(key) || key.includes('..') || path.basename(key) !== key) {
      throw new ValidationError('Invalid storage key rejected to prevent path traversal');
    }
    const target = path.resolve(this.rootDir, key);
    if (!target.startsWith(this.rootDir + path.sep)) {
      throw new ValidationError('Resolved storage path escapes upload directory');
    }
    return target;
  }

  private metaPath(key: string): string {
    return `${this.resolveSafePath(key)}.meta.json`;
  }

  async put(buffer: Buffer, key: string, mimeType: string): Promise<StoredFileMeta> {
    await this.init();
    const filePath = this.resolveSafePath(key);
    const metaFile = this.metaPath(key);
    const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
    const checksum = computeChecksum(buffer);

    try {
      await fs.writeFile(tmpPath, buffer, { mode: 0o600 });
      await fs.rename(tmpPath, filePath);
      await fs.writeFile(
        metaFile,
        JSON.stringify({ key, mimeType, checksum, sizeBytes: buffer.length }),
        { mode: 0o600 }
      );
    } catch (err) {
      await fs.unlink(tmpPath).catch(() => undefined);
      throw new StorageError(`Failed to persist file on disk: ${(err as Error).message}`);
    }

    return {
      key,
      checksum,
      sizeBytes: buffer.length,
    };
  }

  async getBuffer(key: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
    let filePath: string;
    let metaFile: string;
    try {
      filePath = this.resolveSafePath(key);
      metaFile = this.metaPath(key);
    } catch {
      return null;
    }

    try {
      const buffer = await fs.readFile(filePath);
      let mimeType = 'application/octet-stream';
      try {
        const metaRaw = await fs.readFile(metaFile, 'utf8');
        const parsed = JSON.parse(metaRaw) as { mimeType?: string };
        if (parsed.mimeType) mimeType = parsed.mimeType;
      } catch {
        // Fallback when sidecar is absent (caller also has DB mime_type)
      }
      return { buffer, mimeType };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw new StorageError(`Failed to read file from disk: ${(err as Error).message}`);
    }
  }

  async remove(key: string): Promise<void> {
    const filePath = this.resolveSafePath(key);
    const metaFile = this.metaPath(key);
    await fs.unlink(filePath).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw new StorageError(`Failed to remove file: ${err.message}`);
    });
    await fs.unlink(metaFile).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw new StorageError(`Failed to remove metadata: ${err.message}`);
    });
  }

  getRootDir(): string {
    return this.rootDir;
  }
}
