import type { ComponentProps } from 'react';
import { LIFE_AREA_STYLES } from '@/components/brand/life-areas';
import { cn } from '@/lib/utils';

export function LifeAreaBadge({
  area,
  children,
  className,
  ...props
}: ComponentProps<'span'> & {
  area: (typeof LIFE_AREA_STYLES)[number]['key'];
}) {
  const style = LIFE_AREA_STYLES.find((item) => item.key === area)!;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        style.pill,
        className,
      )}
      {...props}
    >
      <span className={cn('size-1.5 rounded-full', style.dot)} aria-hidden />
      {children ?? style.label}
    </span>
  );
}
