import { AuditRepository, auditRepository } from '../repositories/audit.repository';
import { sanitizeTelemetryContext } from '../utils/error-tracker';
import { logger } from '../utils/logger';

export type AuditAction =
  | 'ADMIN_LOGIN'
  | 'LOGIN_FAILED'
  | 'MEMBER_CREATED'
  | 'MEMBER_UPDATED'
  | 'MEMBER_DELETED'
  | 'ROLE_CHANGED'
  | 'BRANCH_CREATED'
  | 'BRANCH_UPDATED'
  | 'REMINDER_SENT'
  | 'REMINDER_BATCH_RUN'
  | 'PAYMENT_ORDER_CREATED'
  | 'PAYMENT_CAPTURED'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_UPI_SUBMITTED'
  | 'PAYMENT_UPI_APPROVED'
  | 'PAYMENT_UPI_REJECTED'
  | 'EXERCISE_CREATED'
  | 'MEMBER_WORKOUT_UPDATED'
  | 'WORKOUT_SESSION_LOGGED'
  | 'MEMBER_ROUTINE_UPDATED_FROM_SESSION'
  | 'BODY_PROGRESS_LOGGED'
  | 'BODY_PROGRESS_DELETED'
  | 'FOOD_ITEM_CREATED'
  | 'MEMBER_DIET_UPDATED'
  | 'TRAINER_CREATED'
  | 'TRAINER_UPDATED'
  | 'TRAINER_STATUS_CHANGED'
  | 'PT_MEMBER_ASSIGNED'
  | 'PT_SESSION_LOGGED'
  | 'TRAINER_PAYOUT_PAID'
  | 'PRODUCT_CREATED'
  | 'PRODUCT_UPDATED'
  | 'PRODUCT_RESTOCKED'
  | 'POS_SALE_COMPLETED'
  | 'EXPENSE_CREATED'
  | 'EXPENSE_UPDATED'
  | 'EXPENSE_DELETED';

export interface RecordAuditParams {
  branchId?: string | null;
  actorId?: string | null;
  actorRole?: string | null;
  action: AuditAction;
  targetId?: string | null;
  ipAddress?: string | null;
  description: string;
  metadata?: Record<string, unknown>;
}

export class AuditService {
  private pendingWrites = new Set<Promise<void>>();

  constructor(private readonly repo: AuditRepository = auditRepository) {}

  /**
   * Non-blocking fire-and-forget audit persistence so primary API requests never block.
   * Redacts credentials and direct PII inside metadata before storing.
   */
  record(params: RecordAuditParams): void {
    const sanitizedMetadata = params.metadata
      ? JSON.stringify(sanitizeTelemetryContext(params.metadata))
      : null;

    const job = Promise.resolve()
      .then(async () => {
        await this.repo.createAuditLog({
          branchId: params.branchId ?? null,
          userId: params.actorId ?? null,
          actorId: params.actorId ?? null,
          actorRole: params.actorRole ?? null,
          action: params.action,
          targetId: params.targetId ?? null,
          ipAddress: params.ipAddress ?? null,
          description: params.description,
          metadata: sanitizedMetadata,
        });
      })
      .catch((err) => {
        logger.warn('Audit log write skipped', {
          action: params.action,
          reason: err instanceof Error ? err.message : 'db write skipped',
        });
      });

    this.pendingWrites.add(job);
    void job.finally(() => {
      this.pendingWrites.delete(job);
    });
  }

  listRecent(options: { action?: string; branchId?: string | null; limit?: number } = {}) {
    return this.repo.findRecentAuditLogs(options);
  }

  async flush(): Promise<void> {
    if (this.pendingWrites.size > 0) {
      await Promise.allSettled([...this.pendingWrites]);
    }
  }
}

export const auditService = new AuditService();
