'use client';

import { Check, Plus, Sparkles, X } from 'lucide-react';
import type {
  AiRecommendationResponse,
  LifeAreaResponse,
} from '@repo/contracts';
import { FrequencyPill, LifeAreaBadge } from '@/components/habits/habit-badges';
import { Button } from '@/components/ui/button';

export function RecommendationCard({
  recommendation,
  lifeArea,
  onAccept,
  onDismiss,
}: {
  recommendation: AiRecommendationResponse;
  lifeArea: LifeAreaResponse;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const accepted = recommendation.status === 'ACCEPTED';
  return (
    <article
      aria-label={recommendation.title}
      className="flex h-full flex-col rounded-xl border border-ai-border bg-gradient-to-br from-card to-ai-surface/40 p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <LifeAreaBadge
          areaKey={lifeArea.key}
          name={lifeArea.name}
          colorHex={lifeArea.colorHex}
        />
        <FrequencyPill habit={recommendation.suggestedFrequency} />
        <Sparkles className="ml-auto size-4 text-ai-accent" aria-hidden />
      </div>
      <h2 className="text-lg font-semibold leading-snug tracking-tight break-words">
        {recommendation.title}
      </h2>
      <p className="mt-2 mb-6 flex-1 text-sm leading-relaxed break-words text-muted-foreground">
        {recommendation.rationale}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={onAccept}
          disabled={accepted}
          className={
            accepted
              ? 'bg-primary-100 text-on-primary-container disabled:opacity-100'
              : undefined
          }
        >
          {accepted ? <Check aria-hidden /> : <Plus aria-hidden />}
          {accepted ? 'Accepted' : 'Accept Habit'}
        </Button>
        {!accepted && (
          <Button
            variant="ghost"
            className="ml-auto text-muted-foreground"
            onClick={onDismiss}
          >
            <X aria-hidden /> Dismiss
          </Button>
        )}
      </div>
    </article>
  );
}
