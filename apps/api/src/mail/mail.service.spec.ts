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
    to: 'someone@example.com',
    from: 'no-reply@cadence.local',
    subject: 'Hello',
    text: 'Hi',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, NODE_ENV: 'development' };
    delete process.env.SMTP_HOST;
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

  it('reports failure when SMTP rejects the message', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    sendMail.mockRejectedValue(new Error('auth failed'));

    await expect(new MailService().sendEmail(email)).resolves.toBe(false);
  });

  it('never uses Mailpit in production', async () => {
    process.env.NODE_ENV = 'production';

    await expect(new MailService().sendEmail(email)).resolves.toBe(false);
    expect(MailpitClient).not.toHaveBeenCalled();
  });
});
