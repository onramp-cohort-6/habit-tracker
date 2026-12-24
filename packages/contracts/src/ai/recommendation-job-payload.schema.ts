import { z } from 'zod';

// The worker loads the tenant/user profile from AiJob; no personal data in payload.
export const recommendationJobPayloadSchema = z.strictObject({
  triggerHash: z.string().regex(/^[a-f0-9]{64}$/),
});
export type RecommendationJobPayload = z.infer<
  typeof recommendationJobPayloadSchema
>;
