'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, ShieldAlert } from 'lucide-react';
import type { OrganizationStatus } from '@repo/contracts';
import { useAuth, useUser } from '@/hooks/use-auth';
import { useMemberships } from '@/hooks/use-memberships';
import { homeRouteFor } from '@/lib/navigation';
import { Button } from '@/components/ui/button';
import { CadenceLogo } from '@/components/brand/cadence-logo';

const STATUS_COPY: Record<
  Exclude<OrganizationStatus, 'ACTIVE'>,
  { title: string; body: string }
> = {
  PENDING: {
    title: 'Waiting for approval',
    body: 'A Cadence administrator is reviewing your organisation. Sign in again once it has been approved.',
  },
  REJECTED: {
    title: 'Organisation not approved',
    body: 'Your organisation registration was not approved. Contact support if you think this is a mistake.',
  },
  SUSPENDED: {
    title: 'Organisation suspended',
    body: 'Access to this organisation has been suspended. Contact your organisation admin.',
  },
  INACTIVE: {
    title: 'Organisation inactive',
    body: 'This organisation is no longer active. Contact your organisation admin.',
  },
};

/**
 * Blocks the app for users whose organization is not ACTIVE (e.g. an org admin
 * whose registration is still PENDING). Super admins have no organization.
 */
export function OrganizationStatusGate({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const { logout } = useAuth();
  const { switchWorkspace } = useMemberships();
  const router = useRouter();

  const status = user?.organization?.status;
  if (!status || status === 'ACTIVE') {
    return <>{children}</>;
  }

  const alternate = user.memberships.find(
    (m) =>
      m.organizationId !== user.organizationId &&
      m.organization.status === 'ACTIVE',
  );
  const copy = STATUS_COPY[status];
  const Icon = status === 'PENDING' ? Clock : ShieldAlert;

  const signOut = async () => {
    await logout();
    router.replace('/login');
  };

  const switchToAlternate = async () => {
    if (!alternate) return;
    const updated = await switchWorkspace(alternate.organizationId);
    router.replace(homeRouteFor(updated.role));
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 bg-gradient-to-br from-surface via-ai-surface to-ai-surface-end px-6">
      <div className="flex items-center gap-2.5">
        <CadenceLogo size={28} />
        <span className="font-headline text-headline-lg text-on-surface">
          Cadence
        </span>
      </div>
      <div
        role="status"
        className="flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm"
      >
        <div
          className={
            status === 'PENDING'
              ? 'flex h-12 w-12 items-center justify-center rounded-full bg-social-container text-on-social-container'
              : 'flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-on-error-container'
          }
        >
          <Icon className="h-6 w-6" aria-hidden />
        </div>
        <h1 className="font-headline text-headline-lg text-on-surface">
          {copy.title}
        </h1>
        <p className="text-body-md text-on-surface-variant">
          <span className="font-semibold text-on-surface">
            {user.organization?.name}
          </span>
          . {copy.body}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {alternate && (
            <Button
              type="button"
              onClick={() => void switchToAlternate()}
              className="h-auto rounded-lg px-4 py-2 text-label-lg"
            >
              Switch to{' '}
              {alternate.organization.type === 'PERSONAL'
                ? 'Personal Workspace'
                : alternate.organization.name}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={signOut}
            className="h-auto rounded-lg border-outline-variant px-4 py-2 text-label-lg text-on-surface hover:bg-surface-container-low"
          >
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
