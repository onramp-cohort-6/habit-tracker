import { Sprout } from 'lucide-react';
import { EmptyState } from '@/components/cadence/empty-state';
import { PageHeader } from '@/components/cadence/page-header';

export default function OnboardingPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Welcome to Cadence"
        description="A more balanced routine begins with a few small steps."
      />
      <EmptyState
        icon={Sprout}
        title="Let’s find your rhythm"
        description="A guided setup for your goals, habits, and coaching preferences is coming soon."
      />
    </div>
  );
}
