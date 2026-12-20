'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import type { DevAccountResponse } from '@repo/contracts';
import { useDevLogin } from '@/hooks/use-dev-login';
import { ApiError } from '@/lib/api';
import { homeRouteFor } from '@/lib/navigation';

const ROLE_LABELS: Record<DevAccountResponse['role'], string> = {
  SUPER_ADMIN: 'Super admin',
  ORG_ADMIN: 'Org admin',
  COACH: 'Coach',
  MEMBER: 'Member',
};

const describeAccount = ({ role, organization }: DevAccountResponse) => {
  const where = !organization
    ? 'Platform'
    : organization.type === 'PERSONAL'
      ? 'Personal'
      : organization.name;
  const status =
    organization && organization.status !== 'ACTIVE'
      ? ` · ${organization.status.toLowerCase()}`
      : '';
  return `${ROLE_LABELS[role]} · ${where}${status}`;
};

/**
 * "Quick preview workspaces" from the design: one-click sign-in for the seeded
 * demo accounts. Renders nothing unless the API has DEV_LOGIN_ENABLED=true.
 */
export function DevAccounts() {
  const router = useRouter();
  const { accounts, signInAs } = useDevLogin();
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  if (accounts.length === 0) return null;

  const signIn = async (email: string, role: DevAccountResponse['role']) => {
    setPendingEmail(email);
    try {
      await signInAs({ email });
      router.replace(homeRouteFor(role));
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Could not sign in.',
      );
      setPendingEmail(null);
    }
  };

  return (
    <section
      aria-labelledby="dev-accounts-title"
      className="flex flex-col gap-2 border-t border-outline-variant pt-4"
    >
      <h3
        id="dev-accounts-title"
        className="text-center font-body text-label-sm text-on-surface-variant"
      >
        Quick preview workspaces · development only
      </h3>
      <ul className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto">
        {accounts.map((account) => (
          <li key={account.email}>
            <button
              type="button"
              onClick={() => signIn(account.email, account.role)}
              disabled={pendingEmail !== null}
              title={account.email}
              className="flex h-full w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-left transition-colors hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="min-w-0">
                <span className="block truncate text-label-sm text-on-surface">
                  {account.name}
                </span>
                <span className="block truncate text-[11px] leading-4 text-on-surface-variant">
                  {describeAccount(account)}
                </span>
              </span>
              {pendingEmail === account.email && (
                <Loader2
                  className="h-3.5 w-3.5 shrink-0 animate-spin text-on-surface-variant"
                  aria-hidden
                />
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
