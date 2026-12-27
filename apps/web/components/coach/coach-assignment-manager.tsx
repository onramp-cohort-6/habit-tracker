'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Trash2, UserPlus } from 'lucide-react';
import { useCoachAssignments } from '@/hooks/use-coach-assignments';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';

/**
 * ORG_ADMIN view on /coach/members: manage coach-to-member assignments without
 * viewing individual member habits, goals, or scores (Docs/08 Q1).
 */
export function CoachAssignmentManager() {
  const { assignments, coaches, members, isLoading, error, assign, unassign } =
    useCoachAssignments();
  const [coachId, setCoachId] = useState('');
  const [memberId, setMemberId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coachId || !memberId) return;
    setSubmitting(true);
    try {
      await assign({ coachId, memberId });
      toast.success('Member assigned to coach.');
      setMemberId('');
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not assign member.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnassign = async (cId: string, mId: string) => {
    try {
      await unassign(cId, mId);
      toast.success('Member unassigned. Coach access revoked immediately.');
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not unassign member.',
      );
    }
  };

  if (isLoading) return <Skeleton className="h-64 rounded-xl" />;
  if (error) {
    return (
      <p className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6 text-sm text-error">
        {error.message}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="size-4" aria-hidden />
            Assign Member to Coach
          </CardTitle>
          <CardDescription>
            Each coach only sees members assigned to their roster. Unassigning
            archives that coach&apos;s assigned goals and revokes live access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAssign}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
              <span className="font-medium text-on-surface">Coach</span>
              <select
                value={coachId}
                onChange={(e) => setCoachId(e.target.value)}
                required
                className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm"
              >
                <option value="">Select coach…</option>
                {coaches.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
              <span className="font-medium text-on-surface">Member</span>
              <select
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                required
                className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm"
              >
                <option value="">Select member…</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={submitting || !coachId || !memberId}
              className="cursor-pointer rounded bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Assigning…' : 'Assign'}
            </button>
          </form>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">
            Active Assignments ({assignments.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {assignments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No coach-member assignments yet.
            </p>
          ) : (
            <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant">
              {assignments.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div>
                    <span className="font-medium text-on-surface">
                      {a.memberName}
                    </span>{' '}
                    <span className="text-muted-foreground">assigned to</span>{' '}
                    <span className="font-medium text-on-surface">
                      {a.coachName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUnassign(a.coachId, a.memberId)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-outline-variant px-2.5 py-1 text-xs text-error hover:bg-error-container/30"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    Unassign
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
