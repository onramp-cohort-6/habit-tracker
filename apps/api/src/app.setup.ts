import type { INestApplication } from '@nestjs/common';
import type { Express } from 'express';
import cookieParser from 'cookie-parser';

/**
 * HTTP setup shared by main.ts and the e2e tests
 */
export function setupApp(app: INestApplication) {
  // Behind a proxy, read the caller's address from X-Forwarded-For. Trust only
  // our own proxies: anyone can send that header.
  const http = app.getHttpAdapter().getInstance() as Express;
  http.set('trust proxy', Number(process.env.TRUSTED_PROXIES ?? 0));

  // Enable cookie parsing for session management
  app.use(cookieParser());

  // Enable CORS for frontend
  app.enableCors({
    origin: process.env.APP_URL,
    credentials: true,
  });

  // Run onModuleDestroy hooks (close Prisma + Redis) on SIGTERM/SIGINT
  app.enableShutdownHooks();
}
