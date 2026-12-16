import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/auth.types';

@Injectable()
export class SyncService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Cursor-based delta pull for Offline-First Dexie POS terminals (Module M-04).
   * Returns monotonic `sync_change_log` entries after `afterSeq` for fast incremental cache refresh.
   */
  async pullDeltaChanges(
    user: AuthenticatedUser,
    params: { afterSeq: bigint; branchId?: string; limit: number },
  ) {
    const safeLimit = Math.min(Math.max(params.limit, 1), 500);

    return this.prisma.runInTenantContext(user.tenantId, async (tx) => {
      const changes = await tx.syncChangeLog.findMany({
        where: {
          seq: { gt: params.afterSeq },
          ...(params.branchId
            ? { OR: [{ branchId: null }, { branchId: params.branchId }] }
            : {}),
        },
        orderBy: { seq: 'asc' },
        take: safeLimit,
      });

      const latestSeq = changes.length > 0 ? changes[changes.length - 1].seq : params.afterSeq;

      return {
        afterSeq: params.afterSeq,
        latestSeq,
        hasMore: changes.length === safeLimit,
        changes,
      };
    });
  }

  /**
   * Lists recent idempotent offline sync receipts processed for this tenant/device.
   */
  async listRecentInbox(user: AuthenticatedUser, deviceId?: string, limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    return this.prisma.runInTenantContext(user.tenantId, async (tx) => {
      return tx.syncInbox.findMany({
        where: deviceId ? { deviceId } : undefined,
        orderBy: { processedAt: 'desc' },
        take: safeLimit,
      });
    });
  }
}
