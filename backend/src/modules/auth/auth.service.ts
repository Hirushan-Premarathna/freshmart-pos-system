import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { generateSecureToken, sha256Hex, verifySecret } from '../../common/crypto';
import type { RolePermissions } from '../../common/rbac.constants';
import { uuidv7 } from '../../common/uuidv7';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedUser, JwtAccessPayload, JwtRefreshPayload } from './auth.types';
import type { LoginDto, PinSwitchDto, RefreshTokenDto, RegisterDeviceDto } from './dto/auth.dto';

interface TokenUserRecord {
  id: string;
  tenantId: string;
  username: string;
  name: string;
  allBranches: boolean;
  role: { code: string; permissionsJson: Prisma.JsonValue };
  userBranches: Array<{ branchId: string }>;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  private get accessSecret(): string {
    return (
      this.config.get<string>('JWT_ACCESS_SECRET') ??
      'dev_insecure_access_secret_replace_in_production_64_chars_minimum'
    );
  }

  private get refreshSecret(): string {
    return (
      this.config.get<string>('JWT_REFRESH_SECRET') ??
      'dev_insecure_refresh_secret_replace_in_production_64_chars_minimum'
    );
  }

  private async issueSessionTokens(
    tx: Prisma.TransactionClient,
    user: TokenUserRecord,
    meta: { deviceId?: string; ipAddress?: string; userAgent?: string },
  ) {
    const sessionId = uuidv7();
    const branchIds = user.userBranches.map((ub) => ub.branchId);
    const permissions = user.role.permissionsJson as unknown as RolePermissions;

    const accessPayload: JwtAccessPayload = {
      sub: user.id,
      tid: user.tenantId,
      sid: sessionId,
      did: meta.deviceId,
      username: user.username,
      name: user.name,
      role: user.role.code,
      permissions,
      allBranches: user.allBranches,
      branchIds,
      type: 'access',
    };

    const refreshPayload: JwtRefreshPayload = {
      sub: user.id,
      tid: user.tenantId,
      sid: sessionId,
      did: meta.deviceId,
      jti: uuidv7(),
      type: 'refresh',
    };

    const accessToken = await this.jwtService.signAsync(accessPayload, {
      secret: this.accessSecret,
      expiresIn: (this.config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m') as '15m',
    });

    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: this.refreshSecret,
      expiresIn: (this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '14d') as '14d',
    });

    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    await tx.authSession.create({
      data: {
        id: sessionId,
        tenantId: user.tenantId,
        userId: user.id,
        deviceId: meta.deviceId,
        refreshTokenHash: sha256Hex(refreshToken),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresInSeconds: 900,
      user: {
        id: user.id,
        tenantId: user.tenantId,
        username: user.username,
        name: user.name,
        roleCode: user.role.code,
        permissions,
        allBranches: user.allBranches,
        branchIds,
      },
    };
  }

  async login(dto: LoginDto, meta: { ipAddress?: string; userAgent?: string }) {
    const tenant = await this.prisma.lookupTenantBySlug(dto.tenantSlug);
    if (!tenant) {
      throw new UnauthorizedException('Invalid business slug or credentials.');
    }
    if (tenant.status === 'suspended' || tenant.status === 'cancelled') {
      throw new ForbiddenException('This business account is currently inactive. Please contact support.');
    }

    return this.prisma.runInTenantContext(tenant.id, async (tx) => {
      const cleanId = dto.identifier.trim().toLowerCase();
      const user = await tx.user.findFirst({
        where: {
          active: true,
          OR: [{ username: cleanId }, { email: cleanId }],
        },
        include: {
          role: { select: { code: true, permissionsJson: true } },
          userBranches: { select: { branchId: true } },
        },
      });

      if (!user || !(await verifySecret(dto.password, user.passwordHash))) {
        throw new UnauthorizedException('Invalid business slug or credentials.');
      }

      if (dto.deviceId) {
        const device = await tx.posDevice.findUnique({ where: { id: dto.deviceId } });
        if (!device || device.revokedAt) {
          throw new UnauthorizedException('POS device is not registered or has been revoked.');
        }
      }

      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date(), failedPinAttempts: 0, lockedUntil: null },
      });

      await tx.auditLog.create({
        data: {
          id: uuidv7(),
          tenantId: tenant.id,
          userId: user.id,
          action: 'USER_LOGIN',
          entityType: 'User',
          entityId: user.id,
          newValueJson: { username: user.username, deviceId: dto.deviceId ?? null },
          severity: 'info',
          ipAddress: meta.ipAddress,
        },
      });

      const tokens = await this.issueSessionTokens(tx, user, {
        deviceId: dto.deviceId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return { ...tokens, tenant };
    });
  }

  /**
   * 3-Second Cashier Fast PIN Switch at an Authenticated POS Terminal (Module K-01).
   * Enforces per-user brute-force lockout and branch-scoped access control.
   */
  async pinSwitch(
    currentUser: AuthenticatedUser,
    dto: PinSwitchDto,
    meta: { ipAddress?: string; userAgent?: string },
  ) {
    const maxAttempts = Number(this.config.get<string>('PIN_MAX_FAILED_ATTEMPTS') ?? '5');
    const lockoutMinutes = Number(this.config.get<string>('PIN_LOCKOUT_MINUTES') ?? '10');

    return this.prisma.runInTenantContext(currentUser.tenantId, async (tx) => {
      const targetUser = await tx.user.findFirst({
        where: {
          username: dto.username.trim().toLowerCase(),
          active: true,
        },
        include: {
          role: { select: { code: true, permissionsJson: true } },
          userBranches: { select: { branchId: true } },
        },
      });

      if (!targetUser || !targetUser.pinHash) {
        throw new UnauthorizedException('Invalid staff username or PIN.');
      }

      if (targetUser.lockedUntil && targetUser.lockedUntil > new Date()) {
        throw new ForbiddenException(
          `Staff PIN temporarily locked due to failed attempts. Try again after ${targetUser.lockedUntil.toISOString()}.`,
        );
      }

      const validPin = await verifySecret(dto.pin, targetUser.pinHash);
      if (!validPin) {
        const nextAttempts = targetUser.failedPinAttempts + 1;
        const shouldLock = nextAttempts >= maxAttempts;
        await tx.user.update({
          where: { id: targetUser.id },
          data: {
            failedPinAttempts: nextAttempts,
            lockedUntil: shouldLock ? new Date(Date.now() + lockoutMinutes * 60_000) : null,
          },
        });
        await tx.auditLog.create({
          data: {
            id: uuidv7(),
            tenantId: currentUser.tenantId,
            branchId: dto.branchId,
            userId: targetUser.id,
            action: shouldLock ? 'PIN_LOCKOUT_TRIGGERED' : 'PIN_SWITCH_FAILED',
            entityType: 'User',
            entityId: targetUser.id,
            newValueJson: { attempts: nextAttempts },
            severity: shouldLock ? 'critical' : 'warning',
            ipAddress: meta.ipAddress,
          },
        });
        throw new UnauthorizedException('Invalid staff username or PIN.');
      }

      const allowedBranch =
        targetUser.allBranches || targetUser.userBranches.some((ub) => ub.branchId === dto.branchId);
      if (!allowedBranch) {
        throw new ForbiddenException('This employee is not assigned to the selected branch.');
      }

      await tx.user.update({
        where: { id: targetUser.id },
        data: { failedPinAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          id: uuidv7(),
          tenantId: currentUser.tenantId,
          branchId: dto.branchId,
          userId: targetUser.id,
          action: 'CASHIER_PIN_SWITCH',
          entityType: 'User',
          entityId: targetUser.id,
          oldValueJson: { previousUserId: currentUser.userId },
          newValueJson: { activeUserId: targetUser.id, username: targetUser.username },
          severity: 'info',
          ipAddress: meta.ipAddress,
        },
      });

      return this.issueSessionTokens(tx, targetUser, {
        deviceId: dto.deviceId ?? currentUser.deviceId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });
  }

  async refresh(dto: RefreshTokenDto, meta: { ipAddress?: string; userAgent?: string }) {
    let payload: JwtRefreshPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtRefreshPayload>(dto.refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Refresh token is invalid or expired.');
    }

    if (payload.type !== 'refresh' || !payload.tid || !payload.sid) {
      throw new UnauthorizedException('Invalid refresh token payload.');
    }

    return this.prisma.runInTenantContext(payload.tid, async (tx) => {
      const hash = sha256Hex(dto.refreshToken);
      const session = await tx.authSession.findUnique({ where: { refreshTokenHash: hash } });
      if (!session || session.revokedAt || session.expiresAt <= new Date()) {
        throw new UnauthorizedException('Session has expired or been revoked.');
      }

      const user = await tx.user.findFirst({
        where: { id: session.userId, active: true },
        include: {
          role: { select: { code: true, permissionsJson: true } },
          userBranches: { select: { branchId: true } },
        },
      });

      if (!user) {
        throw new UnauthorizedException('Account is inactive.');
      }

      // Rotate refresh token (revoke old session atomically)
      await tx.authSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });

      return this.issueSessionTokens(tx, user, {
        deviceId: session.deviceId ?? undefined,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });
  }

  async logout(user: AuthenticatedUser) {
    return this.prisma.runInTenantContext(user.tenantId, async (tx) => {
      await tx.authSession.updateMany({
        where: { id: user.sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return { loggedOut: true };
    });
  }

  /**
   * Registers a physical POS checkout terminal so offline invoice numbers are collision-proof.
   */
  async registerDevice(currentUser: AuthenticatedUser, dto: RegisterDeviceDto) {
    return this.prisma.runInTenantContext(currentUser.tenantId, async (tx) => {
      const counter = await tx.counter.findFirst({
        where: { id: dto.counterId, branchId: dto.branchId, active: true },
        include: { branch: { select: { code: true } } },
      });
      if (!counter) {
        throw new BadRequestException('Counter does not belong to the specified branch or is inactive.');
      }

      const cleanCode = dto.deviceCode.trim().toUpperCase();
      const rawDeviceSecret = generateSecureToken(32);
      const deviceId = uuidv7();
      const offlineSeqPrefix = `${counter.branch.code}-${cleanCode}-OFF-`;

      const device = await tx.posDevice.create({
        data: {
          id: deviceId,
          tenantId: currentUser.tenantId,
          branchId: dto.branchId,
          counterId: dto.counterId,
          deviceCode: cleanCode,
          deviceName: dto.deviceName.trim(),
          deviceSecretHash: sha256Hex(rawDeviceSecret),
          offlineSeqPrefix,
          appVersion: dto.appVersion,
          lastSeenAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          id: uuidv7(),
          tenantId: currentUser.tenantId,
          branchId: dto.branchId,
          counterId: dto.counterId,
          userId: currentUser.userId,
          action: 'POS_DEVICE_REGISTERED',
          entityType: 'PosDevice',
          entityId: device.id,
          newValueJson: { deviceCode: cleanCode, offlineSeqPrefix },
          severity: 'info',
        },
      });

      return {
        device: {
          id: device.id,
          branchId: device.branchId,
          counterId: device.counterId,
          deviceCode: device.deviceCode,
          deviceName: device.deviceName,
          offlineSeqPrefix: device.offlineSeqPrefix,
        },
        // Returned ONCE during registration; store securely on the POS terminal
        deviceSecret: rawDeviceSecret,
      };
    });
  }

  async getMe(currentUser: AuthenticatedUser) {
    return this.prisma.runInTenantContext(currentUser.tenantId, async (tx) => {
      const [user, tenant] = await Promise.all([
        tx.user.findUnique({
          where: { id: currentUser.userId },
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            phone: true,
            allBranches: true,
            active: true,
            role: { select: { code: true, name: true, permissionsJson: true } },
            userBranches: { select: { branchId: true } },
          },
        }),
        tx.tenant.findUnique({
          where: { id: currentUser.tenantId },
          include: { settings: true },
        }),
      ]);

      return { user, tenant };
    });
  }
}
