import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  devLoginRequestSchema,
  type DevAccountListResponse,
  type DevLoginRequest,
  type MagicLinkVerifyResponse,
} from '@repo/contracts';
import { ZodValidationPipe } from '../common/pipes';
import { Public } from './decorators';
import { DevLoginService } from './dev-login.service';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  sessionCookieOptions,
} from './session.constants';

/** Development-only quick sign-in. See DevLoginService. */
@Controller('auth/dev')
export class DevLoginController {
  constructor(private readonly devLoginService: DevLoginService) {}

  @Public()
  @Get('accounts')
  async listAccounts(): Promise<DevAccountListResponse> {
    return { data: await this.devLoginService.listAccounts() };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(devLoginRequestSchema)) body: DevLoginRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<MagicLinkVerifyResponse> {
    const { sessionId, user } = await this.devLoginService.login(body.email);

    response.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...sessionCookieOptions(),
      maxAge: SESSION_TTL_SECONDS * 1000,
    });

    return { user };
  }
}
