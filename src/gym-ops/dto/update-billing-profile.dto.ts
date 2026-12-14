import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateBillingProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  legalName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  addressLine?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^[0-9A-Za-z]*$/, { message: 'gstin must be alphanumeric' })
  gstin?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  @Matches(/^[A-Z0-9-]*$/, { message: 'invoicePrefix must be uppercase alphanumeric' })
  invoicePrefix?: string | null;
}