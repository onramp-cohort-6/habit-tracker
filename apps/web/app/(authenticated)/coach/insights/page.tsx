import { Sparkles } from 'lucide-react';
import { EmptyState } from '@/components/cadence/empty-state';
import { PageHeader } from '@/components/cadence/page-header';

export default function ProgramInsightsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Program Insights"
        description="AI-written summaries of organisation-wide trends."
      />
      <EmptyState
        icon={Sparkles}
        title="AI program insights are on the way"
        description="Summaries will be generated from anonymised aggregate metrics only. No names, notes or habit titles are ever sent to the AI."
      />
    </div>
  );
}
