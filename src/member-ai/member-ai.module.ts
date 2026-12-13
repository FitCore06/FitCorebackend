import { Module } from '@nestjs/common';
import { MemberAiController } from './member-ai.controller.js';
import { MemberAiService } from './member-ai.service.js';

@Module({
  controllers: [MemberAiController],
  providers: [MemberAiService],
})
export class MemberAiModule {}