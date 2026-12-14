import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { OrganizationsService } from './organizations.service';
import { OrganizationsController } from './organizations.controller';
import { OrganizationInvitesService } from './organization-invites.service';
import { OrganizationInvitesController } from './organization-invites.controller';

@Module({
  imports: [MailModule],
  providers: [OrganizationsService, OrganizationInvitesService],
  // Order matters: Express matches routes in registration order, so
  // /organizations/invites must be registered before /organizations/:id.
  controllers: [OrganizationInvitesController, OrganizationsController],
})
export class OrganizationsModule {}
