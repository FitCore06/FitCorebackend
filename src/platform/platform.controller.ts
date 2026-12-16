import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthUserPayload } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { HqGuard } from './hq.guard.js';
import {
  CampaignDraftDto,
  PatchGymAccessDto,
  PatchGymPlanDto,
  PatchGymPromoDto,
  SendCampaignDto,
} from './platform.dto.js';
import { PlatformService } from './platform.service.js';

type AuthedRequest = Request & { user: AuthUserPayload };

@ApiTags('platform')
@Controller('platform')
@UseGuards(JwtAuthGuard, HqGuard)
@ApiBearerAuth()
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get('summary')
  summary() {
    return this.platform.summary();
  }

  @Get('gyms')
  gyms() {
    return this.platform.listGyms();
  }

  @Get('gyms/:gymId')
  gym(@Param('gymId') gymId: string) {
    return this.platform.getGym(gymId);
  }

  @Patch('gyms/:gymId/plan')
  patchPlan(
    @Req() req: AuthedRequest,
    @Param('gymId') gymId: string,
    @Body() dto: PatchGymPlanDto,
  ) {
    return this.platform.patchPlan(req.user, gymId, dto);
  }

  @Patch('gyms/:gymId/access')
  patchAccess(
    @Req() req: AuthedRequest,
    @Param('gymId') gymId: string,
    @Body() dto: PatchGymAccessDto,
  ) {
    return this.platform.patchAccess(req.user, gymId, dto);
  }

  @Patch('gyms/:gymId/promo')
  patchPromo(
    @Req() req: AuthedRequest,
    @Param('gymId') gymId: string,
    @Body() dto: PatchGymPromoDto,
  ) {
    return this.platform.patchPromo(req.user, gymId, dto);
  }

  @Get('campaigns')
  campaigns() {
    return this.platform.listCampaigns();
  }

  @Post('campaigns/preview')
  preview(@Body() dto: CampaignDraftDto) {
    return this.platform.previewCampaign(dto);
  }

  @Post('campaigns')
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  send(@Req() req: AuthedRequest, @Body() dto: SendCampaignDto) {
    return this.platform.sendCampaign(req.user, dto);
  }
}
