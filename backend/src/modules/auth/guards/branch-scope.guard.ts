import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth.types';

/**
 * Enforces Branch-Scoped Access Control (Module K-04, Orig #52).
 * Rejects access if the request targets a `branchId` outside the employee's assigned branches.
 */
@Injectable()
export class BranchScopeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      params?: Record<string, string>;
      query?: Record<string, string>;
      body?: Record<string, unknown>;
    }>();

    const user = req.user;
    if (!user || user.allBranches) {
      return true;
    }

    const targetBranchId =
      req.params?.branchId ??
      req.query?.branchId ??
      (typeof req.body?.branchId === 'string' ? req.body.branchId : undefined);

    if (targetBranchId && !user.branchIds.includes(targetBranchId)) {
      throw new ForbiddenException('You do not have access to the requested branch.');
    }

    return true;
  }
}
