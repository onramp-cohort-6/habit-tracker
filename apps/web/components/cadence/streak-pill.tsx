import type { ComponentProps } from 'react';
import { Flame } from 'lucide-react';
import { cn } from '@/lib/utils';

export function StreakPill({
  count,
  unit = 'days',
  compact = false,
  highlighted = true,
  className,
  ...props
}: ComponentProps<'span'> & {
  count: number;
  unit?: 'days' | 'weeks';
  compact?: boolean;
  highlighted?: boolean;
}) {
  const label = `${count} ${count === 1 ? unit.slice(0, -1) : unit}`;

  return (
    <span
      aria-label={`${label} streak`}
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium tabular-nums',
        highlighted
          ? 'bg-social-container text-on-social-container'
          : 'bg-muted text-muted-foreground',
        className,
      )}
      {...props}
    >
      {highlighted && <Flame className="size-3.5" aria-hidden />}
      {compact ? `${count}${unit === 'days' ? 'd' : 'w'}` : label}
    </span>
  );
}
