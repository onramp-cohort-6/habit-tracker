import { Injectable, Logger } from '@nestjs/common';
import { MailpitClient } from 'mailpit-api';
import { createTransport, type Transporter } from 'nodemailer';

type SendEmailParams = {
  to: string;
  from: string;
  subject: string;
  text?: string;
  html?: string;
};

/**
 * Sends email through real SMTP when SMTP_HOST is set (e.g. a Gmail app
 * password or Resend), otherwise through the local Mailpit inbox in
 * development. Mailpit is never used in production.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly smtp: Transporter | null = null;
  private readonly mailpit: MailpitClient | null = null;
  private readonly isProduction = process.env.NODE_ENV === 'production';

  constructor() {
    if (process.env.SMTP_HOST) {
      const port = Number(process.env.SMTP_PORT ?? 587);
      this.smtp = createTransport({
        host: process.env.SMTP_HOST,
        port,
        // Port 465 uses TLS from the start; 587 and 25 upgrade with STARTTLS
        secure: process.env.SMTP_SECURE
          ? process.env.SMTP_SECURE === 'true'
          : port === 465,
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
      });
      this.logger.log(`SMTP transport configured for ${process.env.SMTP_HOST}`);
    } else if (!this.isProduction && process.env.MAILPIT_URL) {
      this.mailpit = new MailpitClient(process.env.MAILPIT_URL);
      this.logger.log(
        `No SMTP_HOST set: emails go to Mailpit at ${process.env.MAILPIT_URL}`,
      );
    } else if (this.isProduction) {
      this.logger.warn('No email transport configured: set SMTP_HOST.');
    } else {
      this.logger.warn(
        'Neither SMTP_HOST nor MAILPIT_URL is set. Email functionality disabled.',
      );
    }
  }

  async sendEmail(params: SendEmailParams): Promise<boolean> {
    try {
      if (this.smtp) {
        await this.smtp.sendMail({
          to: params.to,
          // Most SMTP providers only accept their verified sender address
          from: process.env.SMTP_FROM || params.from,
          subject: params.subject,
          text: params.text,
          html: params.html,
        });
      } else if (this.mailpit) {
        await this.mailpit.sendMessage({
          To: [{ Email: params.to }],
          From: { Email: params.from || 'no-reply@cadence.local' },
          Subject: params.subject,
          Text: params.text || '',
          HTML: params.html || '',
        });
      } else {
        this.logger.error(
          `No email transport configured, cannot send "${params.subject}"`,
        );
        return false;
      }

      this.logger.log(`Email sent: ${params.subject}`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to send "${params.subject}"`, error);
      return false;
    }
  }
}
