import crypto from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import { google } from 'googleapis';
import helmet from 'helmet';
import multer from 'multer';
import { AdminSystemService } from '../application/AdminSystemService.js';
import { AuditService } from '../application/AuditService.js';
import { AuthService } from '../application/AuthService.js';
import { ConfiguratorService } from '../application/ConfiguratorService.js';
import { ContentService, PublishService } from '../application/ContentAndPublishService.js';
import {
  ProductService,
  ProjectService,
  ResearchService,
} from '../application/DomainCatalogServices.js';
import { EnquiryService, OutboxWorker } from '../application/EnquiryAndOutboxService.js';
import { MediaService } from '../application/MediaService.js';
import { MAX_MEDIA_SIZE_BYTES } from '../domain/entities/MediaAsset.js';
import { User } from '../domain/entities/User.js';
import { BadRequestError } from '../domain/errors.js';
import {
  type IAuditRepository,
  type IContentRepository,
  type IDomainRepository,
  type IEnquiryRepository,
  type IFileStorage,
  type IMediaRepository,
  type IOptionRepository,
  type IOutboxRepository,
  type IProductRepository,
  type IProjectRepository,
  type IResearchRepository,
  type IRoleRepository,
  type ISettingsRepository,
  type IUserRepository,
} from '../domain/repositories.js';
import {
  type ConfiguratorCategory,
  type ContentStatus,
  type ContentType,
  type EnquiryStatus,
  type OutboxStatus,
  type PermissionCode,
  type ProjectStage,
} from '../domain/types.js';
import { CachingContentRepository } from '../infrastructure/cache/CachingContentRepository.js';
import { ScryptPasswordHasher } from '../infrastructure/crypto.js';
import { NotificationAdapterFactory } from '../infrastructure/email/SmtpEmailAdapter.js';
import { type AppConfig, loadConfig } from '../infrastructure/env.js';
import { InMemoryFileStorage } from '../infrastructure/fileStorage.js';
import { InMemoryStore, seedInMemoryStore } from '../infrastructure/inMemory/InMemoryStore.js';
import {
  InMemoryAuditRepository,
  InMemoryContentRepository,
  InMemoryDomainRepository,
  InMemoryEnquiryRepository,
  InMemoryMediaRepository,
  InMemoryOptionRepository,
  InMemoryOutboxRepository,
  InMemoryProductRepository,
  InMemoryProjectRepository,
  InMemoryResearchRepository,
  InMemoryRoleRepository,
  InMemorySettingsRepository,
  InMemoryUserRepository,
} from '../infrastructure/inMemory/repositories.js';
import { StructuredLogger } from '../infrastructure/logger.js';
import { SQLiteDatabase } from '../infrastructure/sqlite/SQLiteDatabase.js';
import {
  SQLiteAuditRepository,
  SQLiteContentRepository,
  SQLiteDomainRepository,
  SQLiteEnquiryRepository,
  SQLiteMediaRepository,
  SQLiteOptionRepository,
  SQLiteOutboxRepository,
  SQLiteProductRepository,
  SQLiteProjectRepository,
  SQLiteResearchRepository,
  SQLiteRevokedSessionStore,
  SQLiteRoleRepository,
  SQLiteSettingsRepository,
  SQLiteUserRepository,
} from '../infrastructure/sqlite/repositories.js';
import { seedSQLiteDatabase } from '../infrastructure/sqlite/seed.js';
import { PersistentDiskStorage } from '../infrastructure/storage/PersistentDiskStorage.js';
import { HmacTokenProvider } from '../infrastructure/tokenProvider.js';
import {
  asyncHandler,
  authenticate,
  createRateLimiter,
  errorHandler,
  requestContextMiddleware,
  requirePermission,
} from './middleware.js';
import {
  configuratorEnquirySchema,
  configuratorSelectionSchema,
  contentStatusSchema,
  contentTypeSchema,
  createContentSchema,
  createEnquirySchema,
  createProductSchema,
  createProjectSchema,
  createResearchSchema,
  loginSchema,
  projectStageSchema,
  requestChangesSchema,
  transitionVersionSchema,
  updateContentSchema,
  updateProductSchema,
  updateProjectSchema,
  updateResearchSchema,
} from './validators.js';

function param(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

export interface AppBundle {
  app: Express;
  config: AppConfig;
  store?: InMemoryStore;
  database?: SQLiteDatabase;
  fileStorage: IFileStorage;
  close: () => Promise<void>;
  services: {
    authService: AuthService;
    contentService: ContentService;
    publishService: PublishService;
    projectService: ProjectService;
    productService: ProductService;
    researchService: ResearchService;
    mediaService: MediaService;
    enquiryService: EnquiryService;
    outboxWorker: OutboxWorker;
    configuratorService: ConfiguratorService;
    adminSystemService: AdminSystemService;
  };
}

export async function createApp(overrideEnv?: Partial<AppConfig>): Promise<AppBundle> {
  const baseConfig = loadConfig();
  const config: AppConfig = { ...baseConfig, ...overrideEnv };
  const logger = new StructuredLogger();

  let store: InMemoryStore | undefined;
  let database: SQLiteDatabase | undefined;
  let fileStorage: IFileStorage;

  let rawContentRepo: IContentRepository;
  let projectRepo: IProjectRepository;
  let productRepo: IProductRepository;
  let researchRepo: IResearchRepository;
  let domainRepo: IDomainRepository;
  let mediaRepo: IMediaRepository;
  let userRepo: IUserRepository;
  let roleRepo: IRoleRepository;
  let enquiryRepo: IEnquiryRepository;
  let auditRepo: IAuditRepository;
  let outboxRepo: IOutboxRepository;
  let optionRepo: IOptionRepository;
  let settingsRepo: ISettingsRepository;
  let revocationStore: SQLiteRevokedSessionStore | undefined;

  if (config.storageMode === 'sqlite') {
    database = new SQLiteDatabase(config.databasePath);
    const applied = database.migrate();
    if (applied.length > 0) {
      logger.info('Applied SQLite migrations', { versions: applied, dbPath: config.databasePath });
    }
    const disk = new PersistentDiskStorage(config.uploadDir);
    await disk.init();
    fileStorage = disk;

    if (config.seedOnStart) {
      await seedSQLiteDatabase(database, fileStorage, logger);
    }

    rawContentRepo = new SQLiteContentRepository(database);
    projectRepo = new SQLiteProjectRepository(database);
    productRepo = new SQLiteProductRepository(database);
    researchRepo = new SQLiteResearchRepository(database);
    domainRepo = new SQLiteDomainRepository(database);
    mediaRepo = new SQLiteMediaRepository(database);
    userRepo = new SQLiteUserRepository(database);
    roleRepo = new SQLiteRoleRepository(database);
    enquiryRepo = new SQLiteEnquiryRepository(database);
    auditRepo = new SQLiteAuditRepository(database);
    outboxRepo = new SQLiteOutboxRepository(database);
    optionRepo = new SQLiteOptionRepository(database);
    settingsRepo = new SQLiteSettingsRepository(database);
    revocationStore = new SQLiteRevokedSessionStore(database);
  } else {
    store = new InMemoryStore();
    fileStorage = new InMemoryFileStorage();
    if (config.seedOnStart) {
      await seedInMemoryStore(store, fileStorage);
    }

    rawContentRepo = new InMemoryContentRepository(store);
    projectRepo = new InMemoryProjectRepository(store);
    productRepo = new InMemoryProductRepository(store);
    researchRepo = new InMemoryResearchRepository(store);
    domainRepo = new InMemoryDomainRepository(store);
    mediaRepo = new InMemoryMediaRepository(store);
    userRepo = new InMemoryUserRepository(store);
    roleRepo = new InMemoryRoleRepository(store);
    enquiryRepo = new InMemoryEnquiryRepository(store);
    auditRepo = new InMemoryAuditRepository(store);
    outboxRepo = new InMemoryOutboxRepository(store);
    optionRepo = new InMemoryOptionRepository(store);
    settingsRepo = new InMemorySettingsRepository(store);
  }

  // Decorator Pattern: O(1) LRU Cache-Aside around any IContentRepository
  const contentRepo = new CachingContentRepository(rawContentRepo, 256, 60_000);
  const passwordHasher = new ScryptPasswordHasher();
  const tokenProvider = new HmacTokenProvider(config.jwtSecret || undefined, revocationStore);
  const emailAdapter = NotificationAdapterFactory.create(config, logger);

  // Application Services (strict DIP: depend only on domain interfaces)
  const auditService = new AuditService(auditRepo);
  const authService = new AuthService(userRepo, roleRepo, tokenProvider, auditService, passwordHasher);
  const contentService = new ContentService(contentRepo, mediaRepo, auditService);
  const publishService = new PublishService(
    contentRepo,
    projectRepo,
    productRepo,
    researchRepo,
    auditService,
    contentRepo
  );
  const projectService = new ProjectService(projectRepo, domainRepo, mediaRepo, auditService);
  const productService = new ProductService(productRepo, mediaRepo, auditService);
  const researchService = new ResearchService(researchRepo, mediaRepo, auditService);
  const mediaService = new MediaService(mediaRepo, fileStorage, auditService, logger);
  const outboxWorker = new OutboxWorker(outboxRepo, emailAdapter, settingsRepo, auditService, logger);
  const enquiryService = new EnquiryService(enquiryRepo, outboxRepo, outboxWorker, auditService, logger);
  const configuratorService = new ConfiguratorService(optionRepo, enquiryService);
  const adminSystemService = new AdminSystemService(
    domainRepo,
    userRepo,
    roleRepo,
    settingsRepo,
    optionRepo,
    contentRepo,
    projectRepo,
    productRepo,
    researchRepo,
    mediaRepo,
    enquiryRepo,
    outboxRepo,
    auditService,
    passwordHasher
  );

  // In development only, ensure configured GMAIL_USER can sign in with Google OAuth2 as Administrator
  if (config.nodeEnv === 'development' && config.gmail.user) {
    const gmailEmail = config.gmail.user.trim().toLowerCase();
    const existingOwner = await userRepo.findByEmail(gmailEmail);
    if (!existingOwner) {
      const adminRole = await roleRepo.findByName('Administrator');
      if (adminRole) {
        const now = new Date().toISOString();
        await userRepo.save(
          new User({
            id: crypto.randomUUID(),
            email: gmailEmail,
            passwordHash: passwordHasher.hash(crypto.randomBytes(24).toString('hex')),
            displayName: gmailEmail.split('@')[0] || 'Gmail Admin',
            status: 'active',
            roleIds: [adminRole.id],
            createdAt: now,
            updatedAt: now,
          })
        );
        logger.info('Provisioned development Administrator account for GMAIL_USER', {
          email: gmailEmail,
        });
      }
    }
  }

  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = config.corsOrigins;

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          connectSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) {
          cb(null, true);
        } else {
          cb(new BadRequestError(`CORS origin '${origin}' is not allowlisted`));
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestContextMiddleware(logger));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_MEDIA_SIZE_BYTES },
  });

  const authRateLimit = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    keyPrefix: 'auth_login',
    disabled: config.disableRateLimit,
  });
  const enquiryRateLimit = createRateLimiter({
    windowMs: 60_000,
    max: 10,
    keyPrefix: 'public_enquiry',
    disabled: config.disableRateLimit,
  });

  // Browser noise suppression for direct backend visits (favicon / DevTools probe)
  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });
  if (config.nodeEnv !== 'production') {
    app.get('/.well-known/appspecific/com.chrome.devtools.json', (_req, res) => {
      res.status(204).end();
    });
  }

  // ==========================
  // Health & Readiness (Page 5)
  // ==========================
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'techtovate-api',
      mode: config.storageMode,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/ready', (_req, res) => {
    if (database) {
      const dbStatus = database.healthCheck();
      if (!dbStatus.ok) {
        res.status(503).json({ ready: false, mode: config.storageMode, db: dbStatus });
        return;
      }
      res.json({
        ready: true,
        mode: config.storageMode,
        db: dbStatus,
        timestamp: new Date().toISOString(),
      });
      return;
    }
    res.json({
      ready: true,
      mode: config.storageMode,
      seededUsers: store?.users.size ?? 0,
      seededProjects: store?.projects.size ?? 0,
      timestamp: new Date().toISOString(),
    });
  });

  // ==========================
  // Google / Gmail OAuth2 Routes (Login + SMTP Token Setup)
  // ==========================
  const oauthEnabled = Boolean(
    config.gmail.clientId && config.gmail.clientSecret && config.gmail.redirectUri
  );
  const oauthStates = new Map<string, { mode: 'login' | 'gmail_setup'; createdAt: number }>();
  const frontendOrigin = config.corsOrigins[0] || 'http://localhost:5173';

  const createOAuthClient = () =>
    new google.auth.OAuth2(
      config.gmail.clientId,
      config.gmail.clientSecret,
      config.gmail.redirectUri
    );

  const pruneStates = () => {
    const cutoff = Date.now() - 10 * 60_000;
    for (const [k, v] of oauthStates.entries()) {
      if (v.createdAt < cutoff) oauthStates.delete(k);
    }
  };

  app.get('/api/auth/google/status', (_req, res) => {
    res.json({
      enabled: oauthEnabled,
      gmailUserConfigured: Boolean(config.gmail.user),
      gmailSmtpReady: Boolean(oauthEnabled && config.gmail.refreshToken && config.gmail.user),
    });
  });

  if (oauthEnabled) {
    // 1) Admin CMS Login with Google / Gmail
    app.get('/api/auth/google', (_req, res) => {
      pruneStates();
      const state = crypto.randomBytes(24).toString('hex');
      oauthStates.set(state, { mode: 'login', createdAt: Date.now() });
      const oauth2Client = createOAuthClient();
      const authUrl = oauth2Client.generateAuthUrl({
        access_type: 'online',
        prompt: 'select_account',
        scope: ['openid', 'email', 'profile'],
        state,
      });
      res.redirect(authUrl);
    });

    // 2) Gmail SMTP OAuth2 refresh-token setup (non-production only)
    if (config.nodeEnv !== 'production') {
      app.get('/auth/google', (_req, res) => {
        pruneStates();
        const state = crypto.randomBytes(24).toString('hex');
        oauthStates.set(state, { mode: 'gmail_setup', createdAt: Date.now() });
        const oauth2Client = createOAuthClient();
        const authUrl = oauth2Client.generateAuthUrl({
          access_type: 'offline',
          prompt: 'consent',
          scope: ['https://mail.google.com/'],
          state,
        });
        res.redirect(authUrl);
      });
    }

    // Shared callback registered in Google Cloud Console
    app.get(
      '/auth/google/callback',
      asyncHandler(async (req, res) => {
        const code = typeof req.query.code === 'string' ? req.query.code : '';
        const state = typeof req.query.state === 'string' ? req.query.state : '';
        const oauthError = typeof req.query.error === 'string' ? req.query.error : '';

        if (oauthError) {
          res.redirect(
            `${frontendOrigin}/admin/login?error=${encodeURIComponent(`Google sign-in cancelled: ${oauthError}`)}`
          );
          return;
        }
        if (!code) {
          throw new BadRequestError('Missing OAuth2 authorization code');
        }

        const storedState = state ? oauthStates.get(state) : undefined;
        if (state) oauthStates.delete(state);
        const mode = storedState?.mode ?? (config.nodeEnv !== 'production' ? 'gmail_setup' : null);

        if (!mode) {
          throw new BadRequestError('Invalid or expired OAuth2 state parameter');
        }

        const oauth2Client = createOAuthClient();
        const { tokens } = await oauth2Client.getToken(code);

        if (mode === 'gmail_setup') {
          if (config.nodeEnv === 'production') {
            throw new BadRequestError('Gmail setup helper is disabled in production');
          }
          res.setHeader('Cache-Control', 'no-store');
          res.json({
            ok: true,
            message: tokens.refresh_token
              ? 'Copy refreshToken into server/.env as GOOGLE_REFRESH_TOKEN and restart the server.'
              : 'No refresh_token returned. Revoke prior app access at myaccount.google.com/permissions and retry /auth/google.',
            refreshToken: tokens.refresh_token ?? null,
            expiryDate: tokens.expiry_date ?? null,
            scope: tokens.scope ?? null,
          });
          return;
        }

        // mode === 'login'
        oauth2Client.setCredentials(tokens);
        const oauth2Api = google.oauth2({ version: 'v2', auth: oauth2Client });
        const profile = await oauth2Api.userinfo.get();
        const email = profile.data.email;
        const verified = profile.data.verified_email;

        if (!email || verified === false) {
          res.redirect(
            `${frontendOrigin}/admin/login?error=${encodeURIComponent('Google account email is not verified')}`
          );
          return;
        }

        try {
          const result = await authService.loginWithVerifiedEmail(email, 'google', req.ctx);
          const isProd = config.nodeEnv === 'production';

          res.cookie('ttv_session', result.accessToken, {
            httpOnly: true,
            sameSite: 'lax',
            secure: isProd,
            maxAge: result.expiresInSeconds * 1000,
            path: '/',
          });
          res.cookie('ttv_csrf', result.csrfToken, {
            httpOnly: false,
            sameSite: 'lax',
            secure: isProd,
            maxAge: result.expiresInSeconds * 1000,
            path: '/',
          });

          res.redirect(`${frontendOrigin}/admin`);
        } catch (err) {
          res.redirect(
            `${frontendOrigin}/admin/login?error=${encodeURIComponent((err as Error).message)}`
          );
        }
      })
    );
  }

  // ==========================
  // Auth Endpoints (Page 18 & 20)
  // ==========================
  app.post(
    '/api/auth/login',
    authRateLimit,
    asyncHandler(async (req, res) => {
      const body = loginSchema.parse(req.body);
      const result = await authService.login(body.email, body.password, req.ctx);
      const isProd = process.env.NODE_ENV === 'production';

      res.cookie('ttv_session', result.accessToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProd,
        maxAge: result.expiresInSeconds * 1000,
        path: '/',
      });
      res.cookie('ttv_csrf', result.csrfToken, {
        httpOnly: false,
        sameSite: 'lax',
        secure: isProd,
        maxAge: result.expiresInSeconds * 1000,
        path: '/',
      });

      res.json({
        accessToken: result.accessToken,
        csrfToken: result.csrfToken,
        expiresInSeconds: result.expiresInSeconds,
        user: result.user,
      });
    })
  );

  app.post(
    '/api/auth/logout',
    authenticate(authService),
    asyncHandler(async (req, res) => {
      await authService.logout(req.principal!, req.ctx);
      res.clearCookie('ttv_session', { path: '/' });
      res.clearCookie('ttv_csrf', { path: '/' });
      res.json({ ok: true });
    })
  );

  app.get(
    '/api/auth/me',
    authenticate(authService),
    (req, res) => {
      res.json({ user: req.principal });
    }
  );

  // ==========================
  // Public Endpoints (Page 12, 18, 23)
  // ==========================
  app.get(
    '/api/public/content/:type/:slug',
    asyncHandler(async (req, res) => {
      const parsedType = contentTypeSchema.safeParse(req.params.type);
      if (!parsedType.success) {
        throw new BadRequestError('Invalid content type');
      }
      const dto = await contentService.getPublished(parsedType.data as ContentType, param(req.params.slug));
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(dto);
    })
  );

  app.get(
    '/api/public/domains',
    asyncHandler(async (_req, res) => {
      const domains = await adminSystemService.listDomains(true);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json({ items: domains });
    })
  );

  app.get(
    '/api/public/projects',
    asyncHandler(async (req, res) => {
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 12;
      const domainSlug = typeof req.query.domain === 'string' ? req.query.domain : undefined;
      const stageRaw = typeof req.query.stage === 'string' && req.query.stage ? req.query.stage : undefined;
      const stage = stageRaw ? (projectStageSchema.parse(stageRaw) as ProjectStage) : undefined;
      const featured = req.query.featured === 'true' ? true : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
      const sort = ['newest', 'featured', 'title'].includes(sortRaw)
        ? (sortRaw as 'newest' | 'featured' | 'title')
        : 'newest';

      const result = await projectService.listPublished({
        page,
        limit,
        domainSlug,
        stage,
        featured,
        search,
        sort,
      });
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(result);
    })
  );

  app.get(
    '/api/public/projects/:slug',
    asyncHandler(async (req, res) => {
      const dto = await projectService.getPublishedBySlug(param(req.params.slug));
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(dto);
    })
  );

  app.get(
    '/api/public/products',
    asyncHandler(async (req, res) => {
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 12;
      const availability = typeof req.query.availability === 'string' ? req.query.availability : undefined;
      const featured = req.query.featured === 'true' ? true : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const result = await productService.listPublished({ page, limit, availability, featured, search });
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(result);
    })
  );

  app.get(
    '/api/public/products/:slug',
    asyncHandler(async (req, res) => {
      const dto = await productService.getPublishedBySlug(param(req.params.slug));
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(dto);
    })
  );

  app.get(
    '/api/public/research',
    asyncHandler(async (req, res) => {
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 12;
      const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const result = await researchService.listPublished({ page, limit, tag, search });
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(result);
    })
  );

  app.get(
    '/api/public/research/:slug',
    asyncHandler(async (req, res) => {
      const dto = await researchService.getPublishedBySlug(param(req.params.slug));
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(dto);
    })
  );

  app.get(
    '/api/public/media/:storageKey',
    asyncHandler(async (req, res) => {
      const { buffer, mimeType } = await mediaService.getPublicFile(param(req.params.storageKey));
      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buffer);
    })
  );

  app.post(
    '/api/public/enquiries',
    enquiryRateLimit,
    asyncHandler(async (req, res) => {
      const input = createEnquirySchema.parse(req.body);
      const receipt = await enquiryService.create(input, req.ctx);
      res.status(201).json(receipt);
    })
  );

  // Public Drone Configurator (Page 23)
  app.get(
    '/api/public/configurator/options',
    asyncHandler(async (_req, res) => {
      const catalog = await configuratorService.getCatalog();
      res.json(catalog);
    })
  );

  app.post(
    '/api/public/configurator/evaluate',
    asyncHandler(async (req, res) => {
      const selection = configuratorSelectionSchema.parse(req.body);
      const evaluated = await configuratorService.evaluate(
        selection,
        typeof req.headers['x-config-session'] === 'string' ? req.headers['x-config-session'] : undefined
      );
      res.json(evaluated);
    })
  );

  app.post(
    '/api/public/configurator/enquiries',
    enquiryRateLimit,
    asyncHandler(async (req, res) => {
      const parsed = configuratorEnquirySchema.parse(req.body);
      const result = await configuratorService.createEnquiry(parsed.selection, parsed.contact, req.ctx);
      res.status(201).json(result);
    })
  );

  // ==========================
  // Admin Endpoints (Page 18, 20, 24)
  // ==========================
  const adminRouter = express.Router();
  adminRouter.use(authenticate(authService));

  adminRouter.get(
    '/overview',
    requirePermission('CONTENT_READ'),
    asyncHandler(async (_req, res) => {
      res.json(await adminSystemService.getOverviewStats());
    })
  );

  // Generic Content CMS
  adminRouter.get(
    '/content',
    requirePermission('CONTENT_READ'),
    asyncHandler(async (req, res) => {
      const type =
        typeof req.query.type === 'string' && req.query.type
          ? (contentTypeSchema.parse(req.query.type) as ContentType)
          : undefined;
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (contentStatusSchema.parse(req.query.status) as ContentStatus)
          : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 25;
      res.json(await contentService.listAdmin({ type, status, search, page, limit }));
    })
  );

  adminRouter.get(
    '/content/:id',
    requirePermission('CONTENT_READ'),
    asyncHandler(async (req, res) => {
      res.json(await contentService.getAdminById(param(req.params.id)));
    })
  );

  adminRouter.post(
    '/content',
    requirePermission('CONTENT_CREATE'),
    asyncHandler(async (req, res) => {
      const body = createContentSchema.parse(req.body);
      const idempotencyKey =
        body.idempotencyKey ||
        (typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined);
      const created = await contentService.createDraft({ ...body, idempotencyKey }, req.principal!, req.ctx);
      res.status(201).json(created);
    })
  );

  adminRouter.patch(
    '/content/:id',
    requirePermission('CONTENT_EDIT'),
    asyncHandler(async (req, res) => {
      const body = updateContentSchema.parse(req.body);
      const updated = await contentService.updateDraft(param(req.params.id), body, req.principal!, req.ctx);
      res.json(updated);
    })
  );

  // Content Lifecycle Transitions (Page 13, 16, 17)
  adminRouter.post(
    '/content/:id/submit',
    requirePermission('CONTENT_EDIT'),
    asyncHandler(async (req, res) => {
      const { expectedVersion } = transitionVersionSchema.parse(req.body);
      res.json(await publishService.submitForReview(param(req.params.id), expectedVersion, req.principal!, req.ctx));
    })
  );

  adminRouter.post(
    '/content/:id/request-changes',
    requirePermission('CONTENT_REVIEW'),
    asyncHandler(async (req, res) => {
      const { expectedVersion, note } = requestChangesSchema.parse(req.body);
      res.json(
        await publishService.requestChanges(param(req.params.id), expectedVersion, note, req.principal!, req.ctx)
      );
    })
  );

  adminRouter.post(
    '/content/:id/publish',
    requirePermission('CONTENT_PUBLISH'),
    asyncHandler(async (req, res) => {
      const { expectedVersion, reviewerNote } = transitionVersionSchema.parse(req.body);
      res.json(
        await publishService.publish(param(req.params.id), expectedVersion, req.principal!, req.ctx, reviewerNote)
      );
    })
  );

  adminRouter.post(
    '/content/:id/unpublish',
    requirePermission('CONTENT_PUBLISH'),
    asyncHandler(async (req, res) => {
      const { expectedVersion } = transitionVersionSchema.parse(req.body);
      res.json(await publishService.unpublish(param(req.params.id), expectedVersion, req.principal!, req.ctx));
    })
  );

  adminRouter.post(
    '/content/:id/archive',
    requirePermission('ARCHIVE_CONTENT'),
    asyncHandler(async (req, res) => {
      const { expectedVersion } = transitionVersionSchema.parse(req.body);
      res.json(await publishService.archive(param(req.params.id), expectedVersion, req.principal!, req.ctx));
    })
  );

  adminRouter.post(
    '/content/:id/restore',
    requirePermission('ARCHIVE_CONTENT'),
    asyncHandler(async (req, res) => {
      const { expectedVersion } = transitionVersionSchema.parse(req.body);
      res.json(await publishService.restore(param(req.params.id), expectedVersion, req.principal!, req.ctx));
    })
  );

  // Projects Admin
  adminRouter.get(
    '/projects',
    requirePermission('CONTENT_READ'),
    asyncHandler(async (req, res) => {
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (contentStatusSchema.parse(req.query.status) as ContentStatus)
          : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      res.json(await projectService.listAdmin({ status, search, page: 1, limit: 50 }));
    })
  );

  adminRouter.post(
    '/projects',
    requirePermission('CONTENT_CREATE'),
    asyncHandler(async (req, res) => {
      const body = createProjectSchema.parse(req.body);
      res.status(201).json(await projectService.createDraft(body, req.principal!, req.ctx));
    })
  );

  adminRouter.patch(
    '/projects/:id',
    requirePermission('CONTENT_EDIT'),
    asyncHandler(async (req, res) => {
      const body = updateProjectSchema.parse(req.body);
      res.json(await projectService.updateDraft(param(req.params.id), body, req.principal!, req.ctx));
    })
  );

  // Products Admin
  adminRouter.get(
    '/products',
    requirePermission('CONTENT_READ'),
    asyncHandler(async (req, res) => {
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (contentStatusSchema.parse(req.query.status) as ContentStatus)
          : undefined;
      res.json(await productService.listAdmin({ status, page: 1, limit: 50 }));
    })
  );

  adminRouter.post(
    '/products',
    requirePermission('CONTENT_CREATE'),
    asyncHandler(async (req, res) => {
      const body = createProductSchema.parse(req.body);
      res.status(201).json(await productService.createDraft(body, req.principal!, req.ctx));
    })
  );

  adminRouter.patch(
    '/products/:id',
    requirePermission('CONTENT_EDIT'),
    asyncHandler(async (req, res) => {
      const body = updateProductSchema.parse(req.body);
      res.json(await productService.updateDraft(param(req.params.id), body, req.principal!, req.ctx));
    })
  );

  // Research Admin
  adminRouter.get(
    '/research',
    requirePermission('CONTENT_READ'),
    asyncHandler(async (req, res) => {
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (contentStatusSchema.parse(req.query.status) as ContentStatus)
          : undefined;
      res.json(await researchService.listAdmin({ status, page: 1, limit: 50 }));
    })
  );

  adminRouter.post(
    '/research',
    requirePermission('CONTENT_CREATE'),
    asyncHandler(async (req, res) => {
      const body = createResearchSchema.parse(req.body);
      res.status(201).json(await researchService.createDraft(body, req.principal!, req.ctx));
    })
  );

  adminRouter.patch(
    '/research/:id',
    requirePermission('CONTENT_EDIT'),
    asyncHandler(async (req, res) => {
      const body = updateResearchSchema.parse(req.body);
      res.json(await researchService.updateDraft(param(req.params.id), body, req.principal!, req.ctx));
    })
  );

  // Domains Admin
  adminRouter.get(
    '/domains',
    requirePermission('CONTENT_READ'),
    asyncHandler(async (_req, res) => {
      res.json({ items: await adminSystemService.listDomains(false) });
    })
  );

  adminRouter.post(
    '/domains',
    requirePermission('CONTENT_EDIT'),
    asyncHandler(async (req, res) => {
      const saved = await adminSystemService.saveDomain(req.body, req.principal!, req.ctx);
      res.status(201).json(saved);
    })
  );

  // Media Admin (Page 14)
  adminRouter.get(
    '/media',
    requirePermission('CONTENT_READ'),
    asyncHandler(async (_req, res) => {
      res.json({ items: await mediaService.listAll() });
    })
  );

  adminRouter.post(
    '/media',
    requirePermission('MEDIA_UPLOAD'),
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        throw new BadRequestError('Multipart file field "file" is required');
      }
      const altText = typeof req.body?.altText === 'string' ? req.body.altText : '';
      const created = await mediaService.upload(
        {
          originalName: req.file.originalname,
          buffer: req.file.buffer,
          sizeBytes: req.file.size,
          clientMimeType: req.file.mimetype,
        },
        altText,
        req.principal!,
        req.ctx
      );
      res.status(201).json(created);
    })
  );

  adminRouter.delete(
    '/media/:id',
    requirePermission('MEDIA_DELETE'),
    asyncHandler(async (req, res) => {
      await mediaService.delete(param(req.params.id), req.principal!, req.ctx);
      res.json({ ok: true });
    })
  );

  // Enquiries Admin
  adminRouter.get(
    '/enquiries',
    requirePermission('ENQUIRY_MANAGE'),
    asyncHandler(async (req, res) => {
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? (req.query.status as EnquiryStatus)
          : undefined;
      res.json(await enquiryService.list({ status, page: 1, limit: 50 }));
    })
  );

  adminRouter.post(
    '/enquiries/:id/review',
    requirePermission('ENQUIRY_MANAGE'),
    asyncHandler(async (req, res) => {
      res.json(await enquiryService.markReviewed(param(req.params.id), req.principal!, req.ctx));
    })
  );

  adminRouter.post(
    '/enquiries/:id/close',
    requirePermission('ENQUIRY_MANAGE'),
    asyncHandler(async (req, res) => {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Resolved by engineering team';
      res.json(await enquiryService.close(param(req.params.id), reason, req.principal!, req.ctx));
    })
  );

  // Users, Roles, Settings, Configurator Admin, Audit, Outbox
  adminRouter.get(
    '/users',
    requirePermission('USER_MANAGE'),
    asyncHandler(async (_req, res) => {
      res.json({ items: await adminSystemService.listUsers() });
    })
  );

  adminRouter.post(
    '/users',
    requirePermission('USER_MANAGE'),
    asyncHandler(async (req, res) => {
      res.status(201).json(await adminSystemService.createUser(req.body, req.principal!, req.ctx));
    })
  );

  adminRouter.patch(
    '/users/:id',
    requirePermission('USER_MANAGE'),
    asyncHandler(async (req, res) => {
      res.json(await adminSystemService.updateUser(param(req.params.id), req.body, req.principal!, req.ctx));
    })
  );

  adminRouter.get(
    '/roles',
    requirePermission('ROLE_MANAGE'),
    asyncHandler(async (_req, res) => {
      res.json(await adminSystemService.listRolesAndPermissions());
    })
  );

  adminRouter.patch(
    '/roles/:id',
    requirePermission('ROLE_MANAGE'),
    asyncHandler(async (req, res) => {
      const perms = Array.isArray(req.body?.permissions) ? (req.body.permissions as PermissionCode[]) : [];
      res.json(
        await adminSystemService.updateRolePermissions(
          param(req.params.id),
          perms,
          req.body?.description,
          req.principal!,
          req.ctx
        )
      );
    })
  );

  adminRouter.get(
    '/settings',
    requirePermission('SETTINGS_MANAGE'),
    asyncHandler(async (_req, res) => {
      res.json(await adminSystemService.getSettings());
    })
  );

  adminRouter.patch(
    '/settings',
    requirePermission('SETTINGS_MANAGE'),
    asyncHandler(async (req, res) => {
      res.json(await adminSystemService.updateSettings(req.body, req.principal!, req.ctx));
    })
  );

  adminRouter.get(
    '/configurator',
    requirePermission('SETTINGS_MANAGE'),
    asyncHandler(async (_req, res) => {
      res.json(await adminSystemService.listConfiguratorAdmin());
    })
  );

  adminRouter.post(
    '/configurator/options',
    requirePermission('SETTINGS_MANAGE'),
    asyncHandler(async (req, res) => {
      const saved = await adminSystemService.saveConfigOption(
        {
          id: req.body?.id,
          category: req.body?.category as ConfiguratorCategory,
          code: String(req.body?.code ?? ''),
          label: String(req.body?.label ?? ''),
          specs: (req.body?.specs as Record<string, unknown>) ?? {},
          active: req.body?.active !== false,
        },
        req.principal!,
        req.ctx
      );
      res.status(201).json(saved);
    })
  );

  adminRouter.post(
    '/configurator/rules',
    requirePermission('SETTINGS_MANAGE'),
    asyncHandler(async (req, res) => {
      const saved = await adminSystemService.saveCompatibilityRule(req.body, req.principal!, req.ctx);
      res.status(201).json(saved);
    })
  );

  adminRouter.delete(
    '/configurator/rules/:id',
    requirePermission('SETTINGS_MANAGE'),
    asyncHandler(async (req, res) => {
      await adminSystemService.deleteCompatibilityRule(param(req.params.id), req.principal!, req.ctx);
      res.json({ ok: true });
    })
  );

  adminRouter.get(
    '/audit',
    requirePermission('AUDIT_READ'),
    asyncHandler(async (req, res) => {
      const entityType = typeof req.query.entityType === 'string' && req.query.entityType ? req.query.entityType : undefined;
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 30;
      res.json(await auditService.list({ entityType, page, limit }));
    })
  );

  adminRouter.get(
    '/outbox',
    requirePermission('AUDIT_READ'),
    asyncHandler(async (req, res) => {
      const status = typeof req.query.status === 'string' && req.query.status ? (req.query.status as OutboxStatus) : undefined;
      res.json({ items: await outboxWorker.list(status) });
    })
  );

  adminRouter.post(
    '/outbox/:id/replay',
    requirePermission('SETTINGS_MANAGE'),
    asyncHandler(async (req, res) => {
      res.json(await outboxWorker.replay(param(req.params.id), req.principal!, req.ctx));
    })
  );

  app.use('/api/admin', adminRouter);
  app.use(errorHandler(logger));

  let outboxTimer: NodeJS.Timeout | undefined;
  if (config.outboxPollIntervalMs > 0 && config.nodeEnv !== 'test') {
    outboxTimer = setInterval(() => {
      void outboxWorker.processPending().catch((err) => {
        logger.warn('Scheduled outbox poll failed', { error: (err as Error).message });
      });
    }, config.outboxPollIntervalMs);
    outboxTimer.unref();
  }

  return {
    app,
    config,
    store,
    database,
    fileStorage,
    close: async () => {
      if (outboxTimer) clearInterval(outboxTimer);
      database?.close();
    },
    services: {
      authService,
      contentService,
      publishService,
      projectService,
      productService,
      researchService,
      mediaService,
      enquiryService,
      outboxWorker,
      configuratorService,
      adminSystemService,
    },
  };
}
