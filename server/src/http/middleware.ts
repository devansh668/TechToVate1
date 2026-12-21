import crypto from 'node:crypto';
import { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { type AuthService } from '../application/AuthService.js';
import {
  AppError,
  ForbiddenError,
  PayloadTooLargeError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from '../domain/errors.js';
import { type ILogger, type RequestContext } from '../domain/repositories.js';
import { type PermissionCode, type Principal } from '../domain/types.js';
import { hashIp } from '../infrastructure/crypto.js';

declare global {
  namespace Express {
    interface Request {
      ctx: RequestContext;
      principal?: Principal;
      authViaCookie?: boolean;
    }
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function requestContextMiddleware(logger: ILogger) {
  return (req: Request, res: Response, next: NextFunction) => {
    const requestId = (req.headers['x-request-id'] as string) || crypto.randomUUID();
    const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
    const ipHash = hashIp(rawIp);

    req.ctx = { requestId, ipHash };
    res.setHeader('x-request-id', requestId);

    const start = Date.now();
    res.on('finish', () => {
      logger.info('http_request', {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
        ipHash,
      });
    });

    next();
  };
}

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
  disabled?: boolean;
}) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, _res: Response, next: NextFunction) => {
    if (options.disabled || process.env.DISABLE_RATE_LIMIT === 'true') {
      return next();
    }
    const key = `${options.keyPrefix}:${req.ctx?.ipHash ?? 'anon'}`;
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || now > entry.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > options.max) {
      return next(new RateLimitError('Too many requests. Please wait before retrying.'));
    }
    return next();
  };
}

export function authenticate(authService: AuthService) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      const cookies = parseCookies(req.headers.cookie);

      let token: string | undefined;
      let viaCookie = false;

      if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.slice(7).trim();
      } else if (cookies.ttv_session) {
        token = cookies.ttv_session;
        viaCookie = true;
      }

      if (!token) {
        throw new UnauthorizedError('Missing authentication token');
      }

      // Enforce CSRF protection on cookie-authenticated state-changing requests (Page 20)
      if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
        const csrfHeader = req.headers['x-csrf-token'];
        if (!csrfHeader || !cookies.ttv_csrf || csrfHeader !== cookies.ttv_csrf) {
          throw new ForbiddenError('Invalid or missing CSRF token');
        }
      }

      const principal = await authService.verify(token);
      req.principal = principal;
      req.ctx.principal = principal;
      req.authViaCookie = viaCookie;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requirePermission(permission: PermissionCode) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.principal) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!req.principal.permissions.includes(permission)) {
      return next(new ForbiddenError(`Forbidden: missing permission '${permission}'`));
    }
    return next();
  };
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(logger: ILogger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = req.ctx?.requestId ?? 'unknown';

    if (err instanceof ZodError) {
      const validation = new ValidationError(
        'Request validation failed',
        err.errors.map((e) => `${e.path.join('.') || 'body'}: ${e.message}`)
      );
      return res.status(validation.statusCode).json({
        error: {
          code: validation.code,
          message: validation.message,
          details: validation.details,
          requestId,
        },
      });
    }

    if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
      const tooLarge = new PayloadTooLargeError('Uploaded file exceeds maximum 5MB limit');
      return res.status(tooLarge.statusCode).json({
        error: {
          code: tooLarge.code,
          message: tooLarge.message,
          requestId,
        },
      });
    }

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error('application_error', {
          requestId,
          code: err.code,
          message: err.message,
        });
      }
      return res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
          requestId,
        },
      });
    }

    // Never expose raw stack traces to clients (Page 9 & Page 12)
    logger.error('unhandled_error', {
      requestId,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });

    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred. Reference the requestId for support.',
        requestId,
      },
    });
  };
}
