'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Check, Copy, Loader2, UserPlus } from 'lucide-react';
import {
  organizationInviteCreateRequestSchema,
  type OrganizationInviteCreateRequest,
  type OrganizationInviteStatus,
} from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import { useOrganizationInvites } from '@/hooks/use-organization-invites';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

const STATUS_STYLES: Record<OrganizationInviteStatus, string> = {
  PENDING: 'bg-primary-100 text-primary-base',
  ACCEPTED: 'bg-gray-200 text-gray-700',
  EXPIRED: 'bg-error-light text-error',
};

const formatDate = (value: string | Date) =>
  new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Invite link copied');
    } catch {
      toast.error('Could not copy. Select the link and copy it manually.');
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-primary-200 bg-primary-100 p-4">
      <p className="text-sm font-semibold text-gray-900">
        Invite link ready. Copy it now: for security it is only shown once.
      </p>
      <div className="flex gap-2">
        <Input
          readOnly
          value={url}
          aria-label="Invite link"
          className="bg-white"
        />
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? (
            <Check className="h-4 w-4" aria-hidden />
          ) : (
            <Copy className="h-4 w-4" aria-hidden />
          )}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </div>
    </div>
  );
}

function CreateInviteForm({ canInviteCoaches }: { canInviteCoaches: boolean }) {
  const { createInvite } = useOrganizationInvites();
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OrganizationInviteCreateRequest>({
    resolver: zodResolver(organizationInviteCreateRequestSchema),
    // email '' (not undefined) so reset() clears the input
    defaultValues: { email: '', targetRole: 'MEMBER' },
  });

  const onSubmit = async (data: OrganizationInviteCreateRequest) => {
    try {
      const { inviteUrl } = await createInvite(data);
      setLastInviteUrl(inviteUrl);
      toast.success(
        data.email ? `Invite emailed to ${data.email}` : 'Invite link created',
      );
      reset({ email: '', targetRole: data.targetRole });
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not create the invite. Please try again.',
      );
    }
  };

  return (
    <Card className="border-gray-300 bg-white shadow-sm">
      <CardHeader>
        <CardTitle className="text-lg font-semibold text-gray-900">
          Invite someone
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="grid gap-4 sm:grid-cols-[1fr_180px_auto] sm:items-end"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="invite-email">
              Email{' '}
              <span className="font-normal text-gray-600">(optional)</span>
            </Label>
            <Input
              id="invite-email"
              type="email"
              placeholder="Leave empty to just get a link"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'invite-email-error' : undefined}
              {...register('email', {
                setValueAs: (value: string) => value.trim() || undefined,
              })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="invite-role">Role</Label>
            <Controller
              control={control}
              name="targetRole"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={!canInviteCoaches}
                >
                  <SelectTrigger id="invite-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MEMBER">Member</SelectItem>
                    <SelectItem value="COACH">Coach</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <UserPlus className="h-4 w-4" aria-hidden />
            )}
            Create invite
          </Button>
        </form>
        {errors.email && (
          <p id="invite-email-error" className="text-sm text-error">
            {errors.email.message}
          </p>
        )}
        {!canInviteCoaches && (
          <p className="text-sm text-gray-600">
            Coaches can invite members. Ask your organisation admin to invite
            another coach.
          </p>
        )}
        {lastInviteUrl && <CopyLink url={lastInviteUrl} />}
      </CardContent>
    </Card>
  );
}

function InviteList() {
  const { invites, isLoading, error } = useOrganizationInvites();

  if (isLoading) {
    return <Skeleton className="h-40 rounded-xl" />;
  }
  if (error) {
    return (
      <p className="text-sm text-error">
        Could not load invites. Refresh the page to try again.
      </p>
    );
  }
  if (!invites?.length) {
    return (
      <p className="py-8 text-center text-sm text-gray-600">
        No invites yet. Invites you create will appear here.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Email</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Created</TableHead>
          <TableHead>Expires</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invites.map((invite) => (
          <TableRow key={invite.id}>
            <TableCell className="font-medium text-gray-900">
              {invite.email ?? <span className="text-gray-600">Link only</span>}
            </TableCell>
            <TableCell className="capitalize">
              {invite.targetRole.toLowerCase()}
            </TableCell>
            <TableCell>
              <span
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-semibold capitalize',
                  STATUS_STYLES[invite.status],
                )}
              >
                {invite.status.toLowerCase()}
              </span>
            </TableCell>
            <TableCell className="tabular-nums">
              {formatDate(invite.createdAt)}
            </TableCell>
            <TableCell className="tabular-nums">
              {invite.status === 'ACCEPTED' && invite.acceptedAt
                ? `Accepted ${formatDate(invite.acceptedAt)}`
                : formatDate(invite.expiresAt)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function TeamInvitesPage() {
  const { user } = useUser();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Team Invites</h1>
        <p className="mt-1 text-sm text-gray-600">
          Invite people to {user?.organization?.name ?? 'your organisation'}.
          Links expire after 7 days and work once.
        </p>
      </div>

      <CreateInviteForm canInviteCoaches={user?.role === 'ORG_ADMIN'} />

      <Card className="border-gray-300 bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-semibold text-gray-900">
            Invites
          </CardTitle>
        </CardHeader>
        <CardContent>
          <InviteList />
        </CardContent>
      </Card>
    </div>
  );
}
