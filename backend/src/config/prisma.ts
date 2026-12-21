import { PrismaClient } from '@prisma/client';
import { telemetry } from '../utils/telemetry';

const SLOW_QUERY_THRESHOLD_MS = Number(process.env.SLOW_QUERY_THRESHOLD_MS || 200);
const DEFAULT_CONNECTION_LIMIT = Math.max(3, Number(process.env.PRISMA_CONNECTION_LIMIT || 10));
const DEFAULT_POOL_TIMEOUT = Math.max(5, Number(process.env.PRISMA_POOL_TIMEOUT || 15));
const DEFAULT_CONNECT_TIMEOUT = Math.max(5, Number(process.env.PRISMA_CONNECT_TIMEOUT || 10));
const ENABLE_QUERY_TELEMETRY =
  process.env.ENABLE_QUERY_TELEMETRY === 'true' || process.env.NODE_ENV !== 'production';

/**
 * Enriches production PostgreSQL URLs cleanly with bounded pool parameters
 * when not already supplied by an operator or managed pooler string.
 */
export function buildPooledDatabaseUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || !/^postgres(ql)?:\/\//i.test(rawUrl)) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', String(DEFAULT_CONNECTION_LIMIT));
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', String(DEFAULT_POOL_TIMEOUT));
    }
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', String(DEFAULT_CONNECT_TIMEOUT));
    }
    if (parsed.port === '6543' && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
    }
    if (parsed.port === '6543' && !parsed.searchParams.has('statement_cache_size')) {
      parsed.searchParams.set('statement_cache_size', '0');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

const configuredDbUrl = buildPooledDatabaseUrl(process.env.DATABASE_URL);

export const prisma = new PrismaClient({
  ...(configuredDbUrl ? { datasources: { db: { url: configuredDbUrl } } } : {}),
  transactionOptions: {
    maxWait: 10_000,
    timeout: 15_000,
  },
  log: [{ emit: 'event' as const, level: 'query' as const }],
});

export function getDatabasePoolConfig() {
  const isPgBouncer = Boolean(configuredDbUrl && configuredDbUrl.includes('pgbouncer=true'));
  return {
    connectionLimit: DEFAULT_CONNECTION_LIMIT,
    poolTimeoutSeconds: DEFAULT_POOL_TIMEOUT,
    pgBouncerEnabled: isPgBouncer,
  };
}

function summarizeSqlTarget(sqlQuery: string): string {
  const normalized = sqlQuery.trim().replace(/\s+/g, ' ');
  const tableMatch = normalized.match(/\b(?:FROM|INTO|UPDATE|JOIN)\s+"?([a-zA-Z0-9_]+)"?/i);
  const verbMatch = normalized.match(/^(SELECT|INSERT|UPDATE|DELETE|BEGIN|COMMIT)/i);
  const verb = verbMatch ? verbMatch[1].toUpperCase() : 'QUERY';
  return tableMatch ? `${verb} ${tableMatch[1]}` : verb;
}

prisma.$on('query', (event) => {
  // Skip regex parsing for fast production queries to keep hot-path CPU minimal
  if (!ENABLE_QUERY_TELEMETRY && event.duration < SLOW_QUERY_THRESHOLD_MS) return;
  // Never emit raw SQL params so PII, emails, or hashes never enter query logs
  telemetry.recordDbQuery(event.duration, summarizeSqlTarget(event.query), SLOW_QUERY_THRESHOLD_MS);
});
