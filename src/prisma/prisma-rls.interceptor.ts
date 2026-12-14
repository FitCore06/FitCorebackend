import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { getRequestContext } from '../common/security/request-context.js';
import { applyRlsContext } from './prisma-rls.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class PrismaRlsInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    if (process.env.DEV_AUTH_STUB === 'true') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<{ user?: { id: string } }>();
    const ctx = getRequestContext();
    const userId = req.user?.id ?? ctx?.userId ?? '';
    if (ctx && userId && !ctx.userId) {
      ctx.userId = userId;
    }

    const strict = process.env.ATHRA_RLS_STRICT === 'true';
    const bypass = strict && userId ? 'off' : 'on';

    // Session-level config (is_local=false) for non-pooled local Postgres; auth writes also
    // use withRlsBypass() because transaction poolers do not keep session vars across queries.
    await applyRlsContext(this.prisma, { bypass, userId });

    return next.handle().pipe(
      finalize(() => {
        void applyRlsContext(this.prisma, { bypass: 'on', userId: '' });
      }),
    );
  }
}