import { z } from 'zod';
import { aiProfileContextSchema } from './ai-profile-context.schema';

export const recommendationPromptContextSchema = z.strictObject({
  profile: aiProfileContextSchema,
  activeHabitTitles: z.array(z.string().max(120)).max(100),
  dismissedTitles: z.array(z.string().max(120)).max(100),
});
export type RecommendationPromptContext = z.infer<
  typeof recommendationPromptContextSchema
>;
