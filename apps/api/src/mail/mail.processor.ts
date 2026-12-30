import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { MailService } from './mail.service';
import { MAIL_QUEUE, MAIL_JOBS } from './mail.constants';

interface SendMagicLinkJobData {
  email: string;
  magicLink: string;
  userName?: string;
}

export interface SendInviteJobData {
  email: string;
  inviteUrl: string;
  organizationName: string;
  inviterName: string;
  role: 'MEMBER' | 'COACH';
}

/** A confirm-email or reset-password link. */
export interface SendAccountLinkJobData {
  email: string;
  userName: string;
  url: string;
}

export interface SendNotificationJobData {
  email: string;
  userName: string;
  title: string;
  body: string;
  url: string;
  settingsUrl: string;
}

// Add more job payloads to this union as you add jobs
type MailJobData =
  | SendMagicLinkJobData
  | SendInviteJobData
  | SendAccountLinkJobData
  | SendNotificationJobData;

@Processor(MAIL_QUEUE)
export class MailProcessor extends WorkerHost {
  private readonly logger = new Logger(MailProcessor.name);

  constructor(private readonly mailService: MailService) {
    super();
  }

  async process(job: Job<MailJobData>): Promise<void> {
    this.logger.log(`Processing job ${job.id} of type ${job.name}`);

    switch (job.name) {
      case MAIL_JOBS.SEND_MAGIC_LINK:
        await this.handleSendMagicLink(job.data as SendMagicLinkJobData);
        break;
      case MAIL_JOBS.SEND_INVITE:
        await this.handleSendInvite(job.data as SendInviteJobData);
        break;
      case MAIL_JOBS.SEND_CONFIRM_EMAIL:
        await this.sendAccountLink(
          job.data as SendAccountLinkJobData,
          'Confirm your email for Cadence',
          'Confirm your email to finish creating your Cadence account:',
          'This link works once, for 24 hours.\n\nIf you did not create this account, do not open the link. Ignore this email and the account stays closed.',
        );
        break;
      case MAIL_JOBS.SEND_PASSWORD_RESET:
        await this.sendAccountLink(
          job.data as SendAccountLinkJobData,
          'Choose a new Cadence password',
          'Choose a new password with this link:',
          'This link works once, for 30 minutes. A new password signs you out on every device.\n\nIf you did not ask for this, ignore this email. Your password stays the same.',
        );
        break;
      case MAIL_JOBS.SEND_NOTIFICATION:
        await this.handleSendNotification(job.data as SendNotificationJobData);
        break;
      default:
        this.logger.warn(`Unknown job type: ${job.name}`);
    }
  }

  private async handleSendMagicLink(data: SendMagicLinkJobData): Promise<void> {
    const { email, magicLink, userName } = data;

    const greeting = userName ? `Hello ${userName},` : 'Hello,';
    const text = `${greeting}\n\nClick the link below to sign in to Cadence:\n\n${magicLink}\n\nThis link will expire in 15 minutes.\n\nIf you didn't request this link, you can safely ignore this email.`;

    const success = await this.mailService.sendEmail({
      to: email,
      from: 'no-reply@cadence.local',
      subject: 'Your Cadence sign-in link',
      text,
    });

    if (success) {
      this.logger.log(`Magic link email sent successfully to ${email}`);
    } else {
      this.logger.error(`Failed to send magic link email to ${email}`);
      throw new Error(`Failed to send email to ${email}`);
    }
  }

  private async sendAccountLink(
    { email, userName, url }: SendAccountLinkJobData,
    subject: string,
    intro: string,
    note: string,
  ): Promise<void> {
    const success = await this.mailService.sendEmail({
      to: email,
      from: 'no-reply@cadence.local',
      subject,
      text: `Hello ${userName},\n\n${intro}\n\n${url}\n\n${note}`,
    });

    if (!success) {
      // Never log the link: it is the credential
      throw new Error(`Failed to send "${subject}"`);
    }
  }

  private async handleSendNotification(
    data: SendNotificationJobData,
  ): Promise<void> {
    const success = await this.mailService.sendEmail({
      to: data.email,
      from: 'no-reply@cadence.local',
      subject: data.title,
      text: `Hello ${data.userName},\n\n${data.body}\n\n${data.url}\n\nChoose which emails you get: ${data.settingsUrl}`,
    });

    if (!success) {
      throw new Error('Failed to send a notification email');
    }
  }

  private async handleSendInvite(data: SendInviteJobData): Promise<void> {
    const { email, inviteUrl, organizationName, inviterName, role } = data;
    const roleLabel = role === 'COACH' ? 'a coach' : 'a member';

    const text = `Hello,\n\n${inviterName} invited you to join ${organizationName} on Cadence as ${roleLabel}.\n\nCreate your account with this link:\n\n${inviteUrl}\n\nThis invite expires in 7 days.\n\nIf you weren't expecting this invite, you can safely ignore this email.`;

    const success = await this.mailService.sendEmail({
      to: email,
      from: 'no-reply@cadence.local',
      subject: `You're invited to join ${organizationName} on Cadence`,
      text,
    });

    if (!success) {
      // Never log the invite URL: it is the credential
      throw new Error(`Failed to send invite email to ${email}`);
    }
    this.logger.log(`Invite email sent to ${email}`);
  }
}
