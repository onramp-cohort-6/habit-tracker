import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardFooter,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function AiCard({
  title,
  children,
  action,
  badge,
  footer,
  className,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  badge?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        'border-ai-border bg-linear-to-br from-ai-surface to-ai-surface-end shadow-none',
        className,
      )}
    >
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ai-accent">
            <Sparkles className="size-4 shrink-0" aria-hidden />
            {title}
          </h2>
          {badge}
        </div>
        {action && (
          <div className="flex max-w-full flex-wrap items-center gap-2 sm:shrink-0">
            {action}
          </div>
        )}
      </CardHeader>
      <CardContent className="text-sm leading-relaxed text-foreground">
        {children}
      </CardContent>
      {footer && (
        <CardFooter className="flex-wrap gap-2 border-t border-ai-border text-xs text-muted-foreground">
          {footer}
        </CardFooter>
      )}
    </Card>
  );
}
