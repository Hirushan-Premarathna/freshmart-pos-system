import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthenticatedUser, JwtAccessPayload } from './auth.types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        config.get<string>('JWT_ACCESS_SECRET') ??
        'dev_insecure_access_secret_replace_in_production_64_chars_minimum',
    });
  }

  validate(payload: JwtAccessPayload): AuthenticatedUser {
    if (payload.type !== 'access' || !payload.sub || !payload.tid) {
      throw new UnauthorizedException('Invalid access token.');
    }
    return {
      userId: payload.sub,
      tenantId: payload.tid,
      sessionId: payload.sid,
      deviceId: payload.did,
      username: payload.username,
      name: payload.name,
      roleCode: payload.role,
      permissions: payload.permissions,
      allBranches: payload.allBranches,
      branchIds: payload.branchIds,
    };
  }
}
