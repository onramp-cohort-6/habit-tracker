'use client';

import type { CSSProperties, ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { TopNavbar } from '@/components/top-navbar';
import { OrganizationStatusGate } from '@/components/organization-status-gate';
import { OnboardingGate } from '@/components/onboarding-gate';
import { HabitModalProvider } from '@/components/habits/habit-modal-context';
import { RoleRouteGuard } from '@/components/role-route-guard';
import { MobileBottomNav } from '@/components/mobile-bottom-nav';
import { isRouteActive } from '@/lib/navigation';

// These pages render their own header bar and span the full content width.
const FULL_BLEED_ROUTES = ['/today', '/dashboard', '/habits', '/goals'];

export default function AuthenticatedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isFullBleedPage = FULL_BLEED_ROUTES.some((route) =>
    isRouteActive(pathname, route),
  );

  return (
    <OrganizationStatusGate>
      <OnboardingGate>
        <HabitModalProvider>
          <SidebarProvider
            style={{ '--sidebar-width': '240px' } as CSSProperties}
          >
            <a
              href="#main-content"
              className="sr-only fixed top-2 left-2 z-50 rounded-lg bg-card p-3 focus:not-sr-only"
            >
              Skip to content
            </a>
            <AppSidebar />
            <SidebarInset className="min-w-0">
              {isFullBleedPage ? (
                <div
                  id="main-content"
                  tabIndex={-1}
                  className="flex min-h-screen flex-1 flex-col bg-surface pb-20 outline-none md:pb-0"
                >
                  <RoleRouteGuard>{children}</RoleRouteGuard>
                </div>
              ) : (
                <>
                  <TopNavbar />
                  <div
                    id="main-content"
                    tabIndex={-1}
                    className="mx-auto w-full max-w-7xl flex-1 p-4 pb-24 outline-none sm:p-6 lg:p-8 md:pb-8"
                  >
                    <RoleRouteGuard>{children}</RoleRouteGuard>
                  </div>
                </>
              )}
              <MobileBottomNav />
            </SidebarInset>
          </SidebarProvider>
        </HabitModalProvider>
      </OnboardingGate>
    </OrganizationStatusGate>
  );
}
