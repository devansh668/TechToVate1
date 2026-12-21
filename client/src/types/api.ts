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
export type EnquiryStatus = 'new' | 'reviewed' | 'closed';
export type RuleSeverity = 'PASS' | 'WARN' | 'BLOCK';
export type ConfiguratorCategory = 'platform' | 'frame' | 'propulsion' | 'payload' | 'electronics';

export interface MediaDTO {
  id: string;
  storageKey: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  altText: string;
  checksum: string;
  publicUrl: string;
  createdAt: string;
  role?: string;
  sortOrder?: number;
  refCount?: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PublicContentDTO {
  id: string;
  type: ContentType;
  slug: string;
  title: string;
  summary: string | null;
  body: Record<string, unknown>;
  status: ContentStatus;
  publishedAt: string | null;
  version: number;
  media?: MediaDTO[];
  reviewerNote?: string | null;
  updatedAt?: string;
}

export interface DomainCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ProjectDTO extends PublicContentDTO {
  projectCode: string;
  stage: ProjectStage;
  domainId: string;
  domainSlug?: string;
  domainName?: string;
  problem: string;
  solution: string;
  technologyStack: string[];
  specifications: Record<string, unknown> | null;
  outcome: string | null;
  featured: boolean;
}

export interface ProductDTO extends PublicContentDTO {
  sku: string;
  availability: string;
  priceLabel: string | null;
  featured: boolean;
}

export interface ResearchDTO extends PublicContentDTO {
  abstract: string;
  authors: string[];
  tags: string[];
  publishedOn: string | null;
}

export interface ConfigOption {
  id: string;
  category: ConfiguratorCategory;
  code: string;
  label: string;
  specs: Record<string, unknown>;
  active: boolean;
  createdAt: string;
}

export interface ConfiguratorSelection {
  platformId: string | null;
  frameId: string | null;
  propulsionId: string | null;
  payloadIds: string[];
  electronicsIds: string[];
}

export interface RuleResult {
  ruleId: string;
  ruleName: string;
  severity: RuleSeverity;
  message: string;
  details?: Record<string, unknown>;
}

export interface CompatibilityResult {
  overallStatus: RuleSeverity;
  ruleEngineVersion: string;
  evaluatedAt: string;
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

export interface AuthUser {
  id?: string;
  userId?: string;
  email: string;
  displayName: string;
  roles: string[];
  permissions: string[];
}

export interface EnquiryDTO {
  id: string;
  reference: string;
  name: string;
  email: string;
  organization: string | null;
  subject: string;
  message: string;
  status: EnquiryStatus;
  sourcePath: string;
  assignedTo: string | null;
  closeReason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  reviewedAt: string | null;
}
