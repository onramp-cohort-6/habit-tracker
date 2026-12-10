'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, ShieldAlert } from 'lucide-react';
import type { OrganizationStatus } from '@repo/contracts';
import { useAuth, useUser } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';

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
  const router = useRouter();

  const status = user?.organization?.status;
  if (!status || status === 'ACTIVE') {
    return <>{children}</>;
  }

  const copy = STATUS_COPY[status];
  const Icon = status === 'PENDING' ? Clock : ShieldAlert;

  const signOut = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-6">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-xl border border-gray-300 bg-white p-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-100">
          <Icon className="h-6 w-6 text-primary-base" aria-hidden />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">{copy.title}</h1>
        <p className="text-sm leading-[1.6] text-gray-600">
          <span className="font-semibold text-gray-900">
            {user.organization?.name}
          </span>
          . {copy.body}
        </p>
        <Button type="button" variant="outline" onClick={signOut}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
