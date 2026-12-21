import crypto from 'node:crypto';
import { MediaAsset } from '../domain/entities/MediaAsset.js';
import { ConflictError, NotFoundError, StorageError } from '../domain/errors.js';
import {
  type IAuditService,
  type IFileStorage,
  type ILogger,
  type IMediaRepository,
  type RequestContext,
} from '../domain/repositories.js';
import { type MediaDTO, type Principal, type UUID } from '../domain/types.js';
import { detectImageMimeType } from '../domain/mediaSignature.js';

export interface UploadedFileInput {
  originalName: string;
  buffer: Buffer;
  sizeBytes: number;
  clientMimeType: string;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

export class MediaService {
  constructor(
    private readonly mediaRepo: IMediaRepository,
    private readonly storage: IFileStorage,
    private readonly audit: IAuditService,
    private readonly logger: ILogger
  ) {}

  async listAll(): Promise<Array<MediaDTO & { refCount: number }>> {
    const assets = await this.mediaRepo.listAll();
    return Promise.all(
      assets.map(async (a) => ({
        ...a.toDTO(),
        refCount: await this.mediaRepo.countAllReferences(a.id),
      }))
    );
  }

  async upload(
    file: UploadedFileInput,
    altText: string,
    principal: Principal,
    ctx: RequestContext
  ): Promise<MediaDTO> {
    // Never trust client-provided Content-Type; verify magic bytes (Page 14 & Page 20)
    const detectedMime = detectImageMimeType(file.buffer, file.originalName);
    MediaAsset.validateUpload({
      originalName: file.originalName,
      detectedMimeType: detectedMime,
      sizeBytes: file.sizeBytes,
      altText,
    });

    const ext = MIME_TO_EXT[detectedMime!] ?? 'bin';
    const storageKey = `${crypto.randomUUID()}.${ext}`;

    const stored = await this.storage.put(file.buffer, storageKey, detectedMime!);
    const asset = new MediaAsset({
      id: crypto.randomUUID(),
      storageKey,
      originalName: file.originalName,
      mimeType: detectedMime!,
      sizeBytes: stored.sizeBytes,
      altText,
      checksum: stored.checksum,
      uploadedBy: principal.userId,
      createdAt: new Date().toISOString(),
    });

    try {
      await this.mediaRepo.save(asset);
    } catch (err) {
      // Compensation (Page 14): remove stored file if metadata save fails
      try {
        await this.storage.remove(storageKey);
      } catch (cleanupErr) {
        this.logger.error('Failed to compensate orphaned media blob after metadata failure', {
          storageKey,
          error: (cleanupErr as Error).message,
        });
      }
      throw err instanceof Error ? new StorageError(err.message) : new StorageError('Media persistence failed');
    }

    await this.audit.record({
      actorId: principal.userId,
      action: 'MEDIA_UPLOAD',
      entityType: 'media_asset',
      entityId: asset.id,
      afterData: asset.toDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });

    return asset.toDTO();
  }

  async delete(id: UUID, principal: Principal, ctx: RequestContext): Promise<void> {
    const asset = await this.mediaRepo.findById(id);
    if (!asset) {
      throw new NotFoundError('Media asset not found');
    }

    // Prevent deleting media still attached to published content (Page 14)
    const publishedRefs = await this.mediaRepo.countPublishedReferences(id);
    if (publishedRefs > 0) {
      throw new ConflictError(
        `Cannot delete media '${asset.originalName}' because it is attached to ${publishedRefs} published content item(s).`
      );
    }

    await this.mediaRepo.delete(id);
    await this.storage.remove(asset.storageKey);

    await this.audit.record({
      actorId: principal.userId,
      action: 'MEDIA_DELETE',
      entityType: 'media_asset',
      entityId: id,
      beforeData: asset.toDTO() as unknown as Record<string, unknown>,
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
  }

  async getPublicFile(storageKey: string): Promise<{ buffer: Buffer; mimeType: string }> {
    const asset = await this.mediaRepo.findByStorageKey(storageKey);
    if (!asset) {
      throw new NotFoundError('Media file not found');
    }
    const stored = await this.storage.getBuffer(storageKey);
    if (!stored) {
      throw new NotFoundError('Media binary not found');
    }
    return stored;
  }
}
