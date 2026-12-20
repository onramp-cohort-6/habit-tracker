import type { ComponentProps } from 'react';
import { Repeat2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export function FrequencyPill({
  children,
  className,
  showIcon = false,
  ...props
}: ComponentProps<'span'> & { showIcon?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground',
        className,
      )}
      {...props}
    >
      {showIcon && <Repeat2 className="size-3" aria-hidden />}
      {children}
    </span>
  );
}
