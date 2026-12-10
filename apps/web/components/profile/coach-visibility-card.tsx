'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, ShieldCheck } from 'lucide-react';
import type { SharingConsentUpdateRequest } from '@repo/contracts';
import { useSharingConsent } from '@/hooks/use-sharing-consent';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

type ShareScope = SharingConsentUpdateRequest['scope'];

const OPTIONS: { scope: ShareScope; title: string; description: string }[] = [
  {
    scope: 'NONE',
    title: 'Private (Default — Recommended)',
    description: 'Coaches only see anonymised group trends.',
  },
  {
    scope: 'SUMMARY_ONLY',
    title: 'Share Weekly Summary with My Coach',
    description:
      'Your coach sees your weekly completion summary. Never your notes or check-in details.',
  },
];

/**
 * "Coach Visibility & Privacy" (Docs/07 screen 4, part 2). Self-contained: it
 * loads and saves the member's consent itself, and renders nothing for users
 * who cannot share (PERSONAL workspaces, coaches, admins). Mount it as-is on
 * the Profile page: <CoachVisibilityCard />.
 */
export function CoachVisibilityCard({ className }: { className?: string }) {
  const { consent, isLoading, updateScope } = useSharingConsent();
  const [savingScope, setSavingScope] = useState<ShareScope | null>(null);

  if (isLoading) {
    return <Skeleton className={cn('h-56 rounded-xl', className)} />;
  }
  if (!consent?.canShare) {
    return null;
  }

  const select = async (scope: ShareScope) => {
    if (scope === consent.scope || savingScope) return;
    setSavingScope(scope);
    try {
      await updateScope(scope);
      toast.success(
        scope === 'NONE'
          ? 'Sharing turned off. Your coach no longer sees your summary.'
          : 'Your weekly summary is now shared with your coach.',
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not update sharing. Please try again.',
      );
    } finally {
      setSavingScope(null);
    }
  };

  return (
    <Card className={cn('border-gray-300 bg-white shadow-sm', className)}>
      <CardHeader className="flex flex-row items-start gap-3 space-y-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-100">
          <ShieldCheck className="h-5 w-5 text-primary-base" aria-hidden />
        </div>
        <div className="flex flex-col gap-1">
          <CardTitle className="text-lg font-semibold text-gray-900">
            Coach Visibility & Privacy
          </CardTitle>
          <p className="text-sm leading-[1.6] text-gray-600">
            Your habits and check-ins are private by default. Organisation
            coaches only see anonymised group trends.
          </p>
        </div>
      </CardHeader>
      <CardContent>
        <fieldset
          className="flex flex-col gap-3"
          disabled={savingScope !== null}
        >
          <legend className="sr-only">Who can see your progress</legend>
          {OPTIONS.map((option) => {
            const isSelected = consent.scope === option.scope;
            return (
              <label
                key={option.scope}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-[10px] border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary-base',
                  isSelected
                    ? 'border-primary-base bg-primary-100'
                    : 'border-gray-300 hover:border-gray-400',
                )}
              >
                <input
                  type="radio"
                  name="coach-visibility"
                  value={option.scope}
                  checked={isSelected}
                  onChange={() => select(option.scope)}
                  className="mt-1 h-4 w-4 accent-primary-base"
                />
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                    {option.title}
                    {savingScope === option.scope && (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin text-gray-600"
                        aria-label="Saving"
                      />
                    )}
                  </span>
                  <span className="text-sm text-gray-600">
                    {option.description}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
        {consent.scope === 'SUMMARY_ONLY' && consent.grantedAt && (
          <p className="mt-3 text-xs text-gray-600">
            Sharing since{' '}
            {new Date(consent.grantedAt).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })}
            . You can stop at any time.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
