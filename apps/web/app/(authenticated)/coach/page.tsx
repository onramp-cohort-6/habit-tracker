import { ShieldCheck } from 'lucide-react';
import { EmptyState } from '@/components/cadence/empty-state';
import { PageHeader } from '@/components/cadence/page-header';

export default function CoachPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Coach Console"
        description="Support your organization with privacy at the center."
      />
      <EmptyState
        icon={ShieldCheck}
        title="A shared view of progress"
        description="Anonymized organization trends and program insights will appear here. Individual habits stay private unless a member chooses to share."
      />
    </div>
  );
}
