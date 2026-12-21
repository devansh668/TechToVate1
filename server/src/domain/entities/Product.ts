import { type ValidationResult } from '../errors.js';
import { type AdminProductDTO, type ProductDTO, sanitizeString } from '../types.js';
import { ContentItem, type ContentItemProps } from './ContentItem.js';

export interface ProductProps extends ContentItemProps {
  sku: string;
  availability: string;
  priceLabel: string | null;
  featured: boolean;
}

export class Product extends ContentItem {
  private _sku: string;
  private _availability: string;
  private _priceLabel: string | null;
  private _featured: boolean;

  constructor(props: ProductProps) {
    super({ ...props, type: 'product' });
    this._sku = sanitizeString(props.sku).toUpperCase();
    this._availability = sanitizeString(props.availability);
    this._priceLabel = props.priceLabel ? sanitizeString(props.priceLabel) : null;
    this._featured = Boolean(props.featured);
  }

  get sku(): string {
    return this._sku;
  }
  get availability(): string {
    return this._availability;
  }
  get priceLabel(): string | null {
    return this._priceLabel;
  }
  get featured(): boolean {
    return this._featured;
  }

  validateSKU(): ValidationResult {
    const errors: string[] = [];
    if (!this._sku || !/^[A-Z0-9-]{3,40}$/.test(this._sku)) {
      errors.push('SKU must be 3-40 uppercase alphanumeric/hyphen characters');
    }
    return { valid: errors.length === 0, errors };
  }

  override validateForPublish(): ValidationResult {
    const base = super.validateForPublish();
    const sku = this.validateSKU();
    const errors = [...base.errors, ...sku.errors];
    if (!this._availability) errors.push('Availability is required');
    return { valid: errors.length === 0, errors };
  }

  reviseProduct(input: Partial<Omit<ProductProps, 'id' | 'type'>>, actorId: string, now: string): void {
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
    if (input.sku !== undefined) this._sku = sanitizeString(input.sku).toUpperCase();
    if (input.availability !== undefined) this._availability = sanitizeString(input.availability);
    if (input.priceLabel !== undefined) {
      this._priceLabel = input.priceLabel ? sanitizeString(input.priceLabel) : null;
    }
    if (input.featured !== undefined) this._featured = Boolean(input.featured);
  }

  override toPublicDTO(): ProductDTO {
    return {
      ...super.toPublicDTO(),
      sku: this._sku,
      availability: this._availability,
      priceLabel: this._priceLabel,
      featured: this._featured,
    };
  }

  toAdminProductDTO(): AdminProductDTO {
    return {
      ...this.toPublicDTO(),
      createdBy: this._createdBy,
      updatedBy: this._updatedBy,
      createdAt: this._createdAt,
      updatedAt: this._updatedAt,
      mediaLinks: this.mediaLinks,
      reviewerNote: this._reviewerNote,
    };
  }

  override clone(): Product {
    return new Product({
      id: this._id,
      type: 'product',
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
      sku: this._sku,
      availability: this._availability,
      priceLabel: this._priceLabel,
      featured: this._featured,
    });
  }
}
