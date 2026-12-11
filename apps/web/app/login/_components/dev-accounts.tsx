'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { FlaskConical, Loader2 } from 'lucide-react';
import type { DevAccountResponse } from '@repo/contracts';
import { useDevLogin } from '@/hooks/use-dev-login';
import { ApiError } from '@/lib/api';

const ROLE_LABELS: Record<DevAccountResponse['role'], string> = {
  SUPER_ADMIN: 'Super admin',
  ORG_ADMIN: 'Org admin',
  COACH: 'Coach',
  MEMBER: 'Member',
};

const describeOrganization = ({ organization }: DevAccountResponse) => {
  if (!organization) return 'Platform';
  const kind =
    organization.type === 'PERSONAL' ? 'Personal' : organization.name;
  return `${kind} · ${organization.status.toLowerCase()}`;
};

/**
 * One-click sign-in for the seeded demo accounts. Renders nothing unless the
 * API has DEV_LOGIN_ENABLED=true (development only).
 */
export function DevAccounts() {
  const router = useRouter();
  const { accounts, signInAs } = useDevLogin();
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  if (accounts.length === 0) return null;

  const signIn = async (email: string) => {
    setPendingEmail(email);
    try {
      await signInAs({ email });
      router.replace('/dashboard');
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
      className="w-full rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4"
    >
      <h3
        id="dev-accounts-title"
        className="flex items-center gap-2 text-sm font-semibold text-gray-900"
      >
        <FlaskConical className="h-4 w-4 text-primary-base" aria-hidden />
        Demo accounts
        <span className="font-normal text-gray-500">
          · development only, no email needed
        </span>
      </h3>
      <ul className="mt-3 flex max-h-64 flex-col gap-1 overflow-y-auto">
        {accounts.map((account) => (
          <li key={account.email}>
            <button
              type="button"
              onClick={() => signIn(account.email)}
              disabled={pendingEmail !== null}
              className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-primary-base disabled:opacity-60"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-gray-900">
                  {account.email}
                </span>
                <span className="block truncate text-xs text-gray-500">
                  {ROLE_LABELS[account.role]} · {describeOrganization(account)}
                </span>
              </span>
              {pendingEmail === account.email ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-gray-500" />
              ) : (
                <span className="shrink-0 text-xs font-semibold text-primary-base">
                  Sign in
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
