'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, ShieldCheck } from 'lucide-react';
import type {
  CoachSharingConsent,
  SharingConsentUpdateRequest,
} from '@repo/contracts';
import { useSharingConsent } from '@/hooks/use-sharing-consent';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

type ShareScope = SharingConsentUpdateRequest['scope'];

const OPTIONS: { scope: ShareScope; title: string; description: string }[] = [
  {
    scope: 'NONE',
    title: 'Private (Default — Recommended)',
    description:
      'Personal goals and habits stay private. Only your anonymised scores count toward trends.',
  },
  {
    scope: 'SUMMARY_ONLY',
    title: 'Share Weekly Summary',
    description:
      'Allows this coach to view your weekly life-area completion rates. Never your personal habit titles, notes, or check-in details.',
  },
  {
    scope: 'FULL_HABITS',
    title: 'Share Full Personal Habits',
    description:
      'Allows this coach to view your personal goals, habit titles, and check-ins in addition to weekly summaries.',
  },
];

/**
 * "Coach Visibility & Privacy" (Docs/07 screen 4, part 2; Docs/08 Q2).
 * Renders per-coach sharing controls for every coach currently assigned to the
 * member, and renders nothing for users who cannot share (PERSONAL workspaces,
 * coaches, admins). Mount it as-is on the Profile page: <CoachVisibilityCard />.
 */
export function CoachVisibilityCard({ className }: { className?: string }) {
  const { consent, isLoading, updateScope } = useSharingConsent();
  const [saving, setSaving] = useState<{
    coachId: string;
    scope: ShareScope;
  } | null>(null);

  if (isLoading) {
    return <Skeleton className={cn('h-56 rounded-xl', className)} />;
  }
  if (!consent?.canShare) {
    return null;
  }

  const select = async (coach: CoachSharingConsent, scope: ShareScope) => {
    if (scope === coach.scope || saving) return;
    setSaving({ coachId: coach.coachId, scope });
    try {
      await updateScope(coach.coachId, scope);
      const label = coach.coachName ?? 'your coach';
      toast.success(
        scope === 'NONE'
          ? `Sharing turned off for ${label}. Personal habits remain private.`
          : scope === 'SUMMARY_ONLY'
            ? `Weekly summary is now shared with ${label}.`
            : `Full personal habits are now shared with ${label}.`,
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not update sharing. Please try again.',
      );
    } finally {
      setSaving(null);
    }
  };

  return (
    <article
      className={cn(
        'flex flex-col gap-5 rounded-xl border border-outline-variant bg-surface-container-lowest p-6',
        className,
      )}
    >
      <header className="flex items-center gap-2.5">
        <ShieldCheck className="h-[22px] w-[22px] text-health" aria-hidden />
        <h2 className="font-headline text-headline-md text-on-surface">
          Coach Visibility &amp; Privacy
        </h2>
      </header>
      <p className="text-body-md text-pretty text-on-surface-variant">
        Goals and habits assigned by a coach are always visible to that coach.
        These controls govern sharing of your personal goals and habits only,
        separately for each coach.
      </p>

      {consent.coaches.length === 0 ? (
        <div className="rounded-lg border border-outline-variant bg-surface/40 p-4 text-body-sm text-on-surface-variant">
          No coach assigned yet. Once an organisation coach is assigned to you,
          you can choose what personal progress to share with them here.
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {consent.coaches.map((coach) => {
            const coachSaving = saving?.coachId === coach.coachId;
            return (
              <section
                key={coach.coachId}
                className="flex flex-col gap-3 rounded-lg border border-outline-variant bg-surface/20 p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-title-sm font-medium text-on-surface">
                    {coach.coachName ?? 'Assigned Coach'}
                  </h3>
                  {coach.scope !== 'NONE' && coach.grantedAt && (
                    <p className="text-body-sm text-on-surface-variant">
                      Sharing since{' '}
                      {new Date(coach.grantedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </p>
                  )}
                </div>
                <fieldset
                  className="flex flex-col gap-2.5"
                  disabled={saving !== null}
                >
                  <legend className="sr-only">
                    Sharing scope for {coach.coachName ?? 'Assigned Coach'}
                  </legend>
                  {OPTIONS.map((option) => {
                    const isSelected = coach.scope === option.scope;
                    const isOptionSaving =
                      coachSaving && saving?.scope === option.scope;
                    return (
                      <label
                        key={option.scope}
                        className={cn(
                          'flex cursor-pointer items-start gap-3 rounded-lg p-3.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary',
                          isSelected
                            ? 'border-2 border-primary bg-surface/60'
                            : 'border border-outline-variant bg-surface-container-lowest hover:bg-surface/40',
                        )}
                      >
                        <input
                          type="radio"
                          name={`coach-visibility-${coach.coachId}`}
                          value={option.scope}
                          checked={isSelected}
                          onChange={() => select(coach, option.scope)}
                          className="mt-0.5 h-4 w-4 accent-primary"
                        />
                        <span className="flex flex-1 flex-col gap-0.5">
                          <span className="flex items-center gap-2 text-label-lg text-on-surface">
                            {option.title}
                            {isOptionSaving && (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin text-on-surface-variant"
                                aria-label="Saving"
                              />
                            )}
                          </span>
                          <span className="text-body-sm text-on-surface-variant">
                            {option.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              </section>
            );
          })}
        </div>
      )}
    </article>
  );
}
