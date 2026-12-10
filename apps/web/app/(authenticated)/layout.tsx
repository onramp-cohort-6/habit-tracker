'use client';

import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { TopNavbar } from '@/components/top-navbar';
import { OrganizationStatusGate } from '@/components/organization-status-gate';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <OrganizationStatusGate>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <TopNavbar />
          <main className="flex-1 bg-gray-50 p-6">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </OrganizationStatusGate>
  );
}
