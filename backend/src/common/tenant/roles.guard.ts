import {
  SetMetadata,
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { TenantContextService } from './tenant-context.service';

export const ROLES_KEY = 'parto_guard_roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContext: TenantContextService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const ctx = this.tenantContext.getContext();
    if (!ctx?.role) {
      throw new ForbiddenException('Missing authenticated role context.');
    }

    if (ctx.isSuperAdmin || requiredRoles.includes(ctx.role)) {
      return true;
    }

    throw new ForbiddenException(`Role ${ctx.role} is not permitted for this operation.`);
  }
}
