import { IsString, MinLength } from 'class-validator';

export class AthraPlanVerifyDto {
  @IsString()
  @MinLength(8)
  razorpayOrderId!: string;

  @IsString()
  @MinLength(8)
  razorpayPaymentId!: string;

  @IsString()
  @MinLength(8)
  razorpaySignature!: string;
}
