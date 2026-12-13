import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module.js';
import { FitnessModule } from '../fitness/fitness.module.js';
import { NutritionModule } from '../nutrition/nutrition.module.js';
import { MemberAiContextService } from './member-ai-context.service.js';
import { MemberAiController } from './member-ai.controller.js';
import { MemberAiService } from './member-ai.service.js';

@Module({
  imports: [FitnessModule, AssignmentsModule, NutritionModule],
  controllers: [MemberAiController],
  providers: [MemberAiService, MemberAiContextService],
})
export class MemberAiModule {}