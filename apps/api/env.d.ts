declare namespace NodeJS {
  interface ProcessEnv {
    DATABASE_URL: string;
    REDIS_URL: string;
    APP_URL: string;
    MAILPIT_URL?: string;
    SMTP_HOST?: string;
    SMTP_PORT?: string;
    SMTP_SECURE?: 'true' | 'false';
    SMTP_USER?: string;
    SMTP_PASS?: string;
    SMTP_FROM?: string;
    VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_KEY?: string;
    VAPID_SUBJECT?: string;
    DEV_LOGIN_ENABLED?: 'true' | 'false';
    TRUSTED_PROXIES?: string;
    AI_PROVIDER?: 'stub' | 'ollama';
    OLLAMA_BASE_URL?: string;
    OLLAMA_MODEL?: string;
    OLLAMA_TIMEOUT_MS?: string;
  }
}
