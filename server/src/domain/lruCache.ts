/**
 * O(1) Least Recently Used (LRU) Cache using a HashMap + Doubly Linked List
 * with sentinel head/tail nodes (Appendix E — System Design Page 35).
 */
class LRUNode<K, V> {
  key: K;
  value: V;
  expiresAt: number;
  prev: LRUNode<K, V> | null = null;
  next: LRUNode<K, V> | null = null;

  constructor(key: K, value: V, expiresAt = Infinity) {
    this.key = key;
    this.value = value;
    this.expiresAt = expiresAt;
  }
}

export class LRUCache<K, V> {
  private readonly capacity: number;
  private readonly map: Map<K, LRUNode<K, V>>;
  private readonly head: LRUNode<K, V>;
  private readonly tail: LRUNode<K, V>;
  private currentSize = 0;

  constructor(capacity: number) {
    if (capacity < 0) {
      throw new Error('LRUCache capacity must be >= 0');
    }
    this.capacity = capacity;
    this.map = new Map();
    // Sentinel nodes; keys/values are never exposed externally
    this.head = new LRUNode<K, V>(null as unknown as K, null as unknown as V);
    this.tail = new LRUNode<K, V>(null as unknown as K, null as unknown as V);
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  get size(): number {
    return this.currentSize;
  }

  get(key: K): V | undefined {
    const node = this.map.get(key);
    if (!node) return undefined;
    if (Date.now() > node.expiresAt) {
      this.removeNode(node);
      this.map.delete(key);
      this.currentSize--;
      return undefined;
    }
    this.removeNode(node);
    this.addToHead(node);
    return node.value;
  }

  put(key: K, value: V, ttlMs?: number): void {
    if (this.capacity === 0) return;

    const expiresAt = ttlMs && ttlMs > 0 ? Date.now() + ttlMs : Infinity;
    const existing = this.map.get(key);
    if (existing) {
      existing.value = value;
      existing.expiresAt = expiresAt;
      this.removeNode(existing);
      this.addToHead(existing);
      return;
    }

    const node = new LRUNode(key, value, expiresAt);
    this.map.set(key, node);
    this.addToHead(node);
    this.currentSize++;

    if (this.currentSize > this.capacity) {
      const evicted = this.evictLRU();
      if (evicted) {
        this.map.delete(evicted.key);
        this.currentSize--;
      }
    }
  }

  delete(key: K): boolean {
    const node = this.map.get(key);
    if (!node) return false;
    this.removeNode(node);
    this.map.delete(key);
    this.currentSize--;
    return true;
  }

  deleteByPrefix(prefix: string): number {
    let removed = 0;
    for (const key of Array.from(this.map.keys())) {
      if (typeof key === 'string' && key.startsWith(prefix)) {
        if (this.delete(key)) removed++;
      }
    }
    return removed;
  }

  clear(): void {
    this.map.clear();
    this.head.next = this.tail;
    this.tail.prev = this.head;
    this.currentSize = 0;
  }

  private removeNode(node: LRUNode<K, V>): void {
    if (node.prev) node.prev.next = node.next;
    if (node.next) node.next.prev = node.prev;
    node.prev = null;
    node.next = null;
  }

  private addToHead(node: LRUNode<K, V>): void {
    const first = this.head.next!;
    node.prev = this.head;
    node.next = first;
    this.head.next = node;
    first.prev = node;
  }

  private evictLRU(): LRUNode<K, V> | null {
    const lru = this.tail.prev;
    if (!lru || lru === this.head) return null;
    this.removeNode(lru);
    return lru;
  }
}
