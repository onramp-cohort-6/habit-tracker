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

// Add more job payloads to this union as you add jobs
type MailJobData = SendMagicLinkJobData | SendInviteJobData;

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
