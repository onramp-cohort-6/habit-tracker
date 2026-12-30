import { validateEnv } from './env';

describe('AI environment settings', () => {
  const base = {
    DATABASE_URL: 'postgresql://localhost/test',
    REDIS_URL: 'redis://localhost:6380',
    APP_URL: 'http://localhost:3000',
  };

  it('defaults to the GPU-free stub and validates the local model settings', () => {
    expect(validateEnv(base)).toMatchObject({
      AI_PROVIDER: 'stub',
      OLLAMA_BASE_URL: 'http://localhost:11434',
      OLLAMA_MODEL: 'qwen3.5:4b',
      OLLAMA_TIMEOUT_MS: 60000,
    });
    expect(
      validateEnv({
        ...base,
        AI_PROVIDER: 'ollama',
        OLLAMA_TIMEOUT_MS: '120000',
      }).OLLAMA_TIMEOUT_MS,
    ).toBe(120000);
  });

  it.each([
    { AI_PROVIDER: 'other' },
    { OLLAMA_BASE_URL: 'file:///tmp/model' },
    { OLLAMA_TIMEOUT_MS: '0' },
    { OLLAMA_TIMEOUT_MS: '600001' },
    { OLLAMA_MODEL: '' },
  ])('rejects invalid AI config %j', (invalid) => {
    expect(() => validateEnv({ ...base, ...invalid })).toThrow(
      'Invalid environment variables',
    );
  });
});

describe('production email settings', () => {
  const production = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://localhost/test',
    REDIS_URL: 'redis://localhost:6380',
    APP_URL: 'https://cadence.example.com',
  };

  it('refuses to start without SMTP and names what is missing', () => {
    expect(() => validateEnv(production)).toThrow(/SMTP_PASS/);
  });

  it('starts when SMTP is configured', () => {
    expect(() =>
      validateEnv({
        ...production,
        SMTP_HOST: 'smtp.example.com',
        SMTP_USER: 'user',
        SMTP_PASS: 'secret',
      }),
    ).not.toThrow();
  });
});
