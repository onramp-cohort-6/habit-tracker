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
  Ip,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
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
  emailAddressRequestSchema,
  emailConfirmRequestSchema,
  loginRequestSchema,
  magicLinkRequestSchema,
  magicLinkVerifyRequestSchema,
  passwordChangeRequestSchema,
  passwordResetRequestSchema,
  registerOrganizationRequestSchema,
  registerRequestSchema,
  type AccountSettingsUpdateRequest,
  type AuthSuccessResponse,
  type EmailAddressRequest,
  type EmailConfirmRequest,
  type LoginRequest,
  type LogoutResponse,
  type MagicLinkRequest,
  type MagicLinkResponse,
  type MagicLinkVerifyRequest,
  type MagicLinkVerifyResponse,
  type PasswordChangeRequest,
  type PasswordResetRequest,
  type RegisterOrganizationRequest,
  type RegisterRequest,
  type RegisterResponse,
  type SignInResponse,
  type UserResponse,
} from '@repo/contracts';
import type { User } from '@repo/db';
import { ZodValidationPipe } from '../common/pipes';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly registrationService: RegistrationService,
    private readonly passwordService: PasswordService,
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

    this.setSessionCookie(response, sessionId);
    return { user };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) body: LoginRequest,
    @Ip() network: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SignInResponse> {
    const { sessionId, user } = await this.passwordService.login(body, network);
    this.setSessionCookie(response, sessionId);
    return { user };
  }

  @Public()
  @Post('email/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmEmail(
    @Body(new ZodValidationPipe(emailConfirmRequestSchema))
    body: EmailConfirmRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SignInResponse> {
    const { sessionId, user } = await this.passwordService.confirmEmail(
      body.token,
    );
    this.setSessionCookie(response, sessionId);
    return { user };
  }

  @Public()
  @Post('email/resend')
  @HttpCode(HttpStatus.OK)
  resendConfirmEmail(
    @Body(new ZodValidationPipe(emailAddressRequestSchema))
    body: EmailAddressRequest,
  ): Promise<AuthSuccessResponse> {
    return this.passwordService.resendConfirmEmail(body.email);
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  forgotPassword(
    @Body(new ZodValidationPipe(emailAddressRequestSchema))
    body: EmailAddressRequest,
  ): Promise<AuthSuccessResponse> {
    return this.passwordService.forgotPassword(body.email);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  resetPassword(
    @Body(new ZodValidationPipe(passwordResetRequestSchema))
    body: PasswordResetRequest,
  ): Promise<AuthSuccessResponse> {
    return this.passwordService.resetPassword(body);
  }

  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  changePassword(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(passwordChangeRequestSchema))
    body: PasswordChangeRequest,
    @Req() request: AuthenticatedRequest,
    @Ip() network: string,
  ): Promise<AuthSuccessResponse> {
    return this.passwordService.changePassword(
      user,
      body,
      request.sessionId,
      network,
    );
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

  private setSessionCookie(response: Response, sessionId: string): void {
    response.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...sessionCookieOptions(),
      maxAge: SESSION_TTL_SECONDS * 1000,
    });
  }
}
