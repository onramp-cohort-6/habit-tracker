'use client';

import { usePathname } from 'next/navigation';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { TopNavbar } from '@/components/top-navbar';
import { OrganizationStatusGate } from '@/components/organization-status-gate';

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

  return (
    <OrganizationStatusGate>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <TopNavbar />
          <main className="flex-1 bg-surface p-6">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </OrganizationStatusGate>
  );
}
