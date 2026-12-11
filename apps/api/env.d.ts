declare namespace NodeJS {
  interface ProcessEnv {
    DATABASE_URL: string;
    REDIS_URL: string;
    APP_URL: string;
    MAILPIT_URL?: string;
    DEV_LOGIN_ENABLED?: 'true' | 'false';
  }
}
