import { z } from 'zod';

export const ollamaChatRequestSchema = z.object({
  model: z.string().min(1),
  stream: z.literal(false),
  think: z.literal(false),
  format: z.record(z.string(), z.json()),
  options: z.object({
    temperature: z.number(),
    num_predict: z.number().int().positive(),
  }),
  messages: z.array(
    z.object({ role: z.enum(['system', 'user']), content: z.string() }),
  ),
});
export type OllamaChatRequest = z.infer<typeof ollamaChatRequestSchema>;
