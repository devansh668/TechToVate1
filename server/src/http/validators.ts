import { z } from 'zod';

export const contentTypeSchema = z.enum([
  'homepage',
  'domain',
  'aerospace',
  'drones',
  'project',
  'product',
  'research',
  'about',
  'navigation',
]);

export const contentStatusSchema = z.enum(['draft', 'in_review', 'published', 'archived']);

export const projectStageSchema = z.enum(['concept', 'prototype', 'testing', 'field_trial', 'deployed']);

export const mediaLinkSchema = z.object({
  mediaId: z.string().min(1),
  role: z.enum(['hero', 'gallery', 'thumbnail', 'diagram', 'datasheet']),
  sortOrder: z.number().int().min(0).default(0),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const createEnquirySchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  organization: z.string().trim().max(160).nullable().optional(),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(10).max(5000),
  sourcePath: z.string().trim().max(200).optional(),
  honeypot: z.string().max(200).optional(),
});

export const configuratorSelectionSchema = z.object({
  platformId: z.string().min(1).nullable().default(null),
  frameId: z.string().min(1).nullable().default(null),
  propulsionId: z.string().min(1).nullable().default(null),
  payloadIds: z.array(z.string().min(1)).max(8).default([]),
  electronicsIds: z.array(z.string().min(1)).max(8).default([]),
});

export const configuratorEnquirySchema = z.object({
  selection: configuratorSelectionSchema,
  contact: z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(160),
    organization: z.string().trim().max(160).nullable().optional(),
    notes: z.string().trim().max(2000).optional(),
    consentAccepted: z.boolean(),
    honeypot: z.string().max(200).optional(),
  }),
});

export const createContentSchema = z.object({
  type: contentTypeSchema,
  slug: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().max(500).nullable().optional(),
  body: z.record(z.unknown()),
  mediaLinks: z.array(mediaLinkSchema).optional(),
  idempotencyKey: z.string().max(120).optional(),
});

export const updateContentSchema = z.object({
  slug: z.string().trim().min(2).max(120).optional(),
  title: z.string().trim().min(2).max(200).optional(),
  summary: z.string().trim().max(500).nullable().optional(),
  body: z.record(z.unknown()).optional(),
  mediaLinks: z.array(mediaLinkSchema).optional(),
  expectedVersion: z.number().int().min(1),
});

export const transitionVersionSchema = z.object({
  expectedVersion: z.number().int().min(1),
  reviewerNote: z.string().trim().max(1000).optional(),
});

export const requestChangesSchema = z.object({
  expectedVersion: z.number().int().min(1),
  note: z.string().trim().min(3).max(1000),
});

export const createProjectSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().max(500).nullable().optional(),
  body: z.record(z.unknown()).optional(),
  projectCode: z.string().trim().min(2).max(40),
  stage: projectStageSchema,
  domainId: z.string().min(1),
  problem: z.string().trim().min(10).max(4000),
  solution: z.string().trim().min(10).max(4000),
  technologyStack: z.array(z.string().trim().min(1)).min(1).max(20),
  specifications: z.record(z.unknown()).nullable().optional(),
  outcome: z.string().trim().max(2000).nullable().optional(),
  featured: z.boolean().optional(),
  mediaLinks: z.array(mediaLinkSchema).optional(),
});

export const updateProjectSchema = createProjectSchema.partial().extend({
  expectedVersion: z.number().int().min(1),
});

export const createProductSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(200),
  summary: z.string().trim().max(500).nullable().optional(),
  body: z.record(z.unknown()).optional(),
  sku: z.string().trim().min(3).max(40),
  availability: z.string().trim().min(2).max(80),
  priceLabel: z.string().trim().max(80).nullable().optional(),
  featured: z.boolean().optional(),
  mediaLinks: z.array(mediaLinkSchema).optional(),
});

export const updateProductSchema = createProductSchema.partial().extend({
  expectedVersion: z.number().int().min(1),
});

export const createResearchSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(240),
  summary: z.string().trim().max(500).nullable().optional(),
  body: z.record(z.unknown()).optional(),
  abstract: z.string().trim().min(20).max(4000),
  authors: z.array(z.string().trim().min(2)).min(1).max(20),
  tags: z.array(z.string().trim().min(1)).max(20).default([]),
  publishedOn: z.string().trim().max(30).nullable().optional(),
  mediaLinks: z.array(mediaLinkSchema).optional(),
});

export const updateResearchSchema = createResearchSchema.partial().extend({
  expectedVersion: z.number().int().min(1),
});
