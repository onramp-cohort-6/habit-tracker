import { z } from 'zod';

// What a member shares with their organization's coaches and admins.
// FULL_HABITS exists in the data model but is not offered yet.
export const sharingScopeSchema = z.enum([
  'NONE',
  'SUMMARY_ONLY',
  'FULL_HABITS',
]);
export type SharingScope = z.infer<typeof sharingScopeSchema>;
