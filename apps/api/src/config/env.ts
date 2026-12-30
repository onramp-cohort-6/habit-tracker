import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    APP_URL: z.url(),
    MAILPIT_URL: z.url().optional(),
    // Real email delivery (optional). When SMTP_HOST is unset, development
    // emails go to Mailpit instead.
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
    SMTP_SECURE: z.enum(['true', 'false']).optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    SMTP_FROM: z.string().optional(),
    // Phone notifications (optional). Without keys the feature is hidden.
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().optional(),
    // Development-only quick sign-in for seeded demo accounts (never in production)
    DEV_LOGIN_ENABLED: z.enum(['true', 'false']).default('false'),
    AI_PROVIDER: z.enum(['stub', 'ollama']).default('stub'),
    OLLAMA_BASE_URL: z
      .url()
      .regex(/^https?:\/\//)
      .default('http://localhost:11434'),
    OLLAMA_MODEL: z.string().min(1).default('qwen3.5:4b'),
    OLLAMA_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .positive()
      .max(600_000)
      .default(60_000),
    // How many proxies stand in front of the API, so limits see the real network
    TRUSTED_PROXIES: z.coerce.number().int().min(0).max(10).default(0),
  })
  .superRefine((env, context) => {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
    const vapid = [VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT];
    if (vapid.some(Boolean) && !vapid.every(Boolean)) {
      context.addIssue({
        code: 'custom',
        path: ['VAPID_PUBLIC_KEY'],
        message: 'Set all three VAPID settings, or none',
      });
    }
    if (VAPID_SUBJECT && !/^(mailto:|https:\/\/)/.test(VAPID_SUBJECT)) {
      context.addIssue({
        code: 'custom',
        path: ['VAPID_SUBJECT'],
        message: 'Must start with mailto: or https://',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    // Without email nobody can confirm an account or reset a password
    for (const name of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'] as const) {
      if (!env[name]) {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'Required in production, to send sign-in emails',
        });
      }
    }
  });

/**
 * Fails fast at startup when the environment is misconfigured, instead of
 * surfacing later as a confusing database or Redis connection error.
 */
export function validateEnv(config: Record<string, unknown>) {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(result.error)}\n\nDid you copy apps/api/.env.example to apps/api/.env?`,
    );
  }

  return { ...config, ...result.data };
}
