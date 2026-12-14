import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthUserPayload } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { Role, Roles, RolesGuard } from '../auth/guards/roles.guard.js';
import { MemberAiChatDto } from './dto/member-ai-chat.dto.js';
import { MemberAiService } from './member-ai.service.js';

type AuthedRequest = Request & { user: AuthUserPayload };

@ApiTags('athra-ai')
@Controller('member-ai')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class MemberAiController {
  constructor(private readonly memberAi: MemberAiService) {}

  @Post('chat')
  @Roles(Role.MEMBER, Role.TRAINER, Role.GYM_ADMIN)
  @Throttle({ default: { limit: 24, ttl: 60_000 } })
  chat(@Req() req: AuthedRequest, @Body() body: MemberAiChatDto) {
    return this.memberAi.chat(
      req.user,
      body.message,
      body.history ?? [],
      body.section,
    );
  }
}