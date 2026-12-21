import { type DateTime, type PermissionCode, sanitizeString, type UserStatus, type UUID } from '../types.js';

export interface Role {
  id: UUID;
  name: string;
  description: string;
  permissions: PermissionCode[];
  createdAt: DateTime;
}

export interface PermissionDefinition {
  id: UUID;
  code: PermissionCode;
  description: string;
}

export interface UserProps {
  id: UUID;
  email: string;
  passwordHash: string;
  displayName: string;
  status: UserStatus;
  roleIds: UUID[];
  createdAt: DateTime;
  updatedAt: DateTime;
}

export interface PublicUserDTO {
  id: UUID;
  email: string;
  displayName: string;
  status: UserStatus;
  roleIds: UUID[];
  createdAt: DateTime;
  updatedAt: DateTime;
}

export class User {
  private readonly _id: UUID;
  private readonly _email: string;
  private _passwordHash: string;
  private _displayName: string;
  private _status: UserStatus;
  private _roleIds: UUID[];
  private readonly _createdAt: DateTime;
  private _updatedAt: DateTime;

  constructor(props: UserProps) {
    this._id = props.id;
    this._email = props.email.trim().toLowerCase();
    this._passwordHash = props.passwordHash;
    this._displayName = sanitizeString(props.displayName);
    this._status = props.status;
    this._roleIds = [...props.roleIds];
    this._createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
  }

  get id(): UUID {
    return this._id;
  }
  get email(): string {
    return this._email;
  }
  get passwordHash(): string {
    return this._passwordHash;
  }
  get displayName(): string {
    return this._displayName;
  }
  get status(): UserStatus {
    return this._status;
  }
  get roleIds(): UUID[] {
    return [...this._roleIds];
  }
  get createdAt(): DateTime {
    return this._createdAt;
  }
  get updatedAt(): DateTime {
    return this._updatedAt;
  }

  isActive(): boolean {
    return this._status === 'active';
  }

  verifyPassword(hashVerifier: (raw: string, storedHash: string) => boolean, plainPassword: string): boolean {
    return hashVerifier(plainPassword, this._passwordHash);
  }

  changePassword(newPasswordHash: string, now: DateTime): void {
    this._passwordHash = newPasswordHash;
    this._updatedAt = now;
  }

  updateProfile(input: { displayName?: string; status?: UserStatus; roleIds?: UUID[] }, now: DateTime): void {
    if (input.displayName !== undefined) this._displayName = sanitizeString(input.displayName);
    if (input.status !== undefined) this._status = input.status;
    if (input.roleIds !== undefined) this._roleIds = [...input.roleIds];
    this._updatedAt = now;
  }

  toSafeDTO(): PublicUserDTO {
    return {
      id: this._id,
      email: this._email,
      displayName: this._displayName,
      status: this._status,
      roleIds: [...this._roleIds],
      createdAt: this._createdAt,
      updatedAt: this._updatedAt,
    };
  }
}
