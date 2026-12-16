import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, Length, Matches, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'freshmart-demo', description: 'Unique tenant business slug' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9-]+$/, { message: 'Tenant slug may only contain lowercase letters, numbers, and hyphens.' })
  tenantSlug!: string;

  @ApiProperty({ example: 'owner', description: 'Username or email address' })
  @IsString()
  @IsNotEmpty()
  identifier!: string;

  @ApiProperty({ example: 'FreshMart@2026' })
  @IsString()
  @MinLength(6)
  password!: string;

  @ApiPropertyOptional({ description: 'Optional registered POS device UUID' })
  @IsOptional()
  @IsUUID()
  deviceId?: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class RegisterDeviceDto {
  @ApiProperty({ description: 'Branch UUID where this terminal operates' })
  @IsUUID()
  branchId!: string;

  @ApiProperty({ description: 'Counter UUID linked to this terminal' })
  @IsUUID()
  counterId!: string;

  @ApiProperty({ example: 'POS-TERM-01' })
  @IsString()
  @Length(2, 32)
  deviceCode!: string;

  @ApiProperty({ example: 'Front Counter 1 Touch Terminal' })
  @IsString()
  @Length(2, 120)
  deviceName!: string;

  @ApiPropertyOptional({ example: '2.0.0' })
  @IsOptional()
  @IsString()
  appVersion?: string;
}

export class PinSwitchDto {
  @ApiProperty({ description: 'Target staff user UUID or username' })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({ example: '4444', description: '4 to 6 digit staff PIN' })
  @IsString()
  @Length(4, 8)
  pin!: string;

  @ApiProperty({ description: 'Branch UUID where switch is occurring' })
  @IsUUID()
  branchId!: string;

  @ApiPropertyOptional({ description: 'Registered POS device UUID' })
  @IsOptional()
  @IsUUID()
  deviceId?: string;
}
