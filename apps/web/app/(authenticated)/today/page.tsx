import { CalendarCheck } from 'lucide-react';
import { EmptyState } from '@/components/cadence/empty-state';
import { PageHeader } from '@/components/cadence/page-header';

export default function TodayPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Today"
        description="Small steps, balanced progress. One day at a time."
      />
      <EmptyState
        icon={CalendarCheck}
        title="Make space for your daily habits"
        description="Your scheduled habits and daily check-ins will appear here."
      />
    </div>
  );
}
