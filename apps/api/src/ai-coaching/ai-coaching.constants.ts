export const AI_COACHING_QUEUE = 'ai-coaching';
export const AI_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: true,
  removeOnFail: { age: 86_400, count: 1000 },
} as const;
