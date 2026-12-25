import { AiCard } from '@/components/cadence/ai-card';
import { PageHeader } from '@/components/cadence/page-header';
import { RecommendationRefreshStatus } from '@/components/profile/recommendation-refresh-status';

export default function SuggestionsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Suggestions"
        description="Find small habits that support your goals and your wellbeing."
      />
      <RecommendationRefreshStatus />
      <AiCard title="Personalized habit suggestions">
        Recommendations tailored to your profile will appear here. You choose
        which habits to accept.
      </AiCard>
    </div>
  );
}
