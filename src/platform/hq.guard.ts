import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { PLATFORM_ROLE_HQ, type AuthUserPayload } from '../auth/auth.types.js';

type AuthedRequest = Request & { user?: AuthUserPayload };

@Injectable()
export class HqGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (req.user?.platformRole !== PLATFORM_ROLE_HQ) {
      throw new ForbiddenException('Athra HQ only');
    }
    return true;
  }
}
