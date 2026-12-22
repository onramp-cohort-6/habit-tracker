'use client';

import { PageHeader } from '@/components/cadence/page-header';
import {
  formatInsightPeriod,
  InsightSummary,
  ProgramInsightCard,
} from '@/components/coach/program-insight-card';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useProgramInsights } from '@/hooks/use-program-insights';

export default function ProgramInsightsPage() {
  const { insights } = useProgramInsights();
  const earlier = insights.slice(1);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Program Insights"
        description="AI-written summaries of organisation-wide trends. No names, notes or habit titles are ever sent to the AI."
      />
      <ProgramInsightCard />
      {earlier.length > 0 && (
        <section className="space-y-3" aria-labelledby="earlier-summaries">
          <h2 id="earlier-summaries" className="text-sm font-semibold">
            Earlier summaries
          </h2>
          {earlier.map((insight) => (
            <Card key={insight.id} className="shadow-none">
              <CardHeader className="pb-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  {formatInsightPeriod(insight)} · {insight.activeMemberCount}{' '}
                  active members
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm leading-relaxed">
                <InsightSummary markdown={insight.summaryMarkdown} />
              </CardContent>
            </Card>
          ))}
        </section>
      )}
    </div>
  );
}
