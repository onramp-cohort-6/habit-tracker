import { z } from 'zod';

export const aiProfileContextSchema = z.strictObject({
  age: z.number().int().min(0).max(120),
  jobTitle: z.string().max(120),
  goals: z.array(z.string().min(1).max(200)).max(20),
  stressLevel: z.number().int().min(1).max(10),
  sleepHours: z.number().min(0).max(24),
});
export type AiProfileContext = z.infer<typeof aiProfileContextSchema>;
