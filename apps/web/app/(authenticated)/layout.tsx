import type { CSSProperties, ReactNode } from 'react';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { TopNavbar } from '@/components/top-navbar';
import { OrganizationStatusGate } from '@/components/organization-status-gate';

export default function AuthenticatedLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <OrganizationStatusGate>
      <SidebarProvider style={{ '--sidebar-width': '240px' } as CSSProperties}>
        <a
          href="#main-content"
          className="sr-only fixed top-2 left-2 z-50 rounded-lg bg-card p-3 focus:not-sr-only"
        >
          Skip to content
        </a>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <TopNavbar />
          <div
            id="main-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-7xl flex-1 p-4 outline-none sm:p-6 lg:p-8"
          >
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </OrganizationStatusGate>
  );
}
