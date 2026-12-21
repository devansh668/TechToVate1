import { PayloadTooLargeError, UnsupportedMediaTypeError, ValidationError } from '../errors.js';
import { type DateTime, type MediaDTO, sanitizeString, type UUID } from '../types.js';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
]);

export const MAX_MEDIA_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface MediaAssetProps {
  id: UUID;
  storageKey: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  altText: string;
  checksum: string;
  uploadedBy: UUID;
  createdAt: DateTime;
  unused?: boolean;
}

export class MediaAsset {
  private readonly _id: UUID;
  private readonly _storageKey: string;
  private readonly _originalName: string;
  private readonly _mimeType: string;
  private readonly _sizeBytes: number;
  private _altText: string;
  private readonly _checksum: string;
  private readonly _uploadedBy: UUID;
  private readonly _createdAt: DateTime;
  private _unused: boolean;

  constructor(props: MediaAssetProps) {
    this._id = props.id;
    this._storageKey = props.storageKey;
    this._originalName = MediaAsset.normalizeFilename(props.originalName);
    this._mimeType = props.mimeType;
    this._sizeBytes = props.sizeBytes;
    this._altText = sanitizeString(props.altText);
    this._checksum = props.checksum;
    this._uploadedBy = props.uploadedBy;
    this._createdAt = props.createdAt;
    this._unused = props.unused ?? false;
  }

  get id(): UUID {
    return this._id;
  }
  get storageKey(): string {
    return this._storageKey;
  }
  get originalName(): string {
    return this._originalName;
  }
  get mimeType(): string {
    return this._mimeType;
  }
  get sizeBytes(): number {
    return this._sizeBytes;
  }
  get altText(): string {
    return this._altText;
  }
  get checksum(): string {
    return this._checksum;
  }
  get uploadedBy(): UUID {
    return this._uploadedBy;
  }
  get createdAt(): DateTime {
    return this._createdAt;
  }
  get isUnused(): boolean {
    return this._unused;
  }

  static normalizeFilename(name: string): string {
    if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) {
      throw new ValidationError('Invalid filename: path traversal characters are rejected');
    }
    const clean = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140);
    if (!clean) {
      throw new ValidationError('Filename cannot be empty');
    }
    return clean;
  }

  static validateUpload(params: {
    originalName: string;
    detectedMimeType: string | null;
    sizeBytes: number;
    altText: string;
  }): void {
    MediaAsset.normalizeFilename(params.originalName);

    if (params.sizeBytes <= 0) {
      throw new ValidationError('Uploaded file cannot be empty');
    }
    if (params.sizeBytes > MAX_MEDIA_SIZE_BYTES) {
      throw new PayloadTooLargeError(`File exceeds ${MAX_MEDIA_SIZE_BYTES / (1024 * 1024)}MB upload cap`);
    }
    if (!params.detectedMimeType || !ALLOWED_IMAGE_MIME_TYPES.has(params.detectedMimeType)) {
      throw new UnsupportedMediaTypeError(
        `Unsupported or spoofed file signature. Allowed image types: ${Array.from(ALLOWED_IMAGE_MIME_TYPES).join(', ')}`
      );
    }
    if (!params.altText || params.altText.trim().length < 2) {
      throw new ValidationError('altText is required for accessibility (minimum 2 characters)');
    }
  }

  generatePublicUrl(): string {
    return `/api/public/media/${encodeURIComponent(this._storageKey)}`;
  }

  markUnused(): void {
    this._unused = true;
  }

  toDTO(): MediaDTO {
    return {
      id: this._id,
      storageKey: this._storageKey,
      originalName: this._originalName,
      mimeType: this._mimeType,
      sizeBytes: this._sizeBytes,
      altText: this._altText,
      checksum: this._checksum,
      publicUrl: this.generatePublicUrl(),
      createdAt: this._createdAt,
    };
  }
}
