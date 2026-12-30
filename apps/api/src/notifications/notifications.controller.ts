import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  type MessageEvent,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Sse,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import type { User } from '@repo/db';
import {
  notificationListRequestSchema,
  notificationPreferencesUpdateRequestSchema,
  type NotificationListRequest,
  type NotificationListResponse,
  type NotificationPreferencesResponse,
  type NotificationPreferencesUpdateRequest,
  type NotificationResponse,
  type NotificationUnreadCountResponse,
} from '@repo/contracts';
import { CurrentUser } from '../auth/decorators';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard';
import { ZodValidationPipe } from '../common/pipes';
import { NotificationStreamService } from './notification-stream.service';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly stream: NotificationStreamService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: User,
    @Query(new ZodValidationPipe(notificationListRequestSchema))
    query: NotificationListRequest,
  ): Promise<NotificationListResponse> {
    return this.notifications.list(user, query);
  }

  @Get('unread-count')
  countUnread(
    @CurrentUser() user: User,
  ): Promise<NotificationUnreadCountResponse> {
    return this.notifications.countUnread(user);
  }

  /** Server-sent events: `notification` for news, `ready` and `ping`. */
  @Sse('stream')
  openStream(
    @CurrentUser() user: User,
    @Req() request: AuthenticatedRequest,
    @Headers('last-event-id') lastEventId?: string,
  ): Promise<Observable<MessageEvent>> {
    return this.stream.open(user, request.sessionId!, lastEventId);
  }

  @Get('preferences')
  getPreferences(
    @CurrentUser() user: User,
  ): Promise<NotificationPreferencesResponse> {
    return this.notifications.getPreferences(user);
  }

  @Put('preferences')
  setPreferences(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(notificationPreferencesUpdateRequestSchema))
    body: NotificationPreferencesUpdateRequest,
  ): Promise<NotificationPreferencesResponse> {
    return this.notifications.setPreferences(user, body);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  markAllRead(
    @CurrentUser() user: User,
  ): Promise<NotificationUnreadCountResponse> {
    return this.notifications.markAllRead(user);
  }

  @Patch(':id/read')
  markRead(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationResponse> {
    return this.notifications.markRead(user, id);
  }
}
