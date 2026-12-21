import { type ContentItem } from '../../domain/entities/ContentItem.js';
import { LRUCache } from '../../domain/lruCache.js';
import {
  type ContentQueryFilter,
  type ICacheInvalidator,
  type IContentRepository,
} from '../../domain/repositories.js';
import { type ContentType, type Page, type UUID } from '../../domain/types.js';

/**
 * Decorator Pattern (Page 26) + O(1) LRU Cache-Aside (Page 21 & Appendix E Page 35).
 * Infrastructure-agnostic: wraps any IContentRepository (SQLite or InMemory).
 */
export class CachingContentRepository implements IContentRepository, ICacheInvalidator {
  private readonly cache: LRUCache<string, unknown>;
  private readonly ttlMs: number;

  constructor(private readonly inner: IContentRepository, capacity = 256, ttlMs = 60_000) {
    this.cache = new LRUCache(capacity);
    this.ttlMs = ttlMs;
  }

  async findPublished(type: ContentType, slug: string): Promise<ContentItem | null> {
    const key = `content:${type}:${slug}`;
    const hit = this.cache.get(key) as ContentItem | null | undefined;
    if (hit !== undefined) return hit;

    const loaded = await this.inner.findPublished(type, slug);
    if (loaded) {
      this.cache.put(key, loaded, this.ttlMs);
    }
    return loaded;
  }

  async listPublished(type: ContentType, page: number, limit: number): Promise<Page<ContentItem>> {
    const key = `content-list:${type}:${page}:${limit}`;
    const hit = this.cache.get(key) as Page<ContentItem> | undefined;
    if (hit !== undefined) return hit;

    const loaded = await this.inner.listPublished(type, page, limit);
    this.cache.put(key, loaded, this.ttlMs);
    return loaded;
  }

  findById(id: UUID): Promise<ContentItem | null> {
    return this.inner.findById(id);
  }

  findByTypeAndSlug(type: ContentType, slug: string): Promise<ContentItem | null> {
    return this.inner.findByTypeAndSlug(type, slug);
  }

  listAdmin(filter: ContentQueryFilter): Promise<Page<ContentItem>> {
    return this.inner.listAdmin(filter);
  }

  async save(item: ContentItem, expectedVersion?: number): Promise<ContentItem> {
    const saved = await this.inner.save(item, expectedVersion);
    this.invalidate(item.type, item.slug);
    return saved;
  }

  transaction<T>(work: () => Promise<T>): Promise<T> {
    return this.inner.transaction(work);
  }

  invalidate(type?: ContentType, slug?: string): void {
    if (type && slug) {
      this.cache.delete(`content:${type}:${slug}`);
    }
    if (type) {
      this.cache.deleteByPrefix(`content-list:${type}:`);
    } else {
      this.cache.clear();
    }
  }
}
