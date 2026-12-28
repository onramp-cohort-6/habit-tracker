import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Res,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { RegistrationService } from './registration.service';
import { CurrentUser, Public } from './decorators';
import type { AuthenticatedRequest } from './guards/auth.guard';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  sessionCookieOptions,
} from './session.constants';
import {
  accountSettingsUpdateRequestSchema,
  magicLinkRequestSchema,
  magicLinkVerifyRequestSchema,
  registerOrganizationRequestSchema,
  registerRequestSchema,
  type AccountSettingsUpdateRequest,
  type LogoutResponse,
  type MagicLinkRequest,
  type MagicLinkResponse,
  type MagicLinkVerifyRequest,
  type MagicLinkVerifyResponse,
  type RegisterOrganizationRequest,
  type RegisterRequest,
  type RegisterResponse,
  type UserResponse,
} from '@repo/contracts';
import type { User } from '@repo/db';
import { ZodValidationPipe } from '../common/pipes';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly registrationService: RegistrationService,
  ) {}

  @Public()
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest,
  ): Promise<RegisterResponse> {
    return this.registrationService.register(body);
  }

  @Public()
  @Post('register-organization')
  async registerOrganization(
    @Body(new ZodValidationPipe(registerOrganizationRequestSchema))
    body: RegisterOrganizationRequest,
  ): Promise<RegisterResponse> {
    return this.registrationService.registerOrganization(body);
  }

  @Public()
  @Post('magic-link')
  @HttpCode(HttpStatus.OK)
  async requestMagicLink(
    @Body(new ZodValidationPipe(magicLinkRequestSchema)) body: MagicLinkRequest,
  ): Promise<MagicLinkResponse> {
    return this.authService.requestMagicLink(body.email);
  }

  @Public()
  @Post('magic-link/verify')
  @HttpCode(HttpStatus.OK)
  async verifyMagicLink(
    @Body(new ZodValidationPipe(magicLinkVerifyRequestSchema))
    body: MagicLinkVerifyRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<MagicLinkVerifyResponse> {
    const { sessionId, user } = await this.authService.verifyMagicLink(
      body.token,
    );

    // Set session cookie
    response.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...sessionCookieOptions(),
      maxAge: SESSION_TTL_SECONDS * 1000,
    });

    return { user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutResponse> {
    const sessionId = request.sessionId;

    if (sessionId) {
      await this.authService.logout(sessionId);
    }

    // Clear session cookie
    response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions());

    return { success: true };
  }

  @Get('me')
  getCurrentUser(@CurrentUser() user: User): Promise<UserResponse> {
    return this.authService.getCurrentUser(user);
  }

  @Patch('me')
  updateSettings(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(accountSettingsUpdateRequestSchema))
    body: AccountSettingsUpdateRequest,
  ): Promise<UserResponse> {
    return this.authService.updateSettings(user, body);
  }
}
