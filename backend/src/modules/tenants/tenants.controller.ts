import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public, RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CreateBranchDto, CreateCounterDto, RegisterTenantDto } from './dto/tenants.dto';
import { TenantsService } from './tenants.service';

@ApiTags('Tenants, Branches & Ledger Health')
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Onboard a new commercial SaaS grocery tenant atomically' })
  register(@Body() dto: RegisterTenantDto) {
    return this.tenantsService.registerTenant(dto);
  }

  @ApiBearerAuth()
  @Get('branches')
  @ApiOperation({ summary: 'List accessible branches and checkout counters' })
  listBranches(@CurrentUser() user: AuthenticatedUser) {
    return this.tenantsService.listBranches(user);
  }

  @ApiBearerAuth()
  @RequirePermissions('canManageSettings')
  @Post('branches')
  @ApiOperation({ summary: 'Create a new store branch (plan limit enforced)' })
  createBranch(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBranchDto) {
    return this.tenantsService.createBranch(user, dto);
  }

  @ApiBearerAuth()
  @RequirePermissions('canManageSettings')
  @Post('branches/:branchId/counters')
  @ApiOperation({ summary: 'Add a checkout counter to a branch (plan limit enforced)' })
  createCounter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: CreateCounterDto,
  ) {
    return this.tenantsService.createCounter(user, branchId, dto);
  }

  @ApiBearerAuth()
  @RequirePermissions('canViewFinance')
  @Get('reconcile')
  @ApiOperation({ summary: 'Verify cached balances against all 4 immutable financial/stock ledgers' })
  reconcile(@CurrentUser() user: AuthenticatedUser) {
    return this.tenantsService.reconcileLedgers(user);
  }
}
