import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { UsersService } from './users.service';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';

@ApiTags('Users')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiQuery({ name: 'role', enum: UserRole, required: false })
  @ApiOperation({ summary: 'List users in the current tenant' })
  list(@Query('role') role?: UserRole) {
    return this.usersService.list(role);
  }

  @Post()
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Create a user (enforces max_guards license limit for GUARD role)' })
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Update a tenant user profile, role, or active status' })
  update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Soft-delete a tenant user' })
  remove(@Param('id') id: string) {
    return this.usersService.softDelete(id);
  }
}
