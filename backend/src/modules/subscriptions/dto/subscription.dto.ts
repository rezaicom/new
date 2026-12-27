import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class VerifyMarketReceiptDto {
  @ApiProperty({ example: 'parto_pro_monthly' })
  @IsString()
  @IsNotEmpty()
  sku: string;

  @ApiProperty({ example: 'bazaar_purchase_token_example_12345' })
  @IsString()
  @IsNotEmpty()
  purchaseToken: string;

  @ApiPropertyOptional({ example: 'ORD-1405-982341' })
  @IsOptional()
  @IsString()
  orderId?: string;

  @ApiProperty({ example: 'ir.partoguard.app' })
  @IsString()
  @IsNotEmpty()
  packageName: string;
}
