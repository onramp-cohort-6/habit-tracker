import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  pushDeviceCreateRequestSchema,
  type PushDeviceCreateRequest,
  type PushDeviceResponse,
  type PushPublicKeyResponse,
} from '@repo/contracts';
import { CurrentUser } from '../auth/decorators';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard';
import { ZodValidationPipe } from '../common/pipes';
import { PushDevicesService } from './push-devices.service';

@Controller('push')
export class PushController {
  constructor(private readonly devices: PushDevicesService) {}

  @Get('public-key')
  getPublicKey(): PushPublicKeyResponse {
    return this.devices.getPublicKey();
  }

  @Post('devices')
  add(
    @CurrentUser() user: User,
    @Req() request: AuthenticatedRequest,
    @Body(new ZodValidationPipe(pushDeviceCreateRequestSchema))
    body: PushDeviceCreateRequest,
  ): Promise<PushDeviceResponse> {
    return this.devices.add(user.id, request.sessionId!, body);
  }

  @Delete('devices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.devices.remove(user.id, id);
  }
}
