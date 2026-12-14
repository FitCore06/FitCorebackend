import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { applyRuntimeDatabaseUrlNormalization } from '../lib/normalize-database-url.js';
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    if (process.env.DEV_AUTH_STUB === 'true') {
      return;
    }
    applyRuntimeDatabaseUrlNormalization();
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}