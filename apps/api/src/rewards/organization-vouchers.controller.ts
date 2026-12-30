import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  organizationVoucherRequestListRequestSchema,
  voucherCreateRequestSchema,
  voucherSettingsSchema,
  voucherUpdateRequestSchema,
  type OrganizationVoucherListResponse,
  type OrganizationVoucherRequestListRequest,
  type OrganizationVoucherRequestListResponse,
  type OrganizationVoucherRequestResponse,
  type OrganizationVoucherResponse,
  type VoucherCreateRequest,
  type VoucherSettings,
  type VoucherUpdateRequest,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { OrganizationVouchersService } from './organization-vouchers.service';

@Controller('organization')
@Roles('ORG_ADMIN')
export class OrganizationVouchersController {
  constructor(private readonly vouchers: OrganizationVouchersService) {}

  @Get('vouchers')
  async list(
    @CurrentUser() admin: User,
  ): Promise<OrganizationVoucherListResponse> {
    return this.vouchers.list(admin);
  }

  @Post('vouchers')
  async create(
    @CurrentUser() admin: User,
    @Body(new ZodValidationPipe(voucherCreateRequestSchema))
    body: VoucherCreateRequest,
  ): Promise<OrganizationVoucherResponse> {
    return this.vouchers.create(admin, body);
  }

  @Patch('vouchers/:id')
  async update(
    @CurrentUser() admin: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(voucherUpdateRequestSchema))
    body: VoucherUpdateRequest,
  ): Promise<OrganizationVoucherResponse> {
    return this.vouchers.update(admin, id, body);
  }

  @Put('voucher-settings')
  async setSettings(
    @CurrentUser() admin: User,
    @Body(new ZodValidationPipe(voucherSettingsSchema)) body: VoucherSettings,
  ): Promise<VoucherSettings> {
    return this.vouchers.setSettings(admin, body);
  }

  @Get('voucher-requests')
  async listRequests(
    @CurrentUser() admin: User,
    @Query(new ZodValidationPipe(organizationVoucherRequestListRequestSchema))
    query: OrganizationVoucherRequestListRequest,
  ): Promise<OrganizationVoucherRequestListResponse> {
    return this.vouchers.listRequests(admin, query);
  }

  @Post('voucher-requests/:id/approve')
  @HttpCode(200)
  async approve(
    @CurrentUser() admin: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationVoucherRequestResponse> {
    return this.vouchers.approve(admin, id);
  }

  @Post('voucher-requests/:id/decline')
  @HttpCode(200)
  async decline(
    @CurrentUser() admin: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationVoucherRequestResponse> {
    return this.vouchers.decline(admin, id);
  }
}
