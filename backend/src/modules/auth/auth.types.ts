import type { RolePermissions } from '../../common/rbac.constants';

export interface AuthenticatedUser {
  userId: string;
  tenantId: string;
  sessionId: string;
  deviceId?: string;
  username: string;
  name: string;
  roleCode: string;
  permissions: RolePermissions;
  allBranches: boolean;
  branchIds: string[];
}

export interface JwtAccessPayload {
  sub: string;
  tid: string;
  sid: string;
  did?: string;
  username: string;
  name: string;
  role: string;
  permissions: RolePermissions;
  allBranches: boolean;
  branchIds: string[];
  type: 'access';
}

export interface JwtRefreshPayload {
  sub: string;
  tid: string;
  sid: string;
  did?: string;
  jti: string;
  type: 'refresh';
}
