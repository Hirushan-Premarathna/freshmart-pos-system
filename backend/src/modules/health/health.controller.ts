import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../auth/decorators/permissions.decorator';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'API liveness check' })
  liveness() {
    return {
      status: 'ok',
      service: 'freshmart-pos-backend',
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('db')
  @ApiOperation({ summary: 'PostgreSQL connectivity and RLS enforcement verification' })
  async dbHealth() {
    const db = await this.prisma.checkDatabaseHealth();
    return {
      status: db.connected ? 'ok' : 'degraded',
      ...db,
      timestamp: new Date().toISOString(),
    };
  }
}
