import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function KpiCard({
  label,
  value,
  description,
  icon: Icon,
  visual,
  children,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  visual?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('h-full shadow-none', className)}>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <dl>
              <dt className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                {label}
                {Icon && <Icon className="size-4" aria-hidden />}
              </dt>
              <dd className="mt-3 text-3xl font-bold tracking-tight tabular-nums">
                {value}
              </dd>
            </dl>
            {description && (
              <p className="mt-2 text-xs text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          {visual && <div className="shrink-0">{visual}</div>}
        </div>
        {children && <div className="mt-auto">{children}</div>}
      </CardContent>
    </Card>
  );
}
