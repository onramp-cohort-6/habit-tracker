import { z } from 'zod';

// The four logo colors a person can choose for the sidebar
export const sidebarColorSchema = z.enum(['BLUE', 'GREEN', 'AMBER', 'PURPLE']);
export type SidebarColor = z.infer<typeof sidebarColorSchema>;
