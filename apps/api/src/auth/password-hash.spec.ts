import { hashPassword, verifyPassword } from './password-hash';
import { isCommonPassword } from './password-policy';

const PASSWORD = 'seven quiet rivers at dawn';

describe('password hashing', () => {
  it('stores a salted Argon2id hash that only the right password matches', async () => {
    const [first, second] = await Promise.all([
      hashPassword(PASSWORD),
      hashPassword(PASSWORD),
    ]);

    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(first).not.toBe(second);
    await expect(verifyPassword(PASSWORD, first)).resolves.toBe(true);
    await expect(verifyPassword(`${PASSWORD}!`, first)).resolves.toBe(false);
  });

  it('accepts the same characters typed as another Unicode sequence', async () => {
    const hash = await hashPassword('caf\u00e9 by the old harbour');

    await expect(
      verifyPassword('cafe\u0301 by the old harbour', hash),
    ).resolves.toBe(true);
  });

  it('answers false for an account without a password', async () => {
    await expect(verifyPassword(PASSWORD, undefined)).resolves.toBe(false);
  });
});

describe('isCommonPassword', () => {
  const email = 'a.very.long.name@example.com';

  it.each([
    '1qaz2wsx3edc4rfv',
    'QWERTY123456789',
    'aaaaaaaaaaaaaaa',
    'passwordpassword',
    email.toUpperCase(),
  ])('refuses %s', (password) => {
    expect(isCommonPassword(password, email)).toBe(true);
  });

  it('accepts a sentence', () => {
    expect(isCommonPassword(PASSWORD, email)).toBe(false);
  });
});
