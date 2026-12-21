import { ConflictError, type ValidationResult } from '../errors.js';
import {
  type DateTime,
  type EnquiryReceipt,
  type EnquiryStatus,
  sanitizeString,
  type UUID,
} from '../types.js';

export interface EnquiryProps {
  id: UUID;
  reference: string;
  name: string;
  email: string;
  organization: string | null;
  subject: string;
  message: string;
  status: EnquiryStatus;
  sourcePath: string;
  assignedTo: UUID | null;
  closeReason?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: DateTime;
  reviewedAt: DateTime | null;
}

export class Enquiry {
  private readonly _id: UUID;
  private readonly _reference: string;
  private readonly _name: string;
  private readonly _email: string;
  private readonly _organization: string | null;
  private readonly _subject: string;
  private readonly _message: string;
  private _status: EnquiryStatus;
  private readonly _sourcePath: string;
  private _assignedTo: UUID | null;
  private _closeReason: string | null;
  private readonly _metadata: Record<string, unknown> | null;
  private readonly _createdAt: DateTime;
  private _reviewedAt: DateTime | null;

  constructor(props: EnquiryProps) {
    this._id = props.id;
    this._reference = props.reference;
    this._name = sanitizeString(props.name);
    this._email = props.email.trim().toLowerCase();
    this._organization = props.organization ? sanitizeString(props.organization) : null;
    this._subject = sanitizeString(props.subject);
    this._message = sanitizeString(props.message);
    this._status = props.status;
    this._sourcePath = sanitizeString(props.sourcePath || '/contact');
    this._assignedTo = props.assignedTo ?? null;
    this._closeReason = props.closeReason ? sanitizeString(props.closeReason) : null;
    this._metadata = props.metadata ?? null;
    this._createdAt = props.createdAt;
    this._reviewedAt = props.reviewedAt ?? null;
  }

  get id(): UUID {
    return this._id;
  }
  get reference(): string {
    return this._reference;
  }
  get name(): string {
    return this._name;
  }
  get email(): string {
    return this._email;
  }
  get organization(): string | null {
    return this._organization;
  }
  get subject(): string {
    return this._subject;
  }
  get message(): string {
    return this._message;
  }
  get status(): EnquiryStatus {
    return this._status;
  }
  get sourcePath(): string {
    return this._sourcePath;
  }
  get assignedTo(): UUID | null {
    return this._assignedTo;
  }
  get closeReason(): string | null {
    return this._closeReason;
  }
  get metadata(): Record<string, unknown> | null {
    return this._metadata ? structuredClone(this._metadata) : null;
  }
  get createdAt(): DateTime {
    return this._createdAt;
  }
  get reviewedAt(): DateTime | null {
    return this._reviewedAt;
  }

  validate(): ValidationResult {
    const errors: string[] = [];
    if (!this._name || this._name.length < 2 || this._name.length > 120) {
      errors.push('Name must be between 2 and 120 characters');
    }
    if (!this._email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this._email)) {
      errors.push('Valid email address is required');
    }
    if (!this._subject || this._subject.length < 3 || this._subject.length > 200) {
      errors.push('Subject must be between 3 and 200 characters');
    }
    if (!this._message || this._message.length < 10 || this._message.length > 5000) {
      errors.push('Message must be between 10 and 5000 characters');
    }
    return { valid: errors.length === 0, errors };
  }

  markReviewed(userId: UUID, now: DateTime): void {
    if (this._status === 'closed') {
      throw new ConflictError('Cannot mark a closed enquiry as reviewed');
    }
    this._status = 'reviewed';
    this._assignedTo = userId;
    this._reviewedAt = now;
  }

  close(reason: string, userId: UUID, now: DateTime): void {
    if (this._status === 'closed') {
      throw new ConflictError('Enquiry is already closed');
    }
    this._status = 'closed';
    this._closeReason = sanitizeString(reason || 'Resolved');
    this._assignedTo = this._assignedTo ?? userId;
    this._reviewedAt = this._reviewedAt ?? now;
  }

  toReceipt(): EnquiryReceipt {
    return {
      id: this._id,
      reference: this._reference,
      status: this._status,
      createdAt: this._createdAt,
    };
  }

  toDTO() {
    return {
      id: this._id,
      reference: this._reference,
      name: this._name,
      email: this._email,
      organization: this._organization,
      subject: this._subject,
      message: this._message,
      status: this._status,
      sourcePath: this._sourcePath,
      assignedTo: this._assignedTo,
      closeReason: this._closeReason,
      metadata: this.metadata,
      createdAt: this._createdAt,
      reviewedAt: this._reviewedAt,
    };
  }
}
