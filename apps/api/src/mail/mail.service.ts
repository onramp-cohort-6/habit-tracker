import { Injectable, Logger } from '@nestjs/common';
import { MailpitClient } from 'mailpit-api';
import { createTransport, type Transporter } from 'nodemailer';

import { isUndeliverableEmail } from '../common/demo-email';

type SendEmailParams = {
  to: string;
  from: string;
  subject: string;
  text?: string;
  html?: string;
};

/**
 * Sends email through real SMTP (e.g. Gmail with an app password) when
 * SMTP_HOST, SMTP_USER and SMTP_PASS are all set. Outside production, the
 * local Mailpit inbox is the fallback: it is used when SMTP is not fully
 * configured, and also when an SMTP send fails (bad credentials, no network),
 * so a broken SMTP setup never silently swallows a magic link in development.
 * Mailpit is never used in production. Demo addresses (example.com) always go to
 * Mailpit, even when SMTP is on, and in production they are skipped.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly smtp: Transporter | null = null;
  private readonly mailpit: MailpitClient | null = null;
  private readonly isProduction = process.env.NODE_ENV === 'production';

  constructor() {
    const { SMTP_HOST, SMTP_USER, SMTP_PASS, MAILPIT_URL } = process.env;

    if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
      const port = Number(process.env.SMTP_PORT ?? 587);
      this.smtp = createTransport({
        host: SMTP_HOST,
        port,
        // Port 465 uses TLS from the start; 587 and 25 upgrade with STARTTLS
        secure: process.env.SMTP_SECURE
          ? process.env.SMTP_SECURE === 'true'
          : port === 465,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
      });
      this.logger.log(`SMTP transport configured for ${SMTP_HOST}`);
    } else if (SMTP_HOST) {
      this.logger.warn(
        'SMTP_HOST is set but SMTP_USER or SMTP_PASS is missing: SMTP is disabled.',
      );
    }

    if (!this.isProduction && MAILPIT_URL) {
      this.mailpit = new MailpitClient(MAILPIT_URL);
      this.logger.log(
        this.smtp
          ? `Mailpit at ${MAILPIT_URL} is the fallback if SMTP fails`
          : `Emails go to Mailpit at ${MAILPIT_URL}`,
      );
    }

    if (!this.smtp && !this.mailpit) {
      this.logger.warn(
        this.isProduction
          ? 'No email transport configured: set SMTP_HOST, SMTP_USER and SMTP_PASS.'
          : 'Neither SMTP nor MAILPIT_URL is configured. Email functionality disabled.',
      );
    }
  }

  async sendEmail(params: SendEmailParams): Promise<boolean> {
    // Demo and test addresses have no real inbox: never bother SMTP with them
    const isUndeliverable = isUndeliverableEmail(params.to);
    if (isUndeliverable && this.isProduction) {
      this.logger.warn(`Skipped an email to a demo address: ${params.subject}`);
      return true;
    }

    if (this.smtp && !(isUndeliverable && this.mailpit)) {
      try {
        await this.smtp.sendMail({
          to: params.to,
          // Most SMTP providers only accept their verified sender address
          from: process.env.SMTP_FROM || params.from,
          subject: params.subject,
          text: params.text,
          html: params.html,
        });
        this.logger.log(`Email sent via SMTP: ${params.subject}`);
        return true;
      } catch (error) {
        this.logger.error(`SMTP failed to send "${params.subject}"`, error);
        if (!this.mailpit) return false;
        this.logger.warn('Falling back to Mailpit');
      }
    }

    if (this.mailpit) {
      try {
        await this.mailpit.sendMessage({
          To: [{ Email: params.to }],
          From: { Email: params.from || 'no-reply@cadence.local' },
          Subject: params.subject,
          Text: params.text || '',
          HTML: params.html || '',
        });
        this.logger.log(`Email sent via Mailpit: ${params.subject}`);
        return true;
      } catch (error) {
        this.logger.error(`Mailpit failed to send "${params.subject}"`, error);
        return false;
      }
    }

    this.logger.error(
      `No email transport configured, cannot send "${params.subject}"`,
    );
    return false;
  }
}
