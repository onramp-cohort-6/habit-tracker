import { UserRound } from 'lucide-react';
import { EmptyState } from '@/components/cadence/empty-state';
import { PageHeader } from '@/components/cadence/page-header';
import { CoachVisibilityCard } from '@/components/profile/coach-visibility-card';

export default function ProfilePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Privacy"
        description="Your goals, your preferences, and what you choose to share."
      />
      <CoachVisibilityCard className="max-w-2xl" />
      <EmptyState
        icon={UserRound}
        title="Your coaching starts with you"
        description="Profile editing and personal coaching preferences will be available here soon."
      />
    </div>
  );
}
