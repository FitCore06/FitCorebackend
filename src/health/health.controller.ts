import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @SkipThrottle({ default: true, auth: true })
  @ApiOperation({ summary: 'Service health check' })
  async check() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'athra-api',
        database: 'unavailable',
      });
    }

    let authStore: 'ok' | 'unavailable' = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1 FROM refresh_tokens LIMIT 1`;
    } catch {
      authStore = 'unavailable';
    }

    if (authStore !== 'ok') {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'athra-api',
        database: 'connected',
        authStore: 'unavailable',
        hint: 'Run prisma migrate deploy; Supabase :6543 needs pgbouncer=true on DATABASE_URL',
      });
    }

    return {
      status: 'ok',
      service: 'athra-api',
      database: 'connected',
      authStore,
      version: '0.0.1',
      timestamp: new Date().toISOString(),
    };
  }
}
