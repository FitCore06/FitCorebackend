import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { InvoicesService } from './invoices.service.js';

@Module({
  imports: [PrismaModule],
  providers: [InvoicesService],
  exports: [InvoicesService],
})
export class InvoicesModule {}