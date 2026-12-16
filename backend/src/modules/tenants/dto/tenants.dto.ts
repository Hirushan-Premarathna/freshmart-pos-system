import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

export class RegisterTenantDto {
  @ApiProperty({ example: 'green-valley-mart', description: 'Unique lowercase URL slug' })
  @IsString()
  @Length(3, 80)
  @Matches(/^[a-z0-9-]+$/, { message: 'Slug may only contain lowercase letters, numbers, and hyphens.' })
  slug!: string;

  @ApiProperty({ example: 'Green Valley Supermarket' })
  @IsString()
  @Length(2, 160)
  businessName!: string;

  @ApiPropertyOptional({ enum: ['grocery', 'minimart', 'retail', 'pharmacy', 'bakery'], default: 'grocery' })
  @IsOptional()
  @IsEnum(['grocery', 'minimart', 'retail', 'pharmacy', 'bakery'])
  template?: 'grocery' | 'minimart' | 'retail' | 'pharmacy' | 'bakery';

  @ApiPropertyOptional({ example: 'LKR', default: 'LKR' })
  @IsOptional()
  @IsString()
  @Length(3, 10)
  currencyCode?: string;

  @ApiPropertyOptional({ example: 'Rs.', default: 'Rs.' })
  @IsOptional()
  @IsString()
  @Length(1, 12)
  currencySymbol?: string;

  @ApiPropertyOptional({ example: 'Asia/Colombo', default: 'Asia/Colombo' })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiProperty({ example: 'Hirushan Premarathna' })
  @IsString()
  @Length(2, 120)
  ownerName!: string;

  @ApiProperty({ example: 'owner' })
  @IsString()
  @Length(3, 64)
  @Matches(/^[a-z0-9._-]+$/i)
  ownerUsername!: string;

  @ApiProperty({ example: 'owner@greenvalley.lk' })
  @IsEmail()
  ownerEmail!: string;

  @ApiProperty({ example: 'StrongPass@2026' })
  @IsString()
  @MinLength(8)
  ownerPassword!: string;

  @ApiProperty({ example: '1111', description: 'Owner quick PIN (4-6 digits)' })
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'PIN must be 4 to 6 digits.' })
  ownerPin!: string;

  @ApiPropertyOptional({ example: 'Main Branch' })
  @IsOptional()
  @IsString()
  @Length(2, 120)
  mainBranchName?: string;
}

export class CreateBranchDto {
  @ApiProperty({ example: 'BR2' })
  @IsString()
  @Length(2, 24)
  code!: string;

  @ApiProperty({ example: 'Kandy City Branch' })
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ enum: ['inherit', 'allow', 'block'], default: 'inherit' })
  @IsOptional()
  @IsEnum(['inherit', 'allow', 'block'])
  negativeStockPolicy?: 'inherit' | 'allow' | 'block';
}

export class CreateCounterDto {
  @ApiProperty({ example: 'C2' })
  @IsString()
  @Length(1, 24)
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Express Lane 2' })
  @IsString()
  @Length(2, 100)
  name!: string;

  @ApiPropertyOptional({ enum: ['80mm', '58mm'], default: '80mm' })
  @IsOptional()
  @IsEnum(['80mm', '58mm'])
  printerWidth?: '80mm' | '58mm';
}
