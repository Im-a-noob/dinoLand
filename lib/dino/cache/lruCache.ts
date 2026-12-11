/**
 * Generic O(1) Bounded LRU Cache for Three.js GPU Resources (Materials, Textures, Geometries)
 *
 * Uses ES Map insertion order to maintain least-recently-used ordering with
 * zero per-access allocations, supports dynamic tier-based capacity resizing,
 * and invokes `onEvict` so evicted GPU resources are deterministically disposed.
 */

export interface BoundedLruOptions<K, V> {
  maxEntries: number;
  onEvict?: (key: K, value: V) => void;
}

export class BoundedLruCache<K, V> {
  private readonly store = new Map<K, V>();
  private maxEntries: number;
  private readonly onEvict?: (key: K, value: V) => void;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(options: BoundedLruOptions<K, V>) {
    this.maxEntries = Math.max(1, options.maxEntries);
    this.onEvict = options.onEvict;
  }

  public get size(): number {
    return this.store.size;
  }

  public get capacity(): number {
    return this.maxEntries;
  }

  public get(key: K): V | undefined {
    const val = this.store.get(key);
    if (val === undefined) {
      this.misses++;
      return undefined;
    }
    this.hits++;
    // Touch key to move it to most-recently-used position
    this.store.delete(key);
    this.store.set(key, val);
    return val;
  }

  public peek(key: K): V | undefined {
    return this.store.get(key);
  }

  public has(key: K): boolean {
    return this.store.has(key);
  }

  public set(key: K, value: V): void {
    if (this.store.has(key)) {
      const existing = this.store.get(key);
      if (existing !== undefined && existing !== value) {
        this.onEvict?.(key, existing);
      }
      this.store.delete(key);
    }
    this.store.set(key, value);
    this.trimToCapacity();
  }

  public delete(key: K): boolean {
    const existing = this.store.get(key);
    if (existing === undefined) return false;
    this.store.delete(key);
    this.onEvict?.(key, existing);
    return true;
  }

  public setMaxEntries(nextMax: number): number {
    this.maxEntries = Math.max(1, Math.floor(nextMax));
    return this.trimToCapacity();
  }

  public trimToCapacity(targetMax = this.maxEntries): number {
    let evicted = 0;
    while (this.store.size > targetMax) {
      const oldestKey = this.store.keys().next().value as K | undefined;
      if (oldestKey === undefined) break;
      const oldestVal = this.store.get(oldestKey);
      this.store.delete(oldestKey);
      if (oldestVal !== undefined) {
        this.onEvict?.(oldestKey, oldestVal);
      }
      this.evictions++;
      evicted++;
    }
    return evicted;
  }

  public forEach(cb: (value: V, key: K) => void): void {
    this.store.forEach((value, key) => cb(value, key));
  }

  public values(): IterableIterator<V> {
    return this.store.values();
  }

  public clear(): void {
    if (this.onEvict) {
      this.store.forEach((value, key) => {
        this.onEvict!(key, value);
      });
    }
    this.store.clear();
  }

  public getStats(): {
    size: number;
    capacity: number;
    hits: number;
    misses: number;
    evictions: number;
  } {
    return {
      size: this.store.size,
      capacity: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
    };
  }
}
