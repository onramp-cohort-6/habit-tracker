'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Building2, Check, Loader2, LogOut, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import {
  organizationInviteAcceptRequestSchema,
  type MembershipResponse,
  type OrganizationInviteAcceptRequest,
  type UserRole,
} from '@repo/contracts';
import { useUser } from '@/hooks/use-auth';
import { useMemberships } from '@/hooks/use-memberships';
import { ApiError } from '@/lib/api';
import { canOpenRoute, homeRouteFor } from '@/lib/navigation';
import { FormField } from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Platform Admin',
  ORG_ADMIN: 'Admin',
  COACH: 'Coach',
  MEMBER: 'Member',
};

function labelFor(membership: MembershipResponse): string {
  return membership.organization.type === 'PERSONAL'
    ? 'Personal Workspace'
    : membership.organization.name;
}

/** Accepts either a full invite link or a raw token string. */
function extractInviteToken(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  try {
    return new URL(text).searchParams.get('invite') ?? text;
  } catch {
    return text;
  }
}

export function OrganizationsCard() {
  const { user } = useUser();
  const { switchWorkspace, acceptInvite, leaveOrganization } = useMemberships();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const inviteParam = searchParams.get('invite') ?? '';

  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [leavingTarget, setLeavingTarget] = useState<MembershipResponse | null>(
    null,
  );
  const [keepPersonalCopy, setKeepPersonalCopy] = useState(true);
  const [isLeaving, setIsLeaving] = useState(false);

  const form = useForm<OrganizationInviteAcceptRequest>({
    resolver: zodResolver(organizationInviteAcceptRequestSchema),
    defaultValues: { inviteToken: inviteParam },
  });

  if (!user || user.role === 'SUPER_ADMIN') {
    return null;
  }

  async function handleSwitch(membership: MembershipResponse) {
    setSwitchingId(membership.organizationId);
    try {
      const updated = await switchWorkspace(membership.organizationId);
      toast.success(`Switched to ${labelFor(membership)}`);
      if (!canOpenRoute(updated.role, pathname)) {
        router.replace(homeRouteFor(updated.role));
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not switch workspace. Please try again.',
      );
    } finally {
      setSwitchingId(null);
    }
  }

  async function handleAcceptInvite(values: OrganizationInviteAcceptRequest) {
    try {
      const result = await acceptInvite(values.inviteToken);
      form.reset({ inviteToken: '' });
      toast.success(`Joined ${labelFor(result.membership)}`);
      if (!canOpenRoute(result.user.role, pathname)) {
        router.replace(homeRouteFor(result.user.role));
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not accept invite. Please try again.',
      );
    }
  }

  async function handleConfirmLeave() {
    if (!leavingTarget) return;
    setIsLeaving(true);
    try {
      const result = await leaveOrganization(leavingTarget.organizationId, {
        keepPersonalCopy:
          leavingTarget.role === 'MEMBER' ? keepPersonalCopy : false,
      });
      toast.success(
        result.copiedHabitsCount > 0
          ? `Left ${labelFor(leavingTarget)}. ${result.copiedHabitsCount} habit(s) copied to your Personal Workspace.`
          : `Left ${labelFor(leavingTarget)}.`,
      );
      setLeavingTarget(null);
      if (!canOpenRoute(result.user.role, pathname)) {
        router.replace(homeRouteFor(result.user.role));
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not leave organization. Please try again.',
      );
    } finally {
      setIsLeaving(false);
    }
  }

  return (
    <section
      id="organizations"
      aria-labelledby="organizations-heading"
      className="space-y-6 rounded-xl border bg-card p-5 sm:p-7"
    >
      <div className="space-y-1">
        <h2 id="organizations-heading" className="text-base font-semibold">
          Your organizations
        </h2>
        <p className="text-sm text-muted-foreground">
          Switch between your personal workspace and any organizations you have
          joined, or accept a new invite link.
        </p>
      </div>

      <ul className="divide-y rounded-lg border" aria-label="Organizations">
        {user.memberships.map((membership) => {
          const isActive = membership.organizationId === user.organizationId;
          const isPersonal = membership.organization.type === 'PERSONAL';
          return (
            <li
              key={membership.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Building2 className="size-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {labelFor(membership)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {isPersonal ? 'Personal' : 'Organization'} ·{' '}
                    {ROLE_LABELS[membership.role]}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isActive ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary-100 px-2.5 py-1 text-xs font-medium text-on-primary-container">
                    <Check className="size-3" aria-hidden />
                    Active
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={switchingId === membership.organizationId}
                    onClick={() => void handleSwitch(membership)}
                  >
                    {switchingId === membership.organizationId && (
                      <Loader2 className="animate-spin" aria-hidden />
                    )}
                    Switch
                  </Button>
                )}
                {!isPersonal && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => {
                      setKeepPersonalCopy(true);
                      setLeavingTarget(membership);
                    }}
                  >
                    <LogOut className="size-3.5" aria-hidden />
                    Leave
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <form
        noValidate
        className="space-y-3 border-t pt-5"
        onSubmit={form.handleSubmit(handleAcceptInvite)}
      >
        <div className="flex items-center gap-2 text-sm font-medium">
          <UserPlus className="size-4 text-muted-foreground" aria-hidden />
          Join an organization
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <FormField
              id="invite-token-accept"
              label="Invite link or token"
              placeholder="Paste the invite link from your email"
              className="font-mono"
              error={form.formState.errors.inviteToken?.message}
              {...form.register('inviteToken', {
                setValueAs: extractInviteToken,
              })}
            />
          </div>
          <Button
            type="submit"
            disabled={form.formState.isSubmitting}
            className="shrink-0"
          >
            {form.formState.isSubmitting && (
              <Loader2 className="animate-spin" aria-hidden />
            )}
            Accept invite
          </Button>
        </div>
      </form>

      <Dialog
        open={!!leavingTarget}
        onOpenChange={(open) => {
          if (!open && !isLeaving) setLeavingTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Leave {leavingTarget ? labelFor(leavingTarget) : 'organization'}?
            </DialogTitle>
            <DialogDescription>
              Your access to this organization ends immediately and any active
              sharing consent is revoked.
              {leavingTarget?.role === 'MEMBER'
                ? ' Active habits in this organization will be archived, while the coach keeps read-only history up to today.'
                : ''}
            </DialogDescription>
          </DialogHeader>
          {leavingTarget?.role === 'MEMBER' && (
            <div className="flex items-start gap-2.5 py-2">
              <Checkbox
                id="keep-personal-copy"
                checked={keepPersonalCopy}
                onCheckedChange={(checked) =>
                  setKeepPersonalCopy(checked === true)
                }
              />
              <Label
                htmlFor="keep-personal-copy"
                className="text-sm leading-snug font-normal"
              >
                Keep a personal copy of my active habits in my Personal
                Workspace
              </Label>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isLeaving}
              onClick={() => setLeavingTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isLeaving}
              onClick={() => void handleConfirmLeave()}
            >
              {isLeaving && <Loader2 className="animate-spin" aria-hidden />}
              Leave organization
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
