import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  Min,
} from 'class-validator';

export class PutMemberTrainingStateDto {
  @IsInt()
  @Min(1)
  version!: number;

  @IsNumber()
  @Min(0)
  updatedAt!: number;

  @IsObject()
  dayOverrides!: Record<string, unknown>;

  @IsObject()
  setEfforts!: Record<string, unknown>;

  @IsObject()
  progressionByExerciseId!: Record<string, unknown>;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  freezeWeeksBanked!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  prefs?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Per-day notes and activity/recovery journal' })
  @IsOptional()
  @IsObject()
  dayJournal?: Record<string, unknown>;
}