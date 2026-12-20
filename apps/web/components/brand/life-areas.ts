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
    key: normalized || 'custom',
    label: name || FALLBACK_STYLE.label,
    colorHex: colorHex || FALLBACK_STYLE.colorHex,
  };
}
