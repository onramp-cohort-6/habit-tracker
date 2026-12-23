import { Flame, Sparkles } from 'lucide-react';
import type { Frequency, FrequencyType } from '@repo/contracts';
import { getLifeAreaStyle } from '@/components/brand/life-areas';
import { formatFrequencyLabel, formatStreakLabel } from './frequency-utils';
import { cn } from '@/lib/utils';

export function LifeAreaBadge({
  areaKey,
  name,
  colorHex,
  className,
}: {
  areaKey?: string | null;
  name: string;
  colorHex?: string;
  className?: string;
}) {
  const style = getLifeAreaStyle(areaKey, colorHex, name);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-body text-label-sm whitespace-nowrap',
        style.containerClass,
        style.textClass,
        className,
      )}
    >
      <span
        className={cn('h-2 w-2 rounded-full shrink-0', style.dotClass)}
        aria-hidden
      />
      {style.label}
    </span>
  );
}

export function FrequencyPill({
  habit,
  className,
}: {
  habit: Frequency;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'rounded-full bg-surface-container-low px-2.5 py-0.5 font-body text-label-sm whitespace-nowrap text-on-secondary-container',
        className,
      )}
    >
      {formatFrequencyLabel(habit)}
    </span>
  );
}

export function StreakPill({
  streak,
  frequencyType,
  highlight = false,
  className,
}: {
  streak: number;
  frequencyType: FrequencyType;
  highlight?: boolean;
  className?: string;
}) {
  const hot = streak >= 5 || highlight;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-label-sm tabular-nums',
        hot
          ? 'bg-social-container text-on-social-container'
          : 'bg-surface-container-low text-on-secondary-container',
        className,
      )}
    >
      {hot && <Flame className="h-3 w-3 fill-current" aria-hidden />}
      {formatStreakLabel(streak, frequencyType)}
    </span>
  );
}

export function AdaptedFromAiBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border border-ai-border bg-ai-surface px-2 py-0.5 font-body text-label-sm whitespace-nowrap text-ai-accent',
        className,
      )}
    >
      <Sparkles className="h-3 w-3" aria-hidden />
      Adapted from AI
    </span>
  );
}
