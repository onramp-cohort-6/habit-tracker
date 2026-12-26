/** Colours a member can give a private life area; none repeats a default area's. */
export const LIFE_AREA_COLORS = [
  '#DB2777',
  '#DC2626',
  '#0891B2',
  '#4D7C0F',
  '#92400E',
  '#64748B',
] as const;
export type LifeAreaColor = (typeof LIFE_AREA_COLORS)[number];
