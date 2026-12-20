import { z } from 'zod';

export const ollamaChatResponseSchema = z.object({
  message: z.object({ content: z.string().min(1) }),
});
export type OllamaChatResponse = z.infer<typeof ollamaChatResponseSchema>;
