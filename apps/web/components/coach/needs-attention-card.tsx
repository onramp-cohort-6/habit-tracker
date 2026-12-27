'use client';

import Link from 'next/link';
import { AlertCircle, ArrowRight, SlidersHorizontal } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useCoachNeedsAttention } from '@/hooks/use-coach-members';

/**
 * Triage queue on /coach for COACH role only (Docs/08 Q5).
 * Only lists members with struggling coach-assigned habits or pending
 * coach-approval AI adjustments — never exposes unshared personal data.
 */
export function NeedsAttentionCard() {
  const { members, pendingAdjustmentsCount, isLoading } =
    useCoachNeedsAttention();

  if (isLoading || (members.length === 0 && pendingAdjustmentsCount === 0)) {
    return null;
  }

  return (
    <Card className="border-warning/40 shadow-none">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertCircle className="size-4 text-error" aria-hidden />
            Needs Attention ({members.length})
          </CardTitle>
          <CardDescription>
            Assigned members below 40% adherence, missing consecutive days, or
            awaiting an AI adjustment review.
          </CardDescription>
        </div>
        {pendingAdjustmentsCount > 0 && (
          <Link
            href="/coach/adjustments"
            className="inline-flex items-center gap-1.5 rounded-full bg-ai-surface px-3 py-1 text-xs font-medium text-ai-accent hover:opacity-90"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden />
            {pendingAdjustmentsCount} pending adjustment
            {pendingAdjustmentsCount === 1 ? '' : 's'}
          </Link>
        )}
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant">
          {members.map((member) => (
            <li
              key={member.memberId}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-on-surface">
                  {member.name}
                </p>
                <p className="text-xs text-on-surface-variant">
                  {member.attentionReason ??
                    `${member.pendingAdjustmentsCount} pending habit adjustment${member.pendingAdjustmentsCount === 1 ? '' : 's'}`}
                </p>
              </div>
              <Link
                href={`/coach/members/${member.memberId}`}
                className="inline-flex items-center gap-1 rounded border border-outline-variant px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-container-low"
              >
                Open member
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
