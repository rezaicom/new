import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { hashPassword } from '../../common/crypto/crypto.util';
import { LicenseService } from '../subscriptions/license.service';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';

const SAFE_USER_SELECT = {
  id: true,
  tenantId: true,
  role: true,
  fullName: true,
  email: true,
  phone: true,
  employeeCode: true,
  avatarUrl: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly licenseService: LicenseService,
    private readonly audit: AuditService,
  ) {}

  async list(role?: UserRole) {
    const tenantId = this.tenantContext.requireTenantId();
    const users = await this.prisma.withTenantTransaction((tx) =>
      tx.user.findMany({
        where: { tenantId, deletedAt: null, ...(role ? { role } : {}) },
        orderBy: { createdAt: 'desc' },
        select: SAFE_USER_SELECT,
      }),
    );
    return { data: users };
  }

  async create(dto: CreateUserDto) {
    if (dto.role === UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot create SUPER_ADMIN inside a tenant scope.');
    }
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone is required.');
    }

    const tenantId = this.tenantContext.requireTenantId();
    if (dto.role === UserRole.GUARD) {
      await this.licenseService.assertCanAddGuard(tenantId);
    }

    const passwordHash = await hashPassword(dto.password);

    try {
      const user = await this.prisma.withTenantTransaction((tx) =>
        tx.user.create({
          data: {
            tenantId,
            role: dto.role,
            fullName: dto.fullName,
            email: dto.email?.toLowerCase() ?? null,
            phone: dto.phone ?? null,
            employeeCode: dto.employeeCode ?? null,
            passwordHash,
          },
          select: SAFE_USER_SELECT,
        }),
      );

      await this.audit.log({
        action: 'user.created',
        resourceType: 'User',
        resourceId: user.id,
        newValues: { role: user.role, fullName: user.fullName },
      });
      return user;
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        throw new ConflictException('Email, phone, or employeeCode already exists in this tenant.');
      }
      throw err;
    }
  }

  async update(id: string, dto: UpdateUserDto) {
    if (dto.role === UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot elevate user to SUPER_ADMIN.');
    }
    const tenantId = this.tenantContext.requireTenantId();
    const passwordHash = dto.password ? await hashPassword(dto.password) : undefined;

    const existing = await this.prisma.withTenantTransaction((tx) =>
      tx.user.findFirst({ where: { id, tenantId, deletedAt: null } }),
    );
    if (!existing) throw new NotFoundException('User not found.');

    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.user.update({
        where: { id },
        data: {
          fullName: dto.fullName,
          email: dto.email?.toLowerCase(),
          phone: dto.phone,
          employeeCode: dto.employeeCode,
          role: dto.role,
          isActive: dto.isActive,
          ...(passwordHash ? { passwordHash } : {}),
        },
        select: SAFE_USER_SELECT,
      }),
    );

    await this.audit.log({
      action: 'user.updated',
      resourceType: 'User',
      resourceId: id,
      newValues: { role: updated.role, isActive: updated.isActive },
    });
    return updated;
  }

  async softDelete(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const res = await this.prisma.withTenantTransaction((tx) =>
      tx.user.updateMany({
        where: { id, tenantId, deletedAt: null },
        data: { isActive: false, deletedAt: new Date() },
      }),
    );
    if (res.count === 0) throw new NotFoundException('User not found.');

    await this.audit.log({
      action: 'user.deleted',
      resourceType: 'User',
      resourceId: id,
    });
    return { deleted: true };
  }
}
