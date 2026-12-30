import { createTransport } from 'nodemailer';
import { MailpitClient } from 'mailpit-api';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));
jest.mock('mailpit-api', () => ({ MailpitClient: jest.fn() }));

describe('MailService', () => {
  const originalEnv = { ...process.env };
  const sendMail = jest.fn();
  const sendMessage = jest.fn();
  const email = {
    to: 'someone@cadence-members.org',
    from: 'no-reply@cadence.local',
    subject: 'Hello',
    text: 'Hi',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, NODE_ENV: 'development' };
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMTP_FROM;
    process.env.MAILPIT_URL = 'http://localhost:8025';
    jest.mocked(createTransport).mockReturnValue({ sendMail } as never);
    jest
      .mocked(MailpitClient)
      .mockImplementation(() => ({ sendMessage }) as unknown as MailpitClient);
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('sends through Mailpit when SMTP_HOST is not set', async () => {
    await expect(new MailService().sendEmail(email)).resolves.toBe(true);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('sends through SMTP when SMTP_HOST is set, from SMTP_FROM', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_PORT = '465';
    process.env.SMTP_USER = 'user';
    process.env.SMTP_PASS = 'secret';
    process.env.SMTP_FROM = 'Cadence <sender@example.com>';

    await expect(new MailService().sendEmail(email)).resolves.toBe(true);

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'smtp.example.com', secure: true }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: email.to,
        from: 'Cadence <sender@example.com>',
      }),
    );
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('falls back to Mailpit when SMTP rejects the message in development', async () => {
    useSmtp();
    sendMail.mockRejectedValue(new Error('535 bad credentials'));

    await expect(new MailService().sendEmail(email)).resolves.toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it('uses Mailpit when SMTP_HOST is set without credentials', async () => {
    process.env.SMTP_HOST = 'smtp.gmail.com';
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;

    await expect(new MailService().sendEmail(email)).resolves.toBe(true);
    expect(createTransport).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it.each(['maya@example.com', 'maya@techcorp.example.com', 'a@limits.test'])(
    'keeps %s in Mailpit even when SMTP is on',
    async (to) => {
      useSmtp();

      await expect(new MailService().sendEmail({ ...email, to })).resolves.toBe(
        true,
      );
      expect(sendMail).not.toHaveBeenCalled();
      expect(sendMessage).toHaveBeenCalledTimes(1);
    },
  );

  it('skips demo addresses in production', async () => {
    process.env.NODE_ENV = 'production';
    useSmtp();

    await expect(
      new MailService().sendEmail({ ...email, to: 'maya@example.com' }),
    ).resolves.toBe(true);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('reports failure when SMTP rejects the message in production', async () => {
    process.env.NODE_ENV = 'production';
    useSmtp();
    sendMail.mockRejectedValue(new Error('535 bad credentials'));

    await expect(new MailService().sendEmail(email)).resolves.toBe(false);
    expect(MailpitClient).not.toHaveBeenCalled();
  });

  it('never uses Mailpit in production', async () => {
    process.env.NODE_ENV = 'production';

    await expect(new MailService().sendEmail(email)).resolves.toBe(false);
    expect(MailpitClient).not.toHaveBeenCalled();
  });

  function useSmtp() {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_USER = 'user';
    process.env.SMTP_PASS = 'secret';
  }
});
