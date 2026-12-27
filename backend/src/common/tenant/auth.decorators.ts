import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { TenantRequestContext } from './tenant-context.service';

export const IS_PUBLIC_KEY = 'parto_guard_is_public';
export const REQUIRED_SCOPES_KEY = 'parto_guard_required_scopes';

/** Marks a controller route as accessible without JWT or API Key authentication. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Declares API Key scopes required when authenticating via `x-api-key`. */
export const RequiredScopes = (...scopes: string[]) =>
  SetMetadata(REQUIRED_SCOPES_KEY, scopes);

/** Extracts the authenticated request context attached by UnifiedAuthGuard. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): TenantRequestContext => {
    const req = ctx.switchToHttp().getRequest();
    return req.partoAuth as TenantRequestContext;
  },
);
