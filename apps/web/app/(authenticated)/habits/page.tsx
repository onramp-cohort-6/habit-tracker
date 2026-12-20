import { ListChecks } from 'lucide-react';
import { EmptyState } from '@/components/cadence/empty-state';
import { PageHeader } from '@/components/cadence/page-header';

export default function HabitsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Habits"
        description="Build routines that fit your life across all four areas."
      />
      <EmptyState
        icon={ListChecks}
        title="A little consistency goes a long way"
        description="Habit creation, editing, and your archive will be available here soon."
      />
    </div>
  );
}
