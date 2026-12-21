import { ConflictError, ValidationError, type ValidationResult } from '../errors.js';
import {
  type AdminContentDTO,
  type ContentMediaLink,
  type ContentStatus,
  type ContentType,
  type DateTime,
  normalizeSlug,
  type PublicContentDTO,
  sanitizeJsonValue,
  sanitizeString,
  type UUID,
} from '../types.js';

export interface ContentItemProps {
  id: UUID;
  type: ContentType;
  slug: string;
  title: string;
  summary: string | null;
  body: Record<string, unknown>;
  status: ContentStatus;
  createdBy: UUID;
  updatedBy: UUID;
  publishedAt: DateTime | null;
  version: number;
  createdAt: DateTime;
  updatedAt: DateTime;
  mediaLinks?: ContentMediaLink[];
  reviewerNote?: string | null;
}

export interface ContentDraftInput {
  slug?: string;
  title?: string;
  summary?: string | null;
  body?: Record<string, unknown>;
  mediaLinks?: ContentMediaLink[];
}

const ALLOWED_TRANSITIONS: Record<ContentStatus, ContentStatus[]> = {
  draft: ['in_review', 'archived', 'deleted'],
  in_review: ['published', 'draft', 'archived'],
  published: ['draft', 'archived'],
  archived: ['published', 'draft', 'deleted'],
  deleted: [],
};

export class ContentItem {
  protected _id: UUID;
  protected _type: ContentType;
  protected _slug: string;
  protected _title: string;
  protected _summary: string | null;
  protected _body: Record<string, unknown>;
  protected _status: ContentStatus;
  protected _createdBy: UUID;
  protected _updatedBy: UUID;
  protected _publishedAt: DateTime | null;
  protected _version: number;
  protected _createdAt: DateTime;
  protected _updatedAt: DateTime;
  protected _mediaLinks: ContentMediaLink[];
  protected _reviewerNote: string | null;

  constructor(props: ContentItemProps) {
    this._id = props.id;
    this._type = props.type;
    this._slug = normalizeSlug(props.slug);
    this._title = sanitizeString(props.title);
    this._summary = props.summary ? sanitizeString(props.summary) : null;
    this._body = (sanitizeJsonValue(props.body) as Record<string, unknown>) ?? {};
    this._status = props.status;
    this._createdBy = props.createdBy;
    this._updatedBy = props.updatedBy;
    this._publishedAt = props.publishedAt;
    this._version = props.version;
    this._createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
    this._mediaLinks = props.mediaLinks ? [...props.mediaLinks] : [];
    this._reviewerNote = props.reviewerNote ?? null;
  }

  get id(): UUID {
    return this._id;
  }
  get type(): ContentType {
    return this._type;
  }
  get slug(): string {
    return this._slug;
  }
  get title(): string {
    return this._title;
  }
  get summary(): string | null {
    return this._summary;
  }
  get body(): Record<string, unknown> {
    return structuredClone(this._body);
  }
  get status(): ContentStatus {
    return this._status;
  }
  get createdBy(): UUID {
    return this._createdBy;
  }
  get updatedBy(): UUID {
    return this._updatedBy;
  }
  get publishedAt(): DateTime | null {
    return this._publishedAt;
  }
  get version(): number {
    return this._version;
  }
  get createdAt(): DateTime {
    return this._createdAt;
  }
  get updatedAt(): DateTime {
    return this._updatedAt;
  }
  get mediaLinks(): ContentMediaLink[] {
    return this._mediaLinks.map((m) => ({ ...m }));
  }
  get reviewerNote(): string | null {
    return this._reviewerNote;
  }

  canTransitionTo(next: ContentStatus): boolean {
    return ALLOWED_TRANSITIONS[this._status]?.includes(next) ?? false;
  }

  validateForPublish(): ValidationResult {
    const errors: string[] = [];
    if (!this._title || this._title.trim().length < 2) {
      errors.push('Title must be at least 2 characters');
    }
    if (!this._slug || this._slug.trim().length < 2) {
      errors.push('Valid lowercase kebab-case slug is required');
    }
    if (!this._body || Object.keys(this._body).length === 0) {
      errors.push('Body content cannot be empty');
    }
    return { valid: errors.length === 0, errors };
  }

  submit(actorId: UUID, now: DateTime): void {
    if (!this.canTransitionTo('in_review')) {
      throw new ConflictError(`Cannot submit content from status '${this._status}'`);
    }
    const check = this.validateForPublish();
    if (!check.valid) {
      throw new ValidationError('Content failed validation before review submission', check.errors);
    }
    this._status = 'in_review';
    this._updatedBy = actorId;
    this._updatedAt = now;
    this._version += 1;
  }

  requestChanges(actorId: UUID, note: string, now: DateTime): void {
    if (!this.canTransitionTo('draft') || this._status !== 'in_review') {
      throw new ConflictError(`Cannot request changes from status '${this._status}'`);
    }
    this._status = 'draft';
    this._reviewerNote = sanitizeString(note);
    this._updatedBy = actorId;
    this._updatedAt = now;
    this._version += 1;
  }

  publish(actorId: UUID, now: DateTime, reviewerNote?: string): void {
    if (!this.canTransitionTo('published')) {
      throw new ConflictError(
        `Cannot publish content from status '${this._status}'. Content must be 'in_review' or 'archived'.`
      );
    }
    const validation = this.validateForPublish();
    if (!validation.valid) {
      throw new ValidationError('Content cannot be published due to validation errors', validation.errors);
    }
    this._status = 'published';
    this._publishedAt = this._publishedAt ?? now;
    this._updatedBy = actorId;
    this._updatedAt = now;
    if (reviewerNote !== undefined) {
      this._reviewerNote = reviewerNote ? sanitizeString(reviewerNote) : null;
    }
    this._version += 1;
  }

  unpublish(actorId: UUID, now: DateTime): void {
    if (this._status !== 'published') {
      throw new ConflictError(`Cannot unpublish content from status '${this._status}'`);
    }
    this._status = 'draft';
    this._updatedBy = actorId;
    this._updatedAt = now;
    this._version += 1;
  }

  archive(actorId: UUID, now: DateTime): void {
    if (!this.canTransitionTo('archived')) {
      throw new ConflictError(`Cannot archive content from status '${this._status}'`);
    }
    this._status = 'archived';
    this._updatedBy = actorId;
    this._updatedAt = now;
    this._version += 1;
  }

  restore(actorId: UUID, now: DateTime): void {
    if (this._status !== 'archived') {
      throw new ConflictError(`Cannot restore content from status '${this._status}'`);
    }
    this._status = 'published';
    this._publishedAt = this._publishedAt ?? now;
    this._updatedBy = actorId;
    this._updatedAt = now;
    this._version += 1;
  }

  softDelete(actorId: UUID, now: DateTime): void {
    if (!this.canTransitionTo('deleted')) {
      throw new ConflictError(`Cannot delete content in status '${this._status}'. Unpublish or archive first.`);
    }
    this._status = 'deleted';
    this._updatedBy = actorId;
    this._updatedAt = now;
    this._version += 1;
  }

  revise(input: ContentDraftInput, actorId: UUID, now: DateTime): void {
    if (this._status === 'in_review') {
      throw new ConflictError('Content is locked while in_review. Request changes or unsubmit before editing.');
    }
    if (this._status === 'deleted') {
      throw new ConflictError('Cannot revise deleted content.');
    }
    if (input.title !== undefined) this._title = sanitizeString(input.title);
    if (input.slug !== undefined) this._slug = normalizeSlug(input.slug);
    if (input.summary !== undefined) {
      this._summary = input.summary ? sanitizeString(input.summary) : null;
    }
    if (input.body !== undefined) {
      this._body = (sanitizeJsonValue(input.body) as Record<string, unknown>) ?? {};
    }
    if (input.mediaLinks !== undefined) {
      this._mediaLinks = input.mediaLinks.map((m, idx) => ({
        mediaId: m.mediaId,
        role: m.role,
        sortOrder: m.sortOrder ?? idx,
      }));
    }
    this._updatedBy = actorId;
    this._updatedAt = now;
    this._version += 1;
  }

  setMediaLinks(links: ContentMediaLink[]): void {
    this._mediaLinks = links.map((m, idx) => ({
      mediaId: m.mediaId,
      role: m.role,
      sortOrder: m.sortOrder ?? idx,
    }));
  }

  toPublicDTO(): PublicContentDTO {
    return {
      id: this._id,
      type: this._type,
      slug: this._slug,
      title: this._title,
      summary: this._summary,
      body: this.body,
      status: this._status,
      publishedAt: this._publishedAt,
      version: this._version,
    };
  }

  toAdminDTO(): AdminContentDTO {
    return {
      ...this.toPublicDTO(),
      createdBy: this._createdBy,
      updatedBy: this._updatedBy,
      createdAt: this._createdAt,
      updatedAt: this._updatedAt,
      mediaLinks: this.mediaLinks,
      reviewerNote: this._reviewerNote,
    };
  }

  clone(): ContentItem {
    return new ContentItem({
      id: this._id,
      type: this._type,
      slug: this._slug,
      title: this._title,
      summary: this._summary,
      body: this.body,
      status: this._status,
      createdBy: this._createdBy,
      updatedBy: this._updatedBy,
      publishedAt: this._publishedAt,
      version: this._version,
      createdAt: this._createdAt,
      updatedAt: this._updatedAt,
      mediaLinks: this.mediaLinks,
      reviewerNote: this._reviewerNote,
    });
  }
}
