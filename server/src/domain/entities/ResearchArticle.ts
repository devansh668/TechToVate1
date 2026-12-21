import { type ValidationResult } from '../errors.js';
import { type AdminResearchDTO, type ResearchDTO, sanitizeString } from '../types.js';
import { ContentItem, type ContentItemProps } from './ContentItem.js';

export interface ResearchArticleProps extends ContentItemProps {
  abstract: string;
  authors: string[];
  tags: string[];
  publishedOn: string | null;
}

export class ResearchArticle extends ContentItem {
  private _abstract: string;
  private _authors: string[];
  private _tags: string[];
  private _publishedOn: string | null;

  constructor(props: ResearchArticleProps) {
    super({ ...props, type: 'research' });
    this._abstract = sanitizeString(props.abstract);
    this._authors = props.authors.map((a) => sanitizeString(a)).filter(Boolean);
    this._tags = props.tags.map((t) => sanitizeString(t).toLowerCase()).filter(Boolean);
    this._publishedOn = props.publishedOn ?? null;
  }

  get abstract(): string {
    return this._abstract;
  }
  get authors(): string[] {
    return [...this._authors];
  }
  get tags(): string[] {
    return [...this._tags];
  }
  get publishedOn(): string | null {
    return this._publishedOn;
  }

  validateMetadata(): ValidationResult {
    const base = super.validateForPublish();
    const errors = [...base.errors];
    if (!this._abstract || this._abstract.length < 20) {
      errors.push('Research abstract must be at least 20 characters');
    }
    if (this._authors.length === 0) {
      errors.push('At least one author is required for research publication');
    }
    return { valid: errors.length === 0, errors };
  }

  override validateForPublish(): ValidationResult {
    return this.validateMetadata();
  }

  override publish(actorId: string, now: string, reviewerNote?: string): void {
    super.publish(actorId, now, reviewerNote);
    if (!this._publishedOn) {
      this._publishedOn = now.slice(0, 10);
    }
  }

  reviseResearch(input: Partial<Omit<ResearchArticleProps, 'id' | 'type'>>, actorId: string, now: string): void {
    super.revise(
      {
        title: input.title,
        slug: input.slug,
        summary: input.summary,
        body: input.body,
        mediaLinks: input.mediaLinks,
      },
      actorId,
      now
    );
    if (input.abstract !== undefined) this._abstract = sanitizeString(input.abstract);
    if (input.authors !== undefined) {
      this._authors = input.authors.map((a) => sanitizeString(a)).filter(Boolean);
    }
    if (input.tags !== undefined) {
      this._tags = input.tags.map((t) => sanitizeString(t).toLowerCase()).filter(Boolean);
    }
    if (input.publishedOn !== undefined) {
      this._publishedOn = input.publishedOn;
    }
  }

  override toPublicDTO(): ResearchDTO {
    return {
      ...super.toPublicDTO(),
      abstract: this._abstract,
      authors: this.authors,
      tags: this.tags,
      publishedOn: this._publishedOn,
    };
  }

  toAdminResearchDTO(): AdminResearchDTO {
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

  override clone(): ResearchArticle {
    return new ResearchArticle({
      id: this._id,
      type: 'research',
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
      abstract: this._abstract,
      authors: this.authors,
      tags: this.tags,
      publishedOn: this._publishedOn,
    });
  }
}
