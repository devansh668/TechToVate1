export type UUID = string;
export type DateTime = string;

export type ContentType =
  | 'homepage'
  | 'domain'
  | 'aerospace'
  | 'drones'
  | 'project'
  | 'product'
  | 'research'
  | 'about'
  | 'navigation';

export type ContentStatus = 'draft' | 'in_review' | 'published' | 'archived' | 'deleted';

export type ProjectStage = 'concept' | 'prototype' | 'testing' | 'field_trial' | 'deployed';

export type UserStatus = 'active' | 'disabled';

export type EnquiryStatus = 'new' | 'reviewed' | 'closed';

export type OutboxStatus = 'pending' | 'processing' | 'sent' | 'dead_letter';

export type MediaRole = 'hero' | 'gallery' | 'thumbnail' | 'diagram' | 'datasheet';

export type ConfiguratorCategory = 'platform' | 'frame' | 'propulsion' | 'payload' | 'electronics';

export type RuleSeverity = 'PASS' | 'WARN' | 'BLOCK';

export type PermissionCode =
  | 'CONTENT_READ'
  | 'CONTENT_CREATE'
  | 'CONTENT_EDIT'
  | 'CONTENT_REVIEW'
  | 'CONTENT_PUBLISH'
  | 'ARCHIVE_CONTENT'
  | 'MEDIA_UPLOAD'
  | 'MEDIA_DELETE'
  | 'ENQUIRY_MANAGE'
  | 'USER_MANAGE'
  | 'ROLE_MANAGE'
  | 'SETTINGS_MANAGE'
  | 'AUDIT_READ';

export interface Principal {
  userId: UUID;
  email: string;
  displayName: string;
  roles: string[];
  permissions: PermissionCode[];
  sessionId: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ContentMediaLink {
  mediaId: UUID;
  role: MediaRole;
  sortOrder: number;
}

export interface MediaDTO {
  id: UUID;
  storageKey: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  altText: string;
  checksum: string;
  publicUrl: string;
  createdAt: DateTime;
}

export interface PublicContentDTO {
  id: UUID;
  type: ContentType;
  slug: string;
  title: string;
  summary: string | null;
  body: Record<string, unknown>;
  status: ContentStatus;
  publishedAt: DateTime | null;
  version: number;
  media?: Array<MediaDTO & { role: MediaRole; sortOrder: number }>;
}

export interface AdminContentDTO extends PublicContentDTO {
  createdBy: UUID;
  updatedBy: UUID;
  createdAt: DateTime;
  updatedAt: DateTime;
  mediaLinks: ContentMediaLink[];
  reviewerNote?: string | null;
}

export interface ProjectDTO extends PublicContentDTO {
  projectCode: string;
  stage: ProjectStage;
  domainId: UUID;
  domainSlug?: string;
  domainName?: string;
  problem: string;
  solution: string;
  technologyStack: string[];
  specifications: Record<string, unknown> | null;
  outcome: string | null;
  featured: boolean;
}

export interface AdminProjectDTO extends ProjectDTO {
  createdBy: UUID;
  updatedBy: UUID;
  createdAt: DateTime;
  updatedAt: DateTime;
  mediaLinks: ContentMediaLink[];
  reviewerNote?: string | null;
}

export interface ProductDTO extends PublicContentDTO {
  sku: string;
  availability: string;
  priceLabel: string | null;
  featured: boolean;
}

export interface AdminProductDTO extends ProductDTO {
  createdBy: UUID;
  updatedBy: UUID;
  createdAt: DateTime;
  updatedAt: DateTime;
  mediaLinks: ContentMediaLink[];
  reviewerNote?: string | null;
}

export interface ResearchDTO extends PublicContentDTO {
  abstract: string;
  authors: string[];
  tags: string[];
  publishedOn: string | null;
}

export interface AdminResearchDTO extends ResearchDTO {
  createdBy: UUID;
  updatedBy: UUID;
  createdAt: DateTime;
  updatedAt: DateTime;
  mediaLinks: ContentMediaLink[];
  reviewerNote?: string | null;
}

export interface PublishResult {
  id: UUID;
  status: ContentStatus;
  version: number;
  publishedAt: DateTime;
}

export interface EnquiryReceipt {
  id: UUID;
  reference: string;
  status: EnquiryStatus;
  createdAt: DateTime;
}

export interface RuleResult {
  ruleId: string;
  ruleName: string;
  severity: RuleSeverity;
  message: string;
  details?: Record<string, unknown>;
}

export interface ConfiguratorSelection {
  platformId: UUID | null;
  frameId: UUID | null;
  propulsionId: UUID | null;
  payloadIds: UUID[];
  electronicsIds: UUID[];
}

export interface CompatibilityResult {
  overallStatus: RuleSeverity;
  ruleEngineVersion: string;
  evaluatedAt: DateTime;
  rules: RuleResult[];
  warnings: string[];
  blockedReasons: string[];
  assumptions: string[];
  advisoryNotice: string;
  metrics: {
    totalMassGrams: number;
    maxTakeoffGrams: number;
    payloadMassGrams: number;
    payloadLimitGrams: number;
    totalPowerWatts: number;
    batteryCapacityWh: number;
    estimatedEnduranceMinutes: number;
  };
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeString(input: string): string {
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/on\w+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

export function sanitizeJsonValue(val: unknown): unknown {
  if (typeof val === 'string') {
    return sanitizeString(val);
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeJsonValue);
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = sanitizeJsonValue(v);
    }
    return out;
  }
  return val;
}
