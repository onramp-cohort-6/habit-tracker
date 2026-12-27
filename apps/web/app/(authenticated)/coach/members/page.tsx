'use client';

import Link from 'next/link';
import { AlertCircle, ArrowRight, ShieldCheck, Users } from 'lucide-react';
import type { SharingScope } from '@repo/contracts';
import { CoachAssignmentManager } from '@/components/coach/coach-assignment-manager';
import { PageHeader } from '@/components/cadence/page-header';
import { EmptyState } from '@/components/cadence/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/hooks/use-auth';
import { useCoachMembers } from '@/hooks/use-coach-members';
import { cn } from '@/lib/utils';

const SCOPE_LABELS: Record<SharingScope, string> = {
  NONE: 'Personal: Private',
  SUMMARY_ONLY: 'Personal: Summary',
  FULL_HABITS: 'Personal: Full Habits',
};

export default function CoachMembersPage() {
  const { user } = useUser();

  if (user?.role === 'ORG_ADMIN') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Coach Roster Management"
          description="Assign members to coaches in your organisation. Admins do not view individual member habits."
        />
        <CoachAssignmentManager />
      </div>
    );
  }

  return <CoachRosterList />;
}

function CoachRosterList() {
  const { members, isLoading, error } = useCoachMembers();

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Members"
        description="Manage assigned goals, review habit adjustments, and follow progress for members on your roster."
      />

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
      ) : error ? (
        <EmptyState
          icon={AlertCircle}
          title="Unable to load your roster"
          description={error.message}
        />
      ) : members.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No assigned members yet"
          description="Invite a member from Team Invites or ask your organisation admin to assign members to you."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface-container-lowest">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-variant bg-surface text-label-sm text-on-surface-variant">
                <th className="px-5 py-3">Member</th>
                <th className="px-4 py-3">Assigned Adherence (7d)</th>
                <th className="px-4 py-3">Goals / Habits</th>
                <th className="px-4 py-3">Personal Sharing</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {members.map((member) => (
                <tr key={member.memberId} className="hover:bg-surface/40">
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-on-surface">
                        {member.name}
                      </span>
                      {member.needsAttention && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-error-container px-2 py-0.5 text-label-sm text-error">
                          <AlertCircle className="size-3" aria-hidden />
                          Needs Attention
                        </span>
                      )}
                      {member.pendingAdjustmentsCount > 0 && (
                        <span className="rounded-full bg-ai-surface px-2 py-0.5 text-label-sm text-ai-accent">
                          {member.pendingAdjustmentsCount} review
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-4 font-mono text-sm tabular-nums">
                    {member.assignedCompletionRate7d === null
                      ? '—'
                      : `${member.assignedCompletionRate7d}%`}
                  </td>
                  <td className="px-4 py-4 text-sm text-on-surface-variant tabular-nums">
                    {member.assignedGoalsCount} goals ·{' '}
                    {member.assignedHabitsCount} habits
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-label-sm',
                        member.sharingScope === 'NONE'
                          ? 'bg-surface-container-low text-on-surface-variant'
                          : 'bg-health-container text-on-health-container',
                      )}
                    >
                      <ShieldCheck className="size-3" aria-hidden />
                      {SCOPE_LABELS[member.sharingScope]}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Link
                      href={`/coach/members/${member.memberId}`}
                      className="inline-flex items-center gap-1 rounded border border-outline-variant px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-container-low"
                    >
                      Open
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
