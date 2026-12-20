/** Display order and token classes for the four default life areas. */
export const LIFE_AREA_STYLES = [
  {
    key: 'career',
    label: 'Career',
    dot: 'bg-career',
    border: 'border-career',
    ring: 'ring-career',
    pill: 'bg-career-container text-on-career-container',
  },
  {
    key: 'health',
    label: 'Health',
    dot: 'bg-health',
    border: 'border-health',
    ring: 'ring-health',
    pill: 'bg-health-container text-on-health-container',
  },
  {
    key: 'social',
    label: 'Social',
    dot: 'bg-social',
    border: 'border-social',
    ring: 'ring-social',
    pill: 'bg-social-container text-on-social-container',
  },
  {
    key: 'learning',
    label: 'Learning',
    dot: 'bg-learning',
    border: 'border-learning',
    ring: 'ring-learning',
    pill: 'bg-learning-container text-on-learning-container',
  },
] as const;
