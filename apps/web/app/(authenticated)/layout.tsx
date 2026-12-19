'use client';

import { usePathname } from 'next/navigation';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { TopNavbar } from '@/components/top-navbar';
import { OrganizationStatusGate } from '@/components/organization-status-gate';
import { HabitModalProvider } from '@/components/habits/habit-modal-context';

const FULL_BLEED_ROUTES = ['/today', '/dashboard', '/habits'];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  // The coach console has its own shell (app/(authenticated)/coach/layout.tsx)
  if (pathname.startsWith('/coach')) {
    return <OrganizationStatusGate>{children}</OrganizationStatusGate>;
  }

  const isFullBleedPage = FULL_BLEED_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  return (
    <OrganizationStatusGate>
      <HabitModalProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset className="min-w-0 bg-surface">
            {isFullBleedPage ? (
              <div className="flex min-h-screen flex-1 flex-col bg-surface">
                {children}
              </div>
            ) : (
              <>
                <TopNavbar />
                <main className="flex-1 bg-surface p-6">{children}</main>
              </>
            )}
          </SidebarInset>
        </SidebarProvider>
      </HabitModalProvider>
    </OrganizationStatusGate>
  );
}
