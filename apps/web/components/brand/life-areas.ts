import type { LifeAreaColor } from '@repo/contracts';

/** Display order and Cadence design token classes for the four default life areas. */
export interface LifeAreaStyle {
  key: string;
  label: string;
  dot: string;
  dotClass: string;
  border?: string;
  ring?: string;
  pill: string;
  containerClass: string;
  textClass: string;
  borderClass: string;
  ringBorderClass: string;
  colorHex: string;
}

export const LIFE_AREA_STYLES = [
  {
    key: 'career',
    label: 'Career',
    dot: 'bg-career',
    dotClass: 'bg-career',
    border: 'border-career',
    ring: 'ring-career',
    pill: 'bg-career-container text-on-career-container',
    containerClass: 'bg-career-container',
    textClass: 'text-on-career-container',
    borderClass: 'border-career',
    ringBorderClass: 'border-2 border-career bg-career-container/40',
    colorHex: '#3B82F6',
  },
  {
    key: 'health',
    label: 'Health',
    dot: 'bg-health',
    dotClass: 'bg-health',
    border: 'border-health',
    ring: 'ring-health',
    pill: 'bg-health-container text-on-health-container',
    containerClass: 'bg-health-container',
    textClass: 'text-on-health-container',
    borderClass: 'border-health',
    ringBorderClass: 'border-2 border-health bg-health-container/40',
    colorHex: '#10B981',
  },
  {
    key: 'social',
    label: 'Social',
    dot: 'bg-social',
    dotClass: 'bg-social',
    border: 'border-social',
    ring: 'ring-social',
    pill: 'bg-social-container text-on-social-container',
    containerClass: 'bg-social-container',
    textClass: 'text-on-social-container',
    borderClass: 'border-social',
    ringBorderClass: 'border-2 border-social bg-social-container/40',
    colorHex: '#F59E0B',
  },
  {
    key: 'learning',
    label: 'Learning',
    dot: 'bg-learning',
    dotClass: 'bg-learning',
    border: 'border-learning',
    ring: 'ring-learning',
    pill: 'bg-learning-container text-on-learning-container',
    containerClass: 'bg-learning-container',
    textClass: 'text-on-learning-container',
    borderClass: 'border-learning',
    ringBorderClass: 'border-2 border-learning bg-learning-container/40',
    colorHex: '#8B5CF6',
  },
] as const satisfies readonly LifeAreaStyle[];

const STYLE_BY_KEY = new Map<string, LifeAreaStyle>(
  LIFE_AREA_STYLES.map((style) => [style.key, style]),
);

const FALLBACK_STYLE: LifeAreaStyle = {
  key: 'custom',
  label: 'Custom',
  dot: 'bg-secondary-base',
  dotClass: 'bg-secondary-base',
  pill: 'bg-surface-container-low text-on-secondary-container',
  containerClass: 'bg-surface-container-low',
  textClass: 'text-on-secondary-container',
  borderClass: 'border-secondary-base',
  ringBorderClass: 'border-2 border-primary bg-surface-container-low',
  colorHex: '#505F76',
};

type CustomAreaStyle = Pick<
  LifeAreaStyle,
  | 'dot'
  | 'dotClass'
  | 'pill'
  | 'containerClass'
  | 'textClass'
  | 'borderClass'
  | 'ringBorderClass'
> & { colorName: string };

/**
 * Styles for the colours a member can pick for a private area. The classes are
 * written out in full because Tailwind cannot see names built at runtime.
 */
export const CUSTOM_AREA_STYLES: Record<LifeAreaColor, CustomAreaStyle> = {
  '#DB2777': {
    colorName: 'Pink',
    dot: 'bg-[#DB2777]',
    dotClass: 'bg-[#DB2777]',
    pill: 'bg-[#FCE7F3] text-[#9D174D]',
    containerClass: 'bg-[#FCE7F3]',
    textClass: 'text-[#9D174D]',
    borderClass: 'border-[#DB2777]',
    ringBorderClass: 'border-2 border-[#DB2777] bg-[#FCE7F3]/40',
  },
  '#DC2626': {
    colorName: 'Red',
    dot: 'bg-[#DC2626]',
    dotClass: 'bg-[#DC2626]',
    pill: 'bg-[#FEE2E2] text-[#991B1B]',
    containerClass: 'bg-[#FEE2E2]',
    textClass: 'text-[#991B1B]',
    borderClass: 'border-[#DC2626]',
    ringBorderClass: 'border-2 border-[#DC2626] bg-[#FEE2E2]/40',
  },
  '#0891B2': {
    colorName: 'Cyan',
    dot: 'bg-[#0891B2]',
    dotClass: 'bg-[#0891B2]',
    pill: 'bg-[#CFFAFE] text-[#155E75]',
    containerClass: 'bg-[#CFFAFE]',
    textClass: 'text-[#155E75]',
    borderClass: 'border-[#0891B2]',
    ringBorderClass: 'border-2 border-[#0891B2] bg-[#CFFAFE]/40',
  },
  '#4D7C0F': {
    colorName: 'Olive',
    dot: 'bg-[#4D7C0F]',
    dotClass: 'bg-[#4D7C0F]',
    pill: 'bg-[#ECFCCB] text-[#3F6212]',
    containerClass: 'bg-[#ECFCCB]',
    textClass: 'text-[#3F6212]',
    borderClass: 'border-[#4D7C0F]',
    ringBorderClass: 'border-2 border-[#4D7C0F] bg-[#ECFCCB]/40',
  },
  '#92400E': {
    colorName: 'Brown',
    dot: 'bg-[#92400E]',
    dotClass: 'bg-[#92400E]',
    pill: 'bg-[#F5E6DA] text-[#78350F]',
    containerClass: 'bg-[#F5E6DA]',
    textClass: 'text-[#78350F]',
    borderClass: 'border-[#92400E]',
    ringBorderClass: 'border-2 border-[#92400E] bg-[#F5E6DA]/40',
  },
  '#64748B': {
    colorName: 'Slate',
    dot: 'bg-[#64748B]',
    dotClass: 'bg-[#64748B]',
    pill: 'bg-[#E2E8F0] text-[#334155]',
    containerClass: 'bg-[#E2E8F0]',
    textClass: 'text-[#334155]',
    borderClass: 'border-[#64748B]',
    ringBorderClass: 'border-2 border-[#64748B] bg-[#E2E8F0]/40',
  },
};

export function getLifeAreaStyle(
  key?: string | null,
  colorHex?: string,
  name?: string,
): LifeAreaStyle {
  const normalized = key?.toLowerCase();
  const matched = normalized ? STYLE_BY_KEY.get(normalized) : undefined;
  if (matched) {
    return {
      ...matched,
      label: name || matched.label,
      colorHex: colorHex || matched.colorHex,
    };
  }
  return {
    ...FALLBACK_STYLE,
    ...CUSTOM_AREA_STYLES[colorHex as LifeAreaColor],
    key: normalized || 'custom',
    label: name || FALLBACK_STYLE.label,
    colorHex: colorHex || FALLBACK_STYLE.colorHex,
  };
}
