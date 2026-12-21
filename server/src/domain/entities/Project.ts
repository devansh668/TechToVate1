import { type ValidationResult } from '../errors.js';
import {
  type AdminProjectDTO,
  type MediaRole,
  type ProjectDTO,
  type ProjectStage,
  sanitizeJsonValue,
  sanitizeString,
  type UUID,
} from '../types.js';
import { ContentItem, type ContentItemProps } from './ContentItem.js';

export interface ProjectProps extends ContentItemProps {
  projectCode: string;
  stage: ProjectStage;
  domainId: UUID;
  problem: string;
  solution: string;
  technologyStack: string[];
  specifications: Record<string, unknown> | null;
  outcome: string | null;
  featured: boolean;
}

export class Project extends ContentItem {
  private _projectCode: string;
  private _stage: ProjectStage;
  private _domainId: UUID;
  private _problem: string;
  private _solution: string;
  private _technologyStack: string[];
  private _specifications: Record<string, unknown> | null;
  private _outcome: string | null;
  private _featured: boolean;

  constructor(props: ProjectProps) {
    super({ ...props, type: 'project' });
    this._projectCode = sanitizeString(props.projectCode).toUpperCase();
    this._stage = props.stage;
    this._domainId = props.domainId;
    this._problem = sanitizeString(props.problem);
    this._solution = sanitizeString(props.solution);
    this._technologyStack = props.technologyStack.map((t) => sanitizeString(t)).filter(Boolean);
    this._specifications = props.specifications
      ? (sanitizeJsonValue(props.specifications) as Record<string, unknown>)
      : null;
    this._outcome = props.outcome ? sanitizeString(props.outcome) : null;
    this._featured = Boolean(props.featured);
  }

  get projectCode(): string {
    return this._projectCode;
  }
  get stage(): ProjectStage {
    return this._stage;
  }
  get domainId(): UUID {
    return this._domainId;
  }
  get problem(): string {
    return this._problem;
  }
  get solution(): string {
    return this._solution;
  }
  get technologyStack(): string[] {
    return [...this._technologyStack];
  }
  get specifications(): Record<string, unknown> | null {
    return this._specifications ? structuredClone(this._specifications) : null;
  }
  get outcome(): string | null {
    return this._outcome;
  }
  get featured(): boolean {
    return this._featured;
  }

  updateStage(stage: ProjectStage): void {
    this._stage = stage;
  }

  attachMedia(mediaId: UUID, role: MediaRole = 'gallery'): void {
    if (!this._mediaLinks.some((m) => m.mediaId === mediaId && m.role === role)) {
      this._mediaLinks.push({
        mediaId,
        role,
        sortOrder: this._mediaLinks.length,
      });
    }
  }

  reviseProject(input: Partial<Omit<ProjectProps, 'id' | 'type'>>, actorId: UUID, now: string): void {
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
    if (input.projectCode !== undefined) this._projectCode = sanitizeString(input.projectCode).toUpperCase();
    if (input.stage !== undefined) this._stage = input.stage;
    if (input.domainId !== undefined) this._domainId = input.domainId;
    if (input.problem !== undefined) this._problem = sanitizeString(input.problem);
    if (input.solution !== undefined) this._solution = sanitizeString(input.solution);
    if (input.technologyStack !== undefined) {
      this._technologyStack = input.technologyStack.map((t) => sanitizeString(t)).filter(Boolean);
    }
    if (input.specifications !== undefined) {
      this._specifications = input.specifications
        ? (sanitizeJsonValue(input.specifications) as Record<string, unknown>)
        : null;
    }
    if (input.outcome !== undefined) {
      this._outcome = input.outcome ? sanitizeString(input.outcome) : null;
    }
    if (input.featured !== undefined) {
      this._featured = Boolean(input.featured);
    }
  }

  validateProject(): ValidationResult {
    const base = super.validateForPublish();
    const errors = [...base.errors];
    if (!this._projectCode || this._projectCode.length < 2) errors.push('projectCode is required');
    if (!this._domainId) errors.push('domainId is required');
    if (!this._problem || this._problem.length < 10) errors.push('problem statement is required');
    if (!this._solution || this._solution.length < 10) errors.push('solution statement is required');
    if (this._technologyStack.length === 0) errors.push('At least one technologyStack entry is required');
    return { valid: errors.length === 0, errors };
  }

  override validateForPublish(): ValidationResult {
    return this.validateProject();
  }

  toProjectDTO(domainMeta?: { slug: string; name: string }): ProjectDTO {
    return {
      ...super.toPublicDTO(),
      projectCode: this._projectCode,
      stage: this._stage,
      domainId: this._domainId,
      domainSlug: domainMeta?.slug,
      domainName: domainMeta?.name,
      problem: this._problem,
      solution: this._solution,
      technologyStack: this.technologyStack,
      specifications: this.specifications,
      outcome: this._outcome,
      featured: this._featured,
    };
  }

  toAdminProjectDTO(domainMeta?: { slug: string; name: string }): AdminProjectDTO {
    return {
      ...this.toProjectDTO(domainMeta),
      createdBy: this._createdBy,
      updatedBy: this._updatedBy,
      createdAt: this._createdAt,
      updatedAt: this._updatedAt,
      mediaLinks: this.mediaLinks,
      reviewerNote: this._reviewerNote,
    };
  }

  override clone(): Project {
    return new Project({
      id: this._id,
      type: 'project',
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
      projectCode: this._projectCode,
      stage: this._stage,
      domainId: this._domainId,
      problem: this._problem,
      solution: this._solution,
      technologyStack: this.technologyStack,
      specifications: this.specifications,
      outcome: this._outcome,
      featured: this._featured,
    });
  }
}
