import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { assertValidUuid } from '../common/uuidv7';

export interface TenantTransactionOptions {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  maxWaitMs?: number;
  timeoutMs?: number;
}

/**
 * Multi-Tenant Commercial Prisma Service.
 *
 * SECURITY CONTRACT:
 * Every business operation MUST execute via `runInTenantContext(tenantId, fn)`.
 * This opens an ACID PostgreSQL transaction and sets transaction-local
 * `app.current_tenant_id`, activating PostgreSQL FORCE ROW LEVEL SECURITY
 * across all 65 tables.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log:
        process.env.NODE_ENV === 'development'
          ? ['warn', 'error']
          : ['error'],
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Connected to PostgreSQL commercial database.');
    } catch (err) {
      this.logger.error('Failed to connect to PostgreSQL on startup. Check DATABASE_URL.', err);
      throw err;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Executes a callback inside an ACID PostgreSQL transaction pinned to a single Tenant ID.
   * PostgreSQL FORCE RLS enforces tenant isolation at the database engine level.
   */
  async runInTenantContext<T>(
    tenantId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: TenantTransactionOptions,
  ): Promise<T> {
    const safeTenantId = assertValidUuid(tenantId, 'tenantId');

    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${safeTenantId}, true)`;
        return fn(tx);
      },
      {
        isolationLevel: options?.isolationLevel ?? Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: options?.maxWaitMs ?? 5000,
        timeout: options?.timeoutMs ?? 20000,
      },
    );
  }

  /**
   * Narrow, RLS-safe lookup for discovering a tenant by its public slug during login.
   * Uses `app.tenant_lookup_slug` which ONLY grants SELECT on the single matching `tenants` row.
   */
  async lookupTenantBySlug(slug: string) {
    const cleanSlug = slug.trim().toLowerCase();
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_lookup_slug', ${cleanSlug}, true)`;
      return tx.tenant.findUnique({
        where: { slug: cleanSlug },
        select: {
          id: true,
          slug: true,
          businessName: true,
          status: true,
          currencyCode: true,
          currencySymbol: true,
          timezone: true,
        },
      });
    });
  }

  /**
   * Verifies database connectivity and confirms whether the runtime DB role is
   * properly restricted (non-superuser / no BYPASSRLS) for production safety.
   */
  async checkDatabaseHealth(): Promise<{
    connected: boolean;
    databaseRole: string;
    rlsEnforcedForRole: boolean;
  }> {
    const rows = await this.$queryRaw<
      Array<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }>
    >`
      SELECT current_user, r.rolsuper, r.rolbypassrls
      FROM pg_roles r
      WHERE r.rolname = current_user
    `;
    const info = rows[0];
    return {
      connected: true,
      databaseRole: info?.current_user ?? 'unknown',
      rlsEnforcedForRole: Boolean(info && !info.rolsuper && !info.rolbypassrls),
    };
  }
}
