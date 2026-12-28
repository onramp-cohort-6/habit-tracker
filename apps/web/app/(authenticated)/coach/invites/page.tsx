'use client';

import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Check, Copy, Loader2, Plus } from 'lucide-react';
import {
  organizationInviteCreateRequestSchema,
  type CoachDirectoryPerson,
  type OrganizationInviteCreateRequest,
  type OrganizationInviteStatus,
} from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import { useCoachAssignments } from '@/hooks/use-coach-assignments';
import { useOrganizationInvites } from '@/hooks/use-organization-invites';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { FIELD_INPUT_CLASS } from '@/components/forms/field-styles';

const STATUS_BADGES: Record<
  OrganizationInviteStatus,
  { label: string; className: string }
> = {
  PENDING: {
    label: 'Pending',
    className: 'bg-surface-container-low text-on-secondary-container',
  },
  ACCEPTED: {
    label: 'Joined',
    className: 'bg-health-container text-on-health-container',
  },
  EXPIRED: {
    label: 'Expired',
    className: 'bg-error-container text-on-error-container',
  },
};

const formatDate = (value: string | Date) =>
  new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

const OUTLINE_BUTTON_CLASS =
  'h-auto rounded-lg border-outline-variant px-4 py-2 text-label-lg text-on-surface hover:bg-surface-container-low';
const PRIMARY_BUTTON_CLASS =
  'h-auto rounded-lg bg-primary px-4 py-2 text-label-lg text-on-primary hover:bg-primary/90';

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
    <div className="flex flex-col gap-2 rounded-lg border border-outline-variant bg-surface p-4">
      <p className="text-label-lg text-on-surface">
        Invite link ready. Copy it now: for security it is only shown once.
      </p>
      <div className="flex gap-2">
        <Input
          readOnly
          value={url}
          aria-label="Invite link"
          className={cn(FIELD_INPUT_CLASS, 'font-mono text-mono-md')}
        />
        <Button
          type="button"
          variant="outline"
          onClick={copy}
          className={OUTLINE_BUTTON_CLASS}
        >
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

function CreateInviteDialog({
  open,
  onOpenChange,
  canInviteCoaches,
  coaches,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canInviteCoaches: boolean;
  coaches: CoachDirectoryPerson[];
}) {
  const { createInvite } = useOrganizationInvites();
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OrganizationInviteCreateRequest>({
    resolver: zodResolver(organizationInviteCreateRequestSchema),
    // email '' (not undefined) so reset() clears the input
    defaultValues: { email: '', targetRole: 'MEMBER', coachId: undefined },
  });
  const selectedRole = useWatch({ control, name: 'targetRole' });

  const close = (next: boolean) => {
    if (!next) {
      setInviteUrl(null);
      reset({ email: '', targetRole: 'MEMBER', coachId: undefined });
    }
    onOpenChange(next);
  };

  const onSubmit = async (data: OrganizationInviteCreateRequest) => {
    const payload: OrganizationInviteCreateRequest = {
      ...data,
      coachId:
        data.targetRole === 'MEMBER' && data.coachId ? data.coachId : undefined,
    };
    try {
      const created = await createInvite(payload);
      setInviteUrl(created.inviteUrl);
      toast.success(
        data.email ? `Invite emailed to ${data.email}` : 'Invite link created',
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not create the invite. Please try again.',
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="gap-0 overflow-hidden rounded-xl border-outline-variant p-0 sm:max-w-md">
        <DialogHeader className="border-b border-outline-variant px-6 py-4">
          <DialogTitle className="font-headline text-headline-md text-on-surface">
            Invite Member
          </DialogTitle>
          <DialogDescription className="text-body-sm text-on-surface-variant">
            Links expire after 7 days and work once. Members keep their habits
            private by default.
          </DialogDescription>
        </DialogHeader>

        {inviteUrl ? (
          <div className="flex flex-col gap-4 p-6">
            <CopyLink url={inviteUrl} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setInviteUrl(null);
                  reset({ email: '', targetRole: 'MEMBER' });
                }}
                className={OUTLINE_BUTTON_CLASS}
              >
                Invite another
              </Button>
              <Button
                type="button"
                onClick={() => close(false)}
                className={PRIMARY_BUTTON_CLASS}
              >
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="flex flex-col gap-4 p-6"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="invite-email" className="gap-1 text-label-lg">
                Work Email
                <span className="font-normal text-on-surface-variant">
                  (optional)
                </span>
              </Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="colleague@acmecorp.com"
                className={FIELD_INPUT_CLASS}
                aria-invalid={!!errors.email}
                aria-describedby={
                  errors.email ? 'invite-email-error' : 'invite-email-hint'
                }
                {...register('email', {
                  setValueAs: (value: string) => value.trim() || undefined,
                })}
              />
              {errors.email ? (
                <p id="invite-email-error" className="text-body-sm text-error">
                  {errors.email.message}
                </p>
              ) : (
                <p
                  id="invite-email-hint"
                  className="text-body-sm text-on-surface-variant"
                >
                  Leave it empty to just get a link you can share.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="invite-role" className="text-label-lg">
                Workspace Role
              </Label>
              <Controller
                control={control}
                name="targetRole"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={!canInviteCoaches}
                  >
                    <SelectTrigger
                      id="invite-role"
                      className={cn(FIELD_INPUT_CLASS, 'w-full')}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MEMBER">
                        Member (Private by default)
                      </SelectItem>
                      <SelectItem value="COACH">
                        Coach / Program Admin
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              {!canInviteCoaches && (
                <p className="text-body-sm text-on-surface-variant">
                  Coaches can invite members. Ask your organisation admin to
                  invite another coach.
                </p>
              )}
            </div>

            {canInviteCoaches &&
              selectedRole === 'MEMBER' &&
              coaches.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="invite-coach" className="gap-1 text-label-lg">
                    Assign to Coach
                    <span className="font-normal text-on-surface-variant">
                      (optional)
                    </span>
                  </Label>
                  <Controller
                    control={control}
                    name="coachId"
                    render={({ field }) => (
                      <Select
                        value={field.value ?? 'none'}
                        onValueChange={(val) =>
                          field.onChange(val === 'none' ? undefined : val)
                        }
                      >
                        <SelectTrigger
                          id="invite-coach"
                          className={cn(FIELD_INPUT_CLASS, 'w-full')}
                        >
                          <SelectValue placeholder="Unassigned" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Unassigned</SelectItem>
                          {coaches.map((coach) => (
                            <SelectItem key={coach.id} value={coach.id}>
                              {coach.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <p className="text-body-sm text-on-surface-variant">
                    Automatically links this member to the selected coach once
                    they accept.
                  </p>
                </div>
              )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => close(false)}
                className={OUTLINE_BUTTON_CLASS}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className={PRIMARY_BUTTON_CLASS}
              >
                {isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                )}
                {isSubmitting ? 'Sending...' : 'Generate Invite'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function InviteTable({ coaches }: { coaches: CoachDirectoryPerson[] }) {
  const { invites, isLoading, error } = useOrganizationInvites();
  const coachNameById = new Map(coaches.map((c) => [c.id, c.name]));

  if (isLoading) {
    return <Skeleton className="h-40 rounded-xl" />;
  }
  if (error) {
    return (
      <p className="rounded-xl bg-error-container px-4 py-3 text-body-sm text-on-error-container">
        Could not load invites. Refresh the page to try again.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface-container-lowest">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-outline-variant bg-surface">
            {['Email', 'Role', 'Status', 'Created', 'Expires'].map((column) => (
              <th
                key={column}
                scope="col"
                className="px-5 py-3 text-label-sm text-on-surface-variant"
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {!invites?.length ? (
            <tr>
              <td
                colSpan={5}
                className="px-5 py-10 text-center text-body-md text-on-surface-variant"
              >
                No invites yet. Invites you create will appear here.
              </td>
            </tr>
          ) : (
            invites.map((invite) => {
              const badge = STATUS_BADGES[invite.status];
              return (
                <tr key={invite.id}>
                  <td className="px-5 py-3.5 text-body-md text-on-surface">
                    {invite.email ?? (
                      <span className="text-on-surface-variant">Link only</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-body-sm text-on-surface-variant">
                    <span className="capitalize">
                      {invite.targetRole.toLowerCase()}
                    </span>
                    {invite.coachId && coachNameById.get(invite.coachId) && (
                      <span className="block text-xs text-muted-foreground">
                        Coach: {coachNameById.get(invite.coachId)}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-label-sm',
                        badge.className,
                      )}
                    >
                      {badge.label}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 font-mono text-mono-md tabular-nums text-on-surface">
                    {formatDate(invite.createdAt)}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-mono-md tabular-nums text-on-surface">
                    {invite.status === 'ACCEPTED' && invite.acceptedAt
                      ? `Joined ${formatDate(invite.acceptedAt)}`
                      : formatDate(invite.expiresAt)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function TeamInvitesPage() {
  const { user } = useUser();
  const { coaches } = useCoachAssignments(user?.role === 'ORG_ADMIN');
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">
            Organisation Invite Links
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Share a single-use invite link. Members retain private habits by
            default.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => setDialogOpen(true)}
          className={PRIMARY_BUTTON_CLASS}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Create Invite
        </Button>
      </div>

      <InviteTable coaches={coaches} />

      <CreateInviteDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        canInviteCoaches={user?.role === 'ORG_ADMIN'}
        coaches={coaches}
      />
    </section>
  );
}
