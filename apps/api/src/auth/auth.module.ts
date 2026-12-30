import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import Redis from 'ioredis';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { RegistrationService } from './registration.service';
import { AuthController } from './auth.controller';
import { DevLoginController } from './dev-login.controller';
import { DevLoginService } from './dev-login.service';
import { AuthGuard } from './guards/auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { SessionService } from './session.service';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [MailModule],
  providers: [
    AuthService,
    AuthRateLimitService,
    PasswordService,
    RegistrationService,
    DevLoginService,
    SessionService,
    {
      provide: 'REDIS_CLIENT',
      useFactory: () => {
        return new Redis(process.env.REDIS_URL);
      },
    },
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
  controllers: [AuthController, DevLoginController],
  exports: [AuthService, SessionService, 'REDIS_CLIENT'],
})
export class AuthModule {}
