/* eslint-disable @typescript-eslint/no-explicit-any */
import { DistributedRedisClient, redisAdapter } from './redis';
import { scopedCacheKey } from './tenant';

interface CacheEntry<T> {
  data: T;
  expiry: number;
}

const REDIS_CACHE_PREFIX = 'lakzee:cache:';

export class SimpleMemoryCache {
  private cache = new Map<string, CacheEntry<any>>();
  private readonly maxEntries: number;
  private hits = 0;
  private misses = 0;

  constructor(
    maxEntries = 500,
    private readonly redis: DistributedRedisClient = redisAdapter
  ) {
    this.maxEntries = maxEntries;
  }

  get<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (Date.now() > entry.expiry) {
      this.cache.delete(key);
      this.misses += 1;
      return null;
    }
    // Refresh insertion order for lightweight LRU eviction under memory pressure
    this.cache.delete(key);
    this.cache.set(key, entry);
    this.hits += 1;
    return entry.data as T;
  }

  async getDistributed<T>(key: string, ttlSeconds = 60): Promise<T | null> {
    const l1 = this.get<T>(key);
    if (l1 !== null) return l1;

    if (!this.redis.isEnabled()) return null;
    const raw = await this.redis.get(`${REDIS_CACHE_PREFIX}${key}`);
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw) as T;
      this.setLocalOnly(key, parsed, ttlSeconds);
      this.hits += 1;
      if (this.misses > 0) this.misses -= 1;
      return parsed;
    } catch {
      return null;
    }
  }

  private setLocalOnly<T>(key: string, data: T, ttlSeconds: number): void {
    if (ttlSeconds <= 0) return;
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      data,
      expiry: Date.now() + ttlSeconds * 1000,
    });
  }

  set<T>(key: string, data: T, ttlSeconds: number = 60): void {
    if (ttlSeconds <= 0) return;
    this.setLocalOnly(key, data, ttlSeconds);

    if (this.redis.isEnabled()) {
      void this.redis.set(`${REDIS_CACHE_PREFIX}${key}`, JSON.stringify(data), ttlSeconds);
    }
  }

  delete(key: string): void {
    this.cache.delete(key);
    if (this.redis.isEnabled()) {
      void this.redis.del(`${REDIS_CACHE_PREFIX}${key}`);
    }
  }

  deletePrefix(prefix: string): void {
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
    if (this.redis.isEnabled()) {
      void this.redis.deletePrefix(`${REDIS_CACHE_PREFIX}${prefix}`);
    }
  }

  clear(): void {
    this.cache.clear();
  }

  size(): number {
    return this.cache.size;
  }

  getStats() {
    const totalLookups = this.hits + this.misses;
    const hitRatePercent =
      totalLookups > 0 ? Math.round((this.hits / totalLookups) * 10000) / 100 : 100;
    return {
      hits: this.hits,
      misses: this.misses,
      hitRatePercent,
      entries: this.cache.size,
      maxEntries: this.maxEntries,
      distributed: this.redis.getStatus(),
    };
  }

  resetStats(): void {
    this.hits = 0;
    this.misses = 0;
  }
}

export const CACHE_KEYS = {
  DASHBOARD_STATS: 'dashboard_stats',
  PAYMENT_STATS: 'payment_stats',
  MEMBERSHIP_PLANS: 'membership_plans',
  MEMBERSHIP_PLANS_ALL: 'membership_plans_all',
  SUBSCRIPTIONS_LIST: 'subscriptions_list',
  EXPENSES_LIST: 'expenses_list',
  REPORTS_OVERVIEW: 'reports_overview',
  GYM_SETTINGS: 'gym_settings',
  MEMBERS_LIST: 'members_list',
  BRANCHES_LIST: 'branches_list',
  TRAINERS_LIST: 'trainers_list',
  PRODUCTS_LIST: 'products_list',
  ATTENDANCE_TODAY: 'attendance_today',
  SUBSCRIPTIONS_EXPIRY_SYNC: 'subscriptions_expiry_synced_at',
  AUTH_USER_PREFIX: 'auth_user:',
  PORTAL_PROFILE_PREFIX: 'portal_profile_id:',
  OPERATIONAL_ANALYTICS: 'operational_analytics',
  WORKOUT_SESSIONS_PREFIX: 'workout_sessions',
  WORKOUT_PRS_PREFIX: 'workout_prs',
} as const;

export const memoryCache = new SimpleMemoryCache(2000);

export type CacheScope =
  | 'dashboard'
  | 'plans'
  | 'reports'
  | 'settings'
  | 'members'
  | 'subscriptions'
  | 'expenses'
  | 'branches'
  | 'trainers'
  | 'products'
  | 'attendance'
  | 'workouts'
  | `auth:${string}`;

function invalidateBaseAndBranch(baseKey: string, branchId?: string | null): void {
  if (branchId) {
    memoryCache.delete(scopedCacheKey(baseKey, branchId));
    memoryCache.delete(scopedCacheKey(baseKey, 'all'));
    memoryCache.delete(baseKey);
    return;
  }
  memoryCache.deletePrefix(baseKey);
}

function invalidatePrefixAndBranch(baseKey: string, branchId?: string | null): void {
  if (branchId) {
    memoryCache.deletePrefix(`${scopedCacheKey(baseKey, branchId)}:`);
    memoryCache.delete(scopedCacheKey(baseKey, branchId));
    memoryCache.deletePrefix(`${scopedCacheKey(baseKey, 'all')}:`);
    memoryCache.delete(scopedCacheKey(baseKey, 'all'));
    memoryCache.delete(baseKey);
    return;
  }
  memoryCache.deletePrefix(baseKey);
}

export function invalidateCacheScopes(...scopes: CacheScope[]): void {
  invalidateTenantCacheScopes(undefined, ...scopes);
}

export function invalidateTenantCacheScopes(
  branchId: string | null | undefined,
  ...scopes: CacheScope[]
): void {
  for (const scope of scopes) {
    switch (scope) {
      case 'dashboard':
        invalidateBaseAndBranch(CACHE_KEYS.DASHBOARD_STATS, branchId);
        invalidateBaseAndBranch(CACHE_KEYS.OPERATIONAL_ANALYTICS, branchId);
        invalidateBaseAndBranch(CACHE_KEYS.PAYMENT_STATS, branchId);
        break;
      case 'plans':
        invalidateBaseAndBranch(CACHE_KEYS.MEMBERSHIP_PLANS, branchId);
        invalidateBaseAndBranch(CACHE_KEYS.MEMBERSHIP_PLANS_ALL, branchId);
        break;
      case 'reports':
        invalidateBaseAndBranch(CACHE_KEYS.REPORTS_OVERVIEW, branchId);
        invalidateBaseAndBranch(CACHE_KEYS.PAYMENT_STATS, branchId);
        break;
      case 'subscriptions':
        invalidatePrefixAndBranch(CACHE_KEYS.SUBSCRIPTIONS_LIST, branchId);
        invalidateBaseAndBranch(CACHE_KEYS.PAYMENT_STATS, branchId);
        break;
      case 'expenses':
        invalidatePrefixAndBranch(CACHE_KEYS.EXPENSES_LIST, branchId);
        break;
      case 'settings':
        invalidateBaseAndBranch(CACHE_KEYS.GYM_SETTINGS, branchId);
        break;
      case 'branches':
        memoryCache.deletePrefix(CACHE_KEYS.BRANCHES_LIST);
        break;
      case 'trainers':
        invalidatePrefixAndBranch(CACHE_KEYS.TRAINERS_LIST, branchId);
        break;
      case 'products':
        invalidateBaseAndBranch(CACHE_KEYS.PRODUCTS_LIST, branchId);
        break;
      case 'attendance':
        invalidatePrefixAndBranch(CACHE_KEYS.ATTENDANCE_TODAY, branchId);
        break;
      case 'workouts':
        invalidatePrefixAndBranch(CACHE_KEYS.WORKOUT_SESSIONS_PREFIX, branchId);
        invalidatePrefixAndBranch(CACHE_KEYS.WORKOUT_PRS_PREFIX, branchId);
        break;
      case 'members':
        invalidatePrefixAndBranch(CACHE_KEYS.MEMBERS_LIST, branchId);
        invalidatePrefixAndBranch(CACHE_KEYS.SUBSCRIPTIONS_LIST, branchId);
        break;
      default:
        if (scope.startsWith('auth:')) {
          const targetId = scope.slice(5);
          memoryCache.delete(`${CACHE_KEYS.AUTH_USER_PREFIX}${targetId}`);
          memoryCache.delete(`${CACHE_KEYS.PORTAL_PROFILE_PREFIX}${targetId}`);
        }
    }
  }
}
