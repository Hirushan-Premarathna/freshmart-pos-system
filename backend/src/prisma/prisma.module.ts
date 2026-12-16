import { Global, Module } from '@nestjs/common';
import { LedgerReconciliationService } from './ledger-reconciliation.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, LedgerReconciliationService],
  exports: [PrismaService, LedgerReconciliationService],
})
export class PrismaModule {}
