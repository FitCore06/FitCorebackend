import {
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export const ATHRA_PLAN_STATUSES = [
  'trial',
  'paid',
  'paused',
  'cancelled',
] as const;

export type AthraPlanStatus = (typeof ATHRA_PLAN_STATUSES)[number];

export class PatchGymPlanDto {
  @IsIn(ATHRA_PLAN_STATUSES)
  planStatus!: AthraPlanStatus;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  startedAt?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  paidAt?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  amountInr?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  renewsAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class PatchGymPromoDto {
  @IsBoolean()
  partnerPromosOk!: boolean;
}

export class PatchGymAccessDto {
  @IsBoolean()
  paused!: boolean;
}

export class CampaignAudienceDto {
  @IsBoolean()
  owners!: boolean;

  @IsBoolean()
  trainers!: boolean;

  @IsBoolean()
  members!: boolean;

  @IsBoolean()
  trialMembers!: boolean;

  @IsBoolean()
  demoLeads!: boolean;
}

export class CampaignDraftDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  brandName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  body!: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(300)
  ctaUrl?: string;

  @ValidateNested()
  @Type(() => CampaignAudienceDto)
  audience!: CampaignAudienceDto;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  gymIds?: string[];

  @IsOptional()
  @IsString()
  imageBase64?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  imageMimeType?: string;
}

export class SendCampaignDto extends CampaignDraftDto {
  @Equals(true)
  confirm!: true;
}
