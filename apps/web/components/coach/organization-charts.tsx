'use client';

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  OrganizationLifeAreaTrend,
  OrganizationTrendPoint,
  ScoreDistributionEntry,
} from '@repo/contracts';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

const percentTick = (value: number) => `${value}%`;

const areaConfig = {
  lastWeekPercent: { label: 'Last week', color: 'var(--muted-foreground)' },
  thisWeekPercent: { label: 'This week', color: 'var(--primary)' },
} satisfies ChartConfig;

/** This week vs. last week per shared life area, in each area's colour. */
export function LifeAreaCompletionChart({
  lifeAreas,
}: {
  lifeAreas: readonly OrganizationLifeAreaTrend[];
}) {
  const data = [...lifeAreas].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <ChartContainer config={areaConfig} className="aspect-auto h-64 w-full">
      <BarChart data={data} barGap={4} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} />
        <YAxis
          domain={[0, 100]}
          tickFormatter={percentTick}
          tickLine={false}
          axisLine={false}
          width={40}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent formatter={(value) => `${String(value)}%`} />
          }
        />
        <Bar dataKey="lastWeekPercent" radius={4} fillOpacity={0.3}>
          {data.map((area) => (
            <Cell key={area.lifeAreaId} fill={area.colorHex} />
          ))}
        </Bar>
        <Bar dataKey="thisWeekPercent" radius={4}>
          {data.map((area) => (
            <Cell key={area.lifeAreaId} fill={area.colorHex} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

const trendConfig = {
  completionPercent: { label: 'Completion', color: 'var(--primary)' },
} satisfies ChartConfig;

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

/** Pooled daily completion across active members for the last 30 days. */
export function OrganizationTrendChart({
  trend,
}: {
  trend: readonly OrganizationTrendPoint[];
}) {
  return (
    <ChartContainer config={trendConfig} className="aspect-auto h-64 w-full">
      <AreaChart data={[...trend]} accessibilityLayer>
        <defs>
          <linearGradient id="orgTrendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.3} />
            <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={shortDate}
          tickLine={false}
          axisLine={false}
          minTickGap={24}
        />
        <YAxis
          domain={[0, 100]}
          tickFormatter={percentTick}
          tickLine={false}
          axisLine={false}
          width={40}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(label) => shortDate(String(label))}
              formatter={(value) => `${String(value)}% completed`}
            />
          }
        />
        <Area
          dataKey="completionPercent"
          type="monotone"
          stroke="var(--primary)"
          strokeWidth={2}
          fill="url(#orgTrendFill)"
        />
      </AreaChart>
    </ChartContainer>
  );
}

const distributionConfig = {
  memberCount: { label: 'Members', color: 'var(--primary)' },
} satisfies ChartConfig;

/** Histogram of member overall scores in four anonymised buckets. */
export function ScoreDistributionChart({
  distribution,
}: {
  distribution: readonly ScoreDistributionEntry[];
}) {
  const data = distribution.map((entry) => ({
    ...entry,
    label: `${entry.bucket}%`,
  }));

  return (
    <ChartContainer
      config={distributionConfig}
      className="aspect-auto h-56 w-full"
    >
      <BarChart data={data} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={32}
        />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <Bar dataKey="memberCount" fill="var(--color-memberCount)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}
