import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SyncService } from './sync.service';

@ApiTags('Offline-First Sync Engine')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Get('pull')
  @ApiOperation({ summary: 'Pull incremental delta changes since last terminal sync cursor' })
  @ApiQuery({ name: 'afterSeq', required: false, example: '0' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'limit', required: false, example: '250' })
  pull(
    @CurrentUser() user: AuthenticatedUser,
    @Query('afterSeq') afterSeqRaw = '0',
    @Query('branchId') branchId?: string,
    @Query('limit') limitRaw = '250',
  ) {
    const afterSeq = /^\d+$/.test(afterSeqRaw) ? BigInt(afterSeqRaw) : 0n;
    const limit = Number.parseInt(limitRaw, 10) || 250;
    return this.syncService.pullDeltaChanges(user, { afterSeq, branchId, limit });
  }

  @Get('inbox')
  @ApiOperation({ summary: 'Inspect recent idempotency sync receipts' })
  @ApiQuery({ name: 'deviceId', required: false })
  @ApiQuery({ name: 'limit', required: false, example: '50' })
  inbox(
    @CurrentUser() user: AuthenticatedUser,
    @Query('deviceId') deviceId?: string,
    @Query('limit') limitRaw = '50',
  ) {
    return this.syncService.listRecentInbox(user, deviceId, Number.parseInt(limitRaw, 10) || 50);
  }
}
