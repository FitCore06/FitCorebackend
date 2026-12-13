import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { Role, Roles, RolesGuard } from '../auth/guards/roles.guard.js';
import { MemberAiChatDto } from './dto/member-ai-chat.dto.js';
import { MemberAiService } from './member-ai.service.js';

@ApiTags('member-ai')
@Controller('member-ai')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class MemberAiController {
  constructor(private readonly memberAi: MemberAiService) {}

  @Post('chat')
  @Roles(Role.MEMBER)
  @Throttle({ default: { limit: 24, ttl: 60_000 } })
  chat(@Body() body: MemberAiChatDto) {
    return this.memberAi.chat(body.message, body.history ?? []);
  }
}