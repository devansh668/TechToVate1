import crypto from 'node:crypto';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../domain/errors.js';
import {
  type IAuditService,
  type IPasswordHasher,
  type IRoleRepository,
  type ITokenProvider,
  type IUserRepository,
  type RequestContext,
} from '../domain/repositories.js';
import { type PermissionCode, type Principal } from '../domain/types.js';

export interface LoginResult {
  accessToken: string;
  expiresInSeconds: number;
  csrfToken: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    roles: string[];
    permissions: PermissionCode[];
  };
}

export class AuthService {
  public static readonly SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

  constructor(
    private readonly userRepo: IUserRepository,
    private readonly roleRepo: IRoleRepository,
    private readonly tokenProvider: ITokenProvider,
    private readonly audit: IAuditService,
    private readonly passwordHasher: IPasswordHasher
  ) {}

  async login(email: string, password: string, ctx: RequestContext): Promise<LoginResult> {
    if (!email || !password) {
      throw new ValidationError('Email and password are required');
    }
    const user = await this.userRepo.findByEmail(email);
    if (!user) {
      await this.audit.record({
        actorId: null,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'user',
        entityId: 'unknown',
        afterData: { email: email.trim().toLowerCase(), reason: 'not_found' },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    if (!user.isActive()) {
      await this.audit.record({
        actorId: user.id,
        action: 'AUTH_LOGIN_BLOCKED',
        entityType: 'user',
        entityId: user.id,
        afterData: { reason: 'account_disabled' },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      throw new ForbiddenError('User account is disabled');
    }

    if (!user.verifyPassword((raw, hash) => this.passwordHasher.verify(raw, hash), password)) {
      await this.audit.record({
        actorId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'user',
        entityId: user.id,
        afterData: { reason: 'bad_password' },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    const roles: string[] = [];
    const permSet = new Set<PermissionCode>();
    for (const roleId of user.roleIds) {
      const role = await this.roleRepo.findById(roleId);
      if (role) {
        roles.push(role.name);
        for (const p of role.permissions) {
          permSet.add(p);
        }
      }
    }
    const permissions = Array.from(permSet);
    const sessionId = crypto.randomUUID();
    const csrfToken = crypto.randomBytes(24).toString('hex');

    const accessToken = this.tokenProvider.sign(
      {
        sub: user.id,
        email: user.email,
        displayName: user.displayName,
        roles,
        permissions,
        sessionId,
      },
      AuthService.SESSION_TTL_SECONDS
    );

    await this.audit.record({
      actorId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'user',
      entityId: user.id,
      afterData: { roles, sessionId },
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });

    return {
      accessToken,
      expiresInSeconds: AuthService.SESSION_TTL_SECONDS,
      csrfToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        roles,
        permissions,
      },
    };
  }

  async loginWithVerifiedEmail(
    email: string,
    provider: 'google',
    ctx: RequestContext
  ): Promise<LoginResult> {
    if (!email) {
      throw new ValidationError('Verified email is required');
    }
    const normalized = email.trim().toLowerCase();
    const user = await this.userRepo.findByEmail(normalized);
    if (!user) {
      await this.audit.record({
        actorId: null,
        action: 'AUTH_LOGIN_OAUTH_FAILED',
        entityType: 'user',
        entityId: 'unknown',
        afterData: { email: normalized, provider, reason: 'not_found' },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      throw new ForbiddenError(`No CMS account is registered for '${normalized}'`);
    }

    if (!user.isActive()) {
      await this.audit.record({
        actorId: user.id,
        action: 'AUTH_LOGIN_OAUTH_BLOCKED',
        entityType: 'user',
        entityId: user.id,
        afterData: { provider, reason: 'account_disabled' },
        requestId: ctx.requestId,
        ipHash: ctx.ipHash,
      });
      throw new ForbiddenError('User account is disabled');
    }

    const roles: string[] = [];
    const permSet = new Set<PermissionCode>();
    for (const roleId of user.roleIds) {
      const role = await this.roleRepo.findById(roleId);
      if (role) {
        roles.push(role.name);
        for (const p of role.permissions) {
          permSet.add(p);
        }
      }
    }
    const permissions = Array.from(permSet);
    const sessionId = crypto.randomUUID();
    const csrfToken = crypto.randomBytes(24).toString('hex');

    const accessToken = this.tokenProvider.sign(
      {
        sub: user.id,
        email: user.email,
        displayName: user.displayName,
        roles,
        permissions,
        sessionId,
      },
      AuthService.SESSION_TTL_SECONDS
    );

    await this.audit.record({
      actorId: user.id,
      action: 'AUTH_LOGIN_OAUTH_SUCCESS',
      entityType: 'user',
      entityId: user.id,
      afterData: { provider, roles, sessionId },
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });

    return {
      accessToken,
      expiresInSeconds: AuthService.SESSION_TTL_SECONDS,
      csrfToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        roles,
        permissions,
      },
    };
  }

  async verify(token: string): Promise<Principal> {
    const payload = this.tokenProvider.verify(token);
    const user = await this.userRepo.findById(payload.sub);
    if (!user || !user.isActive()) {
      throw new UnauthorizedError('User account is inactive or no longer exists');
    }

    // Recompute active permissions from role repository so role changes apply immediately
    const roles: string[] = [];
    const permSet = new Set<PermissionCode>();
    for (const roleId of user.roleIds) {
      const role = await this.roleRepo.findById(roleId);
      if (role) {
        roles.push(role.name);
        for (const p of role.permissions) permSet.add(p);
      }
    }

    return {
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      roles,
      permissions: Array.from(permSet),
      sessionId: payload.sessionId,
    };
  }

  async logout(principal: Principal, ctx: RequestContext): Promise<void> {
    this.tokenProvider.revokeSession(principal.sessionId);
    await this.audit.record({
      actorId: principal.userId,
      action: 'AUTH_LOGOUT',
      entityType: 'user',
      entityId: principal.userId,
      afterData: { sessionId: principal.sessionId },
      requestId: ctx.requestId,
      ipHash: ctx.ipHash,
    });
  }

  authorize(principal: Principal | undefined, permission: PermissionCode): boolean {
    if (!principal) return false;
    return principal.permissions.includes(permission);
  }
}
