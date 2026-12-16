import {
  type CallHandler,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUserPayload } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  GYM_PAUSED_MESSAGE,
  gymSlugFromRequest,
  isGymActive,
  isPauseExemptPath,
} from './gym-pause.js';

type AuthedRequest = Request & { user?: AuthUserPayload };

@Injectable()
export class GymPauseInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const path = req.originalUrl || req.url || req.path || '';
    if (isPauseExemptPath(path)) return next.handle();

    const user = req.user;
    if (!user) return next.handle();

    const slug = gymSlugFromRequest(req);
    if (slug) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { slug },
        select: { status: true },
      });
      if (tenant && !isGymActive(tenant.status)) {
        throw new ForbiddenException(GYM_PAUSED_MESSAGE);
      }
      return next.handle();
    }

    if (!user.roles.length) return next.handle();

    const fromPayload = user.roles.map((role) => role.gymStatus);
    if (fromPayload.every((status) => status && !isGymActive(status))) {
      throw new ForbiddenException(GYM_PAUSED_MESSAGE);
    }

    const gymIds = [...new Set(user.roles.map((role) => role.gymId))];
    const tenants = await this.prisma.tenant.findMany({
      where: { id: { in: gymIds } },
      select: { status: true },
    });
    if (tenants.length && tenants.every((row) => !isGymActive(row.status))) {
      throw new ForbiddenException(GYM_PAUSED_MESSAGE);
    }

    return next.handle();
  }
}
