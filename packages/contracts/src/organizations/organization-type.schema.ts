import { z } from 'zod';

// PERSONAL: 1-member workspace from personal signup. ORGANIZATION: company/program.
export const organizationTypeSchema = z.enum(['PERSONAL', 'ORGANIZATION']);
export type OrganizationType = z.infer<typeof organizationTypeSchema>;
