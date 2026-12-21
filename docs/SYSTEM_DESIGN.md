# TechToVate Platform — System Design & Architecture Blueprint

> **Revision:** 1.0 (Aligned to PDF Blueprint REV 1.0, 15 December 2026)  
> **Scope:** Public website, Admin CMS, Project portfolio, Product catalogue, Research publishing, Media library, Enquiries & transactional Outbox, and Advisory Drone Configurator.  
> **Status:** Implemented target-state architecture with SQLite + Persistent Disk default mode and in-memory test mode.

---

## Document Control & Design Baseline

| Item | Decision / Implementation | Status |
|---|---|---|
| **Product** | TechToVate company website + Admin CMS + portfolio + product catalogue + research + drone configurator | Implemented |
| **Frontend** | React 18 + Vite 5 + React Router 6 + Tailwind CSS (`client/`) | Implemented |
| **Backend** | Node.js 20 + Express 4 REST API in TypeScript (`server/`) | Implemented |
| **Hosting (Target)** | Frontend: Vercel (`vercel.json`); API: Render (`render.yaml`) | Configured |
| **Persistence** | SQLite (`better-sqlite3`, WAL mode, `PRAGMA foreign_keys=ON`) + Persistent Disk (`UPLOAD_DIR`) | Implemented |
| **Test Mode** | Optional `STORAGE_MODE=memory` for fast isolated unit/integration tests | Implemented |
| **Email Delivery** | `SmtpEmailAdapter` (`nodemailer`) with transactional Outbox & `MockEmailAdapter` fallback | Implemented |
| **Source Control** | GitHub CI workflow (`.github/workflows/ci.yml`); secrets outside Git (`.env.example`, `.gitignore`) | Configured |
| **Key Principle** | Public pages read **published** content only; drafts return `404` | Enforced |
| **CMS Principle** | `draft → in_review → published → archived` (+ `deleted` soft-delete) with optimistic lock & audit trail | Enforced |
| **Non-goal / Boundary** | No flight-control or live drone telemetry; configurator is **advisory only** unless validated by engineering | Enforced |

---

## 01 — System Context (Level 0)

```mermaid
flowchart LR
    Visitor["Visitor<br/>Browse published content<br/>Submit enquiry / configure drone"]
    Editor["CMS Editor<br/>Authenticate, draft content,<br/>upload media, submit for review"]
    Reviewer["Reviewer / Administrator<br/>Review, publish/unpublish,<br/>manage users, roles, audit logs"]

    Platform["TECHTOVATE PLATFORM<br/>React + Vite UI + Express REST API<br/>SQLite + Persistent Disk + Outbox Worker"]

    Email["External Email Provider<br/>SMTP / Provider API"]
    Disk["Persistent Disk / Storage<br/>/var/data/app.sqlite<br/>/var/data/uploads/"]
    Ops["Monitoring & Operators<br/>/health, /ready, structured logs,<br/>backups & restore drills"]

    Visitor -- "HTTPS" --> Platform
    Editor -- "HTTPS + JWT / Cookie + CSRF" --> Platform
    Reviewer -- "HTTPS + RBAC" --> Platform
    Platform -- "SMTP / notification" --> Email
    Platform -- "SQL + atomic file IO" --> Disk
    Platform -- "Logs / health probes" --> Ops
```

---

## 02 — High-Level Architecture

```mermaid
flowchart TB
    Browser["Browser / Client<br/>Public Visitor UI & Admin Authoring UI"]
    FE["Frontend — React + Vite (client/)<br/>Route resolver, API client, form validation"]
    API["Backend — Express API (server/src/http/)<br/>Helmet CSP, CORS allowlist, rate limits,<br/>requestId, Zod validators, auth & RBAC middleware"]
    SVC["Application Services (server/src/application/)<br/>ContentService, PublishService, ProjectService,<br/>ProductService, ResearchService, MediaService,<br/>EnquiryService, OutboxWorker, ConfiguratorService,<br/>AuthService, AuditService, AdminSystemService"]
    DOM["Domain Layer (server/src/domain/)<br/>Entities, State Machine, CompatibilityRuleEngine,<br/>LRUCache, mediaSignature, Repository Interfaces"]
    INFRA["Infrastructure (server/src/infrastructure/)<br/>SQLiteDatabase + SQLite*Repositories,<br/>CachingContentRepository, PersistentDiskStorage,<br/>SmtpEmailAdapter, HmacTokenProvider, ScryptHasher"]
    DB["Persistence Layer<br/>SQLite (WAL, FK=ON) + Persistent UPLOAD_DIR"]

    Browser -- "HTTPS" --> FE
    FE -- "JSON REST / HTTPS" --> API
    API --> SVC
    SVC --> DOM
    INFRA -. "implements" .-> DOM
    SVC -- "repository / adapter contracts" --> INFRA
    INFRA --> DB
```

### Public / Admin Separation
- Public endpoints (`/api/public/*`) query only `status = 'published'` records and map strict public DTO allowlists.
- Missing or unpublished records always return `404` (never leaking draft existence).
- Admin endpoints (`/api/admin/*`) enforce authentication (`401`), RBAC permission checks (`403`), optimistic locking (`409`), CSRF checks for cookie-authenticated mutations (`403`), and append-only audit logging.

---

## 03 — Deployment & Infrastructure Topology

- **Vercel Edge / Frontend** (`vercel.json`): builds `client/dist`, SPA fallback rewrite to `/index.html`, immutable cache headers on `/assets/*`, security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), API proxy rewrites to Render.
- **Render Web Service** (`render.yaml`): single Node.js Express process running `node server/dist/index.js`, health check on `/health`, readiness check on `/ready` (validates SQLite ping, `foreign_keys=1`, `journal_mode=wal`, applied migration count).
- **Render Persistent Disk** (`/var/data`):
  - `DATABASE_PATH=/var/data/app.sqlite` (WAL mode)
  - `UPLOAD_DIR=/var/data/uploads`
  - Online backup script: `npm run backup` (`server/scripts/backup-sqlite.mjs`) uses SQLite's online backup API and runs `PRAGMA integrity_check`.
- **CI Pipeline** (`.github/workflows/ci.yml`): runs `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` on Node 20 for every push/PR to `main`.
- **Graceful Shutdown**: `server/src/index.ts` handles `SIGTERM` and `SIGINT`, stops the HTTP server, clears the outbox poll interval, and cleanly closes SQLite.

> **Availability Note:** A single Render service + SQLite on a local persistent disk is the pragmatic Stage 1 architecture — **not** multi-region HA. Daily + pre-release backups and restore drills are mandatory.

---

## 04 — Component / Module Diagram & Dependency Rule

| Layer | Path | Key Components |
|---|---|---|
| **HTTP / Interface** | `server/src/http/` | `app.ts`, `middleware.ts`, `validators.ts` (Zod schemas, Helmet CSP, CORS, rate limiters, auth, RBAC, CSRF, error mapper) |
| **Application Services** | `server/src/application/` | `AuthService`, `ContentService`, `PublishService`, `ProjectService`, `ProductService`, `ResearchService`, `MediaService`, `EnquiryService`, `OutboxWorker`, `ConfiguratorService`, `AuditService`, `AdminSystemService` |
| **Domain** | `server/src/domain/` | `ContentItem`, `Project`, `Product`, `ResearchArticle`, `MediaAsset`, `User`, `Enquiry`, `OutboxEvent`, `AuditEvent`, `ConfiguratorSession`, `CompatibilityRuleEngine`, `LRUCache`, `mediaSignature`, `errors.ts`, `repositories.ts`, `types.ts` |
| **Infrastructure** | `server/src/infrastructure/` | `sqlite/` (`SQLiteDatabase`, `schema.ts`, `repositories.ts`, `seed.ts`), `inMemory/`, `cache/CachingContentRepository.ts`, `storage/PersistentDiskStorage.ts`, `email/SmtpEmailAdapter.ts`, `tokenProvider.ts`, `crypto.ts`, `env.ts`, `logger.ts` |

**Dependency Rule (DIP enforced):**
- Domain has **zero** imports from Express, `better-sqlite3`, `nodemailer`, or filesystem APIs.
- Application services depend **only** on `domain/` interfaces (`IContentRepository`, `IFileStorage`, `IEmailAdapter`, `ICacheInvalidator`, `IPasswordHasher`, `ITokenProvider`, `IAuditService`, `ILogger`).
- Infrastructure implements those contracts and is wired at the composition root (`server/src/http/app.ts`).

---

## 05–07 — UML Class Models & Service Contracts

```mermaid
classDiagram
    class ContentItem {
        -id: UUID
        -type: ContentType
        -slug: string
        -title: string
        -summary: string?
        -body: JSON
        -status: ContentStatus
        -version: int
        -publishedAt: DateTime?
        +submit(actorId, now)
        +requestChanges(actorId, note, now)
        +publish(actorId, now, reviewerNote?)
        +unpublish(actorId, now)
        +archive(actorId, now)
        +restore(actorId, now)
        +canTransitionTo(next) boolean
        +toPublicDTO() PublicContentDTO
    }
    class Project {
        -projectCode: string
        -stage: ProjectStage
        -domainId: UUID
        -problem: string
        -solution: string
        -technologyStack: string[]
        -specifications: JSON?
        -outcome: string?
        -featured: boolean
        +validateProject() ValidationResult
        +toProjectDTO() ProjectDTO
    }
    class Product {
        -sku: string
        -availability: string
        -priceLabel: string?
        -featured: boolean
        +validateSKU() ValidationResult
        +toPublicDTO() ProductDTO
    }
    class ResearchArticle {
        -abstract: string
        -authors: string[]
        -tags: string[]
        -publishedOn: string?
        +validateMetadata() ValidationResult
        +toPublicDTO() ResearchDTO
    }
    class MediaAsset {
        -id: UUID
        -storageKey: string
        -mimeType: string
        -sizeBytes: int
        -checksum: string
        +validateUpload()
        +generatePublicUrl() string
    }
    class Enquiry {
        -id: UUID
        -reference: string
        -status: EnquiryStatus
        +validate() ValidationResult
        +markReviewed(userId, now)
        +close(reason, userId, now)
    }
    class OutboxEvent {
        -id: UUID
        -eventType: string
        -status: OutboxStatus
        -attempts: int
        -idempotencyKey: string
        +markSent(messageId, now)
        +recordFailure(error, nowMs, jitterMs)
        +replay(now)
    }

    ContentItem <|-- Project
    ContentItem <|-- Product
    ContentItem <|-- ResearchArticle
    ContentItem "*" o-- "*" MediaAsset : content_media
    Enquiry "1" ..> "1" OutboxEvent : enqueues
```

**Typed Application Error Contract (`server/src/domain/errors.ts`):**  
`BadRequestError (400)`, `UnauthorizedError (401)`, `ForbiddenError (403)`, `NotFoundError (404)`, `ConflictError (409)`, `PayloadTooLargeError (413)`, `UnsupportedMediaTypeError (415)`, `ValidationError (422)`, `RateLimitError (429)`, `StorageError (500)`. Raw stack traces are logged server-side with `requestId` and never returned to clients.

---

## 08–09 — Relational Database Schema (SQLite ERD)

Implemented in `server/src/infrastructure/sqlite/schema.ts` (Migration `001`):

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : included
    users ||--o{ content_items : authors
    users ||--o{ media_assets : uploads
    users ||--o{ enquiries : assigned_to
    content_items ||--o{ content_media : links
    media_assets ||--o{ content_media : attached
    content_items ||--o| projects : subtype
    content_items ||--o| products : subtype
    content_items ||--o| research_articles : subtype
    domains ||--o{ projects : classifies
    config_options ||--o{ compatibility_rules : source_or_target
    enquiries |o--o{ configurator_sessions : converts_from
```

**Key Tables & Constraints:**
- **Identity & RBAC:** `users` (`UNIQUE COLLATE NOCASE email`, `CHECK status`), `roles`, `permissions`, `user_roles` (composite PK), `role_permissions` (composite PK), `revoked_sessions` (persists logout revocations across restarts).
- **Content & Subtypes:** `content_items` (`UNIQUE(type, slug)`, `CHECK status`, `CHECK version >= 1`, `idx_content_type_status_pub`), `projects` (`UNIQUE project_code`, `FK domain_id RESTRICT`), `products` (`UNIQUE sku`), `research_articles` (`idx_research_published_on`).
- **Media:** `media_assets` (`UNIQUE storage_key`, `CHECK size_bytes > 0`, `idx_media_checksum`), `content_media` (`FK media_id ON DELETE RESTRICT`, `FK content_id ON DELETE CASCADE`).
- **Operations:** `domains`, `enquiries` (`UNIQUE reference`, `idx_enquiries_status_created`), `audit_events` (append-only, `idx_audit_entity_created`), `outbox_events` (`UNIQUE idempotency_key`, `idx_outbox_due`), `platform_settings` (singleton row `id = 1`).
- **Configurator:** `config_options` (`UNIQUE(category, code)`), `compatibility_rules` (`FK source/target ON DELETE CASCADE`), `configurator_sessions` (`idx_config_sessions_expires`, `idx_config_sessions_key_hash`).
- **Migrations:** `schema_migrations(version, name, applied_at)` executed automatically before `/ready` returns `200`.

---

## 10–13 — Key Runtime Sequences

### Public Project Read (`GET /api/public/projects/:slug`)
```mermaid
sequenceDiagram
    participant V as Visitor
    participant UI as React UI
    participant API as Express API
    participant SVC as ProjectService
    participant DB as SQLite

    V->>UI: GET /projects/resqdrone
    UI->>API: GET /api/public/projects/resqdrone
    API->>SVC: getPublishedBySlug(slug)
    SVC->>DB: SELECT ... WHERE slug=? AND status='published'
    alt found
        DB-->>SVC: Project + ordered MediaLinks
        SVC-->>API: ProjectDTO (200, Cache-Control: 60s)
    else missing or draft
        DB-->>SVC: null
        SVC-->>API: NotFoundError (404, no draft leak)
    end
```

### Atomic CMS Publish (`POST /api/admin/content/:id/publish`)
1. `authenticate` verifies token + persistent revocation store; `requirePermission('CONTENT_PUBLISH')` enforces RBAC.
2. `PublishService.publish()` opens `BEGIN IMMEDIATE` transaction.
3. Checks `entity.version === expectedVersion` and legal transition `in_review → published`.
4. Updates SQLite with `WHERE id = ? AND version = ?`; `changes === 0` throws `409 Conflict`.
5. Appends redacted `AuditEvent` inside the same transaction and commits.
6. Calls `cacheInvalidator.invalidate(type, slug)` **only after commit**.

### Media Upload (`POST /api/admin/media`)
1. Checks `MEDIA_UPLOAD` permission and 5 MB cap (`multer`).
2. Detects real MIME type via **magic bytes** (`detectImageMimeType` — PNG/JPEG/WEBP/safe SVG); never trusts client `Content-Type`.
3. Generates random UUID `storageKey`, rejects path traversal, writes atomically to `UPLOAD_DIR` (`temp → rename`).
4. Inserts `media_assets` row in SQLite; if metadata insert fails, compensates by removing stored file from disk.
5. Deletion checks `content_media` references + SQLite `ON DELETE RESTRICT`; blocks deleting media used by published content (`409`).

### Enquiry Submission & Transactional Outbox (`POST /api/public/enquiries`)
1. Per-IP-hash rate limit (`10 req/min`) + Zod validation + honeypot check.
2. Persists `enquiries` row (`status='new'`) **before** attempting email delivery.
3. Inserts `outbox_events` row with unique `idempotency_key = "enq:<enquiryId>"`.
4. Returns `201 { id, reference, status, createdAt }` immediately.
5. `OutboxWorker` dispatches async via `IEmailAdapter` (plus periodic timer every `OUTBOX_POLL_INTERVAL_MS`), retries with exponential backoff + jitter up to 8 attempts, transitions exhausted events to `dead_letter` for audited manual replay.

---

## 14–15 — Content Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> in_review : submit() [CONTENT_EDIT]
    in_review --> draft : requestChanges() [CONTENT_REVIEW]
    in_review --> published : publish() [CONTENT_PUBLISH + expectedVersion]
    published --> draft : unpublish() [CONTENT_PUBLISH]
    draft --> archived : archive() [ARCHIVE_CONTENT]
    in_review --> archived : archive() [ARCHIVE_CONTENT]
    published --> archived : archive() [ARCHIVE_CONTENT]
    archived --> published : restore() [ARCHIVE_CONTENT]
    archived --> draft : restore/unpublish
    draft --> deleted : softDelete()
    archived --> deleted : softDelete()
```

---

## 16 — API Contracts Summary

| Method | Endpoint | Auth / Permission | Success | Key Errors |
|---|---|---|---|---|
| `GET` | `/health`, `/ready` | Public | `200` health / DB status | `503` |
| `POST` | `/api/auth/login` | Public + rate limit | `200 { accessToken, csrfToken, user }` | `400, 401, 429` |
| `POST` | `/api/auth/logout` | Authenticated | `200 { ok: true }` | `401` |
| `GET` | `/api/auth/me` | Authenticated | `200 { user }` | `401` |
| `GET` | `/api/public/content/:type/:slug` | Public | `200 PublicContentDTO` | `400, 404, 500` |
| `GET` | `/api/public/domains` | Public | `200 { items }` | `500` |
| `GET` | `/api/public/projects` | Public | `200 Page<ProjectDTO>` | `400, 500` |
| `GET` | `/api/public/projects/:slug` | Public | `200 ProjectDTO` | `404, 500` |
| `GET` | `/api/public/products` / `/:slug` | Public | `200 Page / ProductDTO` | `400, 404, 500` |
| `GET` | `/api/public/research` / `/:slug` | Public | `200 Page / ResearchDTO` | `400, 404, 500` |
| `GET` | `/api/public/media/:storageKey` | Public | `200` binary (`nosniff`) | `404` |
| `POST` | `/api/public/enquiries` | Public + rate limit | `201 { id, reference }` | `400, 422, 429` |
| `GET` | `/api/public/configurator/options` | Public | `200` categorized options | `500` |
| `POST` | `/api/public/configurator/evaluate` | Public | `200 { result, sessionId }` | `400, 422` |
| `POST` | `/api/public/configurator/enquiries` | Public + rate limit | `201 { receipt, evaluation }` | `400, 422, 429` |
| `GET` | `/api/admin/overview` | `CONTENT_READ` | `200` stats & review queue | `401, 403` |
| `GET/POST/PATCH` | `/api/admin/content[/:id]` | `CONTENT_READ/CREATE/EDIT` | `200 / 201` | `401, 403, 404, 409, 422` |
| `POST` | `/api/admin/content/:id/{submit,request-changes,publish,unpublish,archive,restore}` | Lifecycle perms | `200 PublishResult` | `401, 403, 404, 409, 422` |
| `GET/POST/PATCH` | `/api/admin/{projects,products,research}` | `CONTENT_READ/CREATE/EDIT` | `200 / 201` | `401, 403, 409, 422` |
| `GET/POST` | `/api/admin/domains` | `CONTENT_READ / EDIT` | `200 / 201` | `401, 403, 409` |
| `GET/POST/DELETE` | `/api/admin/media[/:id]` | `CONTENT_READ/MEDIA_UPLOAD/DELETE` | `200 / 201` | `401, 403, 409, 413, 415` |
| `GET/POST` | `/api/admin/enquiries[/:id/{review,close}]` | `ENQUIRY_MANAGE` | `200` | `401, 403, 404, 409` |
| `GET/POST/PATCH` | `/api/admin/users[/:id]` | `USER_MANAGE` | `200 / 201` | `401, 403, 409` |
| `GET/PATCH` | `/api/admin/roles[/:id]` | `ROLE_MANAGE` | `200` | `401, 403` |
| `GET/PATCH` | `/api/admin/settings` | `SETTINGS_MANAGE` | `200` | `401, 403` |
| `GET/POST/DELETE` | `/api/admin/configurator/{options,rules}` | `SETTINGS_MANAGE` | `200 / 201` | `401, 403, 409` |
| `GET` | `/api/admin/audit` | `AUDIT_READ` | `200 Page<AuditEvent>` | `401, 403` |
| `GET/POST` | `/api/admin/outbox[/:id/replay]` | `AUDIT_READ / SETTINGS_MANAGE` | `200` | `401, 403, 404` |

---

## 17–20 — Security, Performance, Caching & Outbox Controls

- **Passwords:** `scrypt` per-user random salt with `crypto.timingSafeEqual` verification.
- **Sessions & CSRF:** HS256 JWT (`HmacTokenProvider`), `HttpOnly` `SameSite=Lax` cookie + `ttv_csrf` double-submit token enforced on cookie-authenticated mutating requests, persistent `revoked_sessions` table in SQLite. Production startup fails fast if `JWT_SECRET`, `DATABASE_PATH`, or `UPLOAD_DIR` is missing.
- **Headers & CORS:** `helmet` with restrictive CSP (`default-src 'none'`, `img-src 'self' data:`, `frame-ancestors 'none'`), explicit `CORS_ORIGIN` allowlist, `X-Content-Type-Options: nosniff` on media responses.
- **Injection / XSS / Abuse:** Parameterized SQL only, allowlisted `ORDER BY` sort keys, `sanitizeString`/`sanitizeJsonValue`, Zod input validation, magic-byte file inspection, path traversal confinement in `PersistentDiskStorage`, IP-hashed rate limiting, honeypot field, `AuditEvent` sensitive-key redaction.
- **Caching:** Decorator `CachingContentRepository` backed by O(1) `LRUCache<K,V>` (HashMap + doubly-linked list, Appendix E) with post-commit invalidation on publish/unpublish/archive/restore.
- **Outbox Guarantee:** At-least-once delivery with unique `idempotency_key`, exponential backoff + jitter (max 8 attempts), dead-letter visibility, and audited manual replay.

---

## 21–22 — Drone Configurator & UI Route Architecture

- **Rule Engine (`CompatibilityRuleEngine`):** Strategy-pattern deterministic evaluator (`MassBudgetRule`, `PowerEnvelopeRule`, `MountCompatibilityRule`, `PropulsionEnvelopeRule`, plus DB-stored non-executable rules). Outputs `PASS` / `WARN` / `BLOCK`. Server always re-evaluates browser selections before enquiry creation.
- **Public Routes:** `/`, `/technologies`, `/aerospace`, `/drones`, `/projects`, `/projects/:slug`, `/products`, `/research`, `/about`, `/contact`.
- **Admin Routes (`/admin/login` & `/admin/*`):** 15 modules inside `AdminShell` (`overview`, `media`, `homepage`, `domains`, `aerospace`, `drones`, `projects`, `products`, `research`, `navigation`, `company`, `users`, `roles`, `settings`, `audit`).

---

## 23–26 — Test Strategy, SOLID & Pattern Mapping

- **Test Suites (`npm test`):**
  - `server/src/tests/platform.test.ts`: LRUCache invariants (Appendix E), `ContentItem` state machine, deterministic configurator rules, `AuditEvent` redaction, public/admin separation, RBAC (`401`/`403`), optimistic locking (`409`), magic-byte upload rejection (`415`), media reference delete protection (`409`), configurator → enquiry + outbox.
  - `server/src/tests/sqlite.test.ts`: idempotent migrations, `PRAGMA foreign_keys=ON`, WAL mode, duplicate slug constraint, FK violation, optimistic lock conflict, full restart + online backup/restore persistence (projects, disk media binaries, enquiries, audit trail, revoked sessions), SQLi-safe search, path traversal rejection, CSRF rejection, CSP header check.
- **Patterns Applied:** SRP (`PublishService`), OCP (`ICompatibilityRule`), LSP (`IFileStorage`: `PersistentDiskStorage` / `InMemoryFileStorage`), ISP (focused repository interfaces), DIP (domain-only dependencies in `application/`), Factory Method (`NotificationAdapterFactory`), Strategy (compatibility rules), Observer/Outbox (`OutboxEvent`), Adapter (`SmtpEmailAdapter` / `MockEmailAdapter`), Decorator (`CachingContentRepository`), Command (`PublishService` transitions).

---

## 27–28 — Environment Variables & Architecture Decision Records (ADRs)

See `.env.example` for the full list of required environment variables.

| ID | Decision / Assumption | Current Repo Status | Priority |
|---|---|---|---|
| **ADR-01** | SQLite + persistent disk for Stage 1 | Implemented via `better-sqlite3` (WAL, FK=ON) + `render.yaml` `/var/data` mount; migrate to PostgreSQL when concurrent writes / multi-instance scaling warrant it | High |
| **ADR-02** | React SPA + Express REST API | Confirmed (`client/` Vite + React 18, `server/` Express 4 + TypeScript) | High |
| **ADR-03** | Typed subtype tables + JSON body | Implemented (`content_items` + `projects`, `products`, `research_articles` + `body_json`/`specs_json`) | High |
| **ADR-04** | Session/Cookie vs Bearer JWT | Hybrid supported: `Authorization: Bearer` + `HttpOnly SameSite=Lax` cookie with double-submit CSRF token & persistent `revoked_sessions` table | High |
| **ADR-05** | Transactional Email Outbox | Implemented (`outbox_events` + `OutboxWorker` + `SmtpEmailAdapter` / `MockEmailAdapter`, 8 max attempts, dead-letter replay) | Medium |
| **ADR-06** | Configurator is advisory only | Enforced in UI disclosures and server-side `CompatibilityRuleEngine`; real component specs still require engineering sign-off before production | **Critical** |
| **ADR-07** | Media on persistent disk initially | Implemented via `PersistentDiskStorage` (`UPLOAD_DIR`); move to S3/R2 + CDN when media volume or multi-instance access grows | High |
| **ADR-08** | Separate Editor / Reviewer / Admin roles | Implemented via DB-backed `roles` & `role_permissions`; `CONTENT_PUBLISH` is separated from `CONTENT_EDIT` | Medium |

> **Deviation Note (PDF vs. Repo):** `HmacTokenProvider` implements HS256 JWT natively using Node `node:crypto` instead of an external `jsonwebtoken` package; password hashing uses Node built-in `crypto.scryptSync` with `timingSafeEqual` instead of `bcrypt`/`argon2` (zero native-build overhead alongside `better-sqlite3`). Both satisfy the security contract in Page 20.
