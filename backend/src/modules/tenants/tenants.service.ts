import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hashSecret } from '../../common/crypto';
import { DEFAULT_MODULE_TOGGLES, PRESET_GROCERY_ROLES } from '../../common/rbac.constants';
import { uuidv7 } from '../../common/uuidv7';
import { LedgerReconciliationService } from '../../prisma/ledger-reconciliation.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { CreateBranchDto, CreateCounterDto, RegisterTenantDto } from './dto/tenants.dto';

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reconciliation: LedgerReconciliationService,
  ) {}

  /**
   * Commercial SaaS Tenant Onboarding (Module A-01 to A-08).
   * Atomically creates Tenant, Trial Subscription, Operational Settings,
   * Main Branch, Counter 1, all 6 Grocery RBAC Roles, and the Owner User under RLS.
   */
  async registerTenant(dto: RegisterTenantDto) {
    const cleanSlug = dto.slug.trim().toLowerCase();
    const existing = await this.prisma.lookupTenantBySlug(cleanSlug);
    if (existing) {
      throw new ConflictException(`Business slug "${cleanSlug}" is already registered.`);
    }

    const tenantId = uuidv7();
    const branchId = uuidv7();
    const counterId = uuidv7();
    const ownerUserId = uuidv7();
    const passwordHash = await hashSecret(dto.ownerPassword);
    const pinHash = await hashSecret(dto.ownerPin);

    const now = new Date();
    const trialEnds = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const year = now.getUTCFullYear();

    return this.prisma.runInTenantContext(tenantId, async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          id: tenantId,
          slug: cleanSlug,
          businessName: dto.businessName.trim(),
          template: dto.template ?? 'grocery',
          status: 'trial',
          currencyCode: dto.currencyCode ?? 'LKR',
          currencySymbol: dto.currencySymbol ?? 'Rs.',
          timezone: dto.timezone ?? 'Asia/Colombo',
          email: dto.ownerEmail.trim().toLowerCase(),
        },
      });

      await tx.tenantSubscription.create({
        data: {
          id: uuidv7(),
          tenantId,
          planCode: 'trial_starter',
          maxBranches: 2,
          maxCounters: 5,
          maxUsers: 15,
          billingCycle: 'monthly',
          status: 'trialing',
          startsAt: now,
          expiresAt: trialEnds,
        },
      });

      await tx.tenantSettings.create({
        data: {
          tenantId,
          modulesJson: DEFAULT_MODULE_TOGGLES as unknown as Prisma.InputJsonValue,
        },
      });

      const branch = await tx.branch.create({
        data: {
          id: branchId,
          tenantId,
          code: 'BR1',
          name: dto.mainBranchName?.trim() || `${dto.businessName.trim()} - Main Branch`,
          negativeStockPolicy: 'inherit',
        },
      });

      const counter = await tx.counter.create({
        data: {
          id: counterId,
          tenantId,
          branchId,
          code: 'C1',
          name: 'Counter 1',
          invoicePrefix: `BR1-C1-${year}-`,
          nextInvoiceSeq: 1n,
        },
      });

      let ownerRoleId = '';
      for (const preset of PRESET_GROCERY_ROLES) {
        const rid = uuidv7();
        if (preset.code === 'owner') ownerRoleId = rid;
        await tx.role.create({
          data: {
            id: rid,
            tenantId,
            code: preset.code,
            name: preset.name,
            isSystem: true,
            permissionsJson: preset.permissions as unknown as Prisma.InputJsonValue,
          },
        });
      }

      const owner = await tx.user.create({
        data: {
          id: ownerUserId,
          tenantId,
          roleId: ownerRoleId,
          name: dto.ownerName.trim(),
          username: dto.ownerUsername.trim().toLowerCase(),
          email: dto.ownerEmail.trim().toLowerCase(),
          passwordHash,
          pinHash,
          allBranches: true,
        },
        select: { id: true, name: true, username: true, email: true },
      });

      await tx.auditLog.create({
        data: {
          id: uuidv7(),
          tenantId,
          branchId,
          userId: ownerUserId,
          action: 'TENANT_REGISTERED',
          entityType: 'Tenant',
          entityId: tenantId,
          newValueJson: { slug: cleanSlug, businessName: tenant.businessName },
          severity: 'info',
        },
      });

      return {
        tenant: {
          id: tenant.id,
          slug: tenant.slug,
          businessName: tenant.businessName,
          status: tenant.status,
          trialExpiresAt: trialEnds,
        },
        branch: { id: branch.id, code: branch.code, name: branch.name },
        counter: { id: counter.id, code: counter.code, invoicePrefix: counter.invoicePrefix },
        owner,
      };
    });
  }

  async listBranches(user: AuthenticatedUser) {
    return this.prisma.runInTenantContext(user.tenantId, async (tx) => {
      return tx.branch.findMany({
        where: user.allBranches ? undefined : { id: { in: user.branchIds } },
        include: { counters: { orderBy: { code: 'asc' } } },
        orderBy: { code: 'asc' },
      });
    });
  }

  async createBranch(user: AuthenticatedUser, dto: CreateBranchDto) {
    return this.prisma.runInTenantContext(user.tenantId, async (tx) => {
      const [sub, branchCount] = await Promise.all([
        tx.tenantSubscription.findFirst({
          where: { status: { in: ['trialing', 'active'] } },
          orderBy: { expiresAt: 'desc' },
        }),
        tx.branch.count({ where: { active: true } }),
      ]);

      if (sub && branchCount >= sub.maxBranches) {
        throw new ForbiddenException(
          `Subscription plan limit reached (${sub.maxBranches} active branches). Please upgrade your plan.`,
        );
      }

      const branchCode = dto.code.trim().toUpperCase();
      const branch = await tx.branch.create({
        data: {
          id: uuidv7(),
          tenantId: user.tenantId,
          code: branchCode,
          name: dto.name.trim(),
          address: dto.address,
          phone: dto.phone,
          negativeStockPolicy: dto.negativeStockPolicy ?? 'inherit',
        },
      });

      await tx.auditLog.create({
        data: {
          id: uuidv7(),
          tenantId: user.tenantId,
          branchId: branch.id,
          userId: user.userId,
          action: 'BRANCH_CREATED',
          entityType: 'Branch',
          entityId: branch.id,
          newValueJson: { code: branch.code, name: branch.name },
          severity: 'info',
        },
      });

      return branch;
    });
  }

  async createCounter(user: AuthenticatedUser, branchId: string, dto: CreateCounterDto) {
    return this.prisma.runInTenantContext(user.tenantId, async (tx) => {
      const [sub, counterCount, branch] = await Promise.all([
        tx.tenantSubscription.findFirst({
          where: { status: { in: ['trialing', 'active'] } },
          orderBy: { expiresAt: 'desc' },
        }),
        tx.counter.count({ where: { active: true } }),
        tx.branch.findUniqueOrThrow({ where: { id: branchId } }),
      ]);

      if (sub && counterCount >= sub.maxCounters) {
        throw new ForbiddenException(
          `Subscription plan limit reached (${sub.maxCounters} active counters). Please upgrade your plan.`,
        );
      }

      const code = dto.code.trim().toUpperCase();
      const year = new Date().getUTCFullYear();
      const counter = await tx.counter.create({
        data: {
          id: uuidv7(),
          tenantId: user.tenantId,
          branchId: branch.id,
          code,
          name: dto.name.trim(),
          invoicePrefix: `${branch.code}-${code}-${year}-`,
          printerWidth: dto.printerWidth === '58mm' ? 'w58mm' : 'w80mm',
        },
      });

      return counter;
    });
  }

  async reconcileLedgers(user: AuthenticatedUser) {
    return this.reconciliation.reconcileTenant(user.tenantId);
  }
}
