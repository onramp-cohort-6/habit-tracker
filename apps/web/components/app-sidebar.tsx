'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import {
  Building2,
  CheckCircle2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  PanelLeft,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { CadenceLogo } from '@/components/brand/cadence-logo';
import { useAuth, useUser } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';

interface NavItem {
  title: string;
  url: string;
  icon: LucideIcon;
  disabled?: boolean;
}

const memberNavItems: NavItem[] = [
  {
    title: 'Today',
    url: '/today',
    icon: CheckCircle2,
  },
  {
    title: 'Dashboard',
    url: '/dashboard',
    icon: LayoutDashboard,
  },
  {
    title: 'Habits',
    url: '/habits',
    icon: ListChecks,
  },
  {
    title: 'AI Suggestions',
    url: '/suggestions',
    icon: Sparkles,
    disabled: true,
  },
  {
    title: 'Profile & Privacy',
    url: '/settings',
    icon: Settings,
  },
];

const superAdminNavItems: NavItem[] = [
  {
    title: 'Organizations',
    url: '/organizations',
    icon: Building2,
  },
  {
    title: 'Settings',
    url: '/settings',
    icon: Settings,
  },
];

function getInitials(name?: string | null, email?: string) {
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    }
    return name.charAt(0).toUpperCase();
  }
  return email?.charAt(0).toUpperCase() || 'U';
}

export function AppSidebar() {
  const pathname = usePathname();
  const { logout } = useAuth();
  const { user } = useUser({ redirectOnUnauthenticated: false });
  const { toggleSidebar, state } = useSidebar();

  const collapsed = state === 'collapsed';
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const canOpenCoachConsole =
    user?.role === 'ORG_ADMIN' || user?.role === 'COACH';
  const mainNavItems = isSuperAdmin ? superAdminNavItems : memberNavItems;

  const workspaceLabel = isSuperAdmin
    ? 'Platform Admin'
    : user?.organization?.type === 'PERSONAL'
      ? 'Personal Workspace'
      : user?.organization?.name || 'Workspace';

  const browserTimezone =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : 'UTC';

  const isActive = (url: string) => {
    if (url === '/dashboard' || url === '/today' || url === '/habits') {
      return pathname === url;
    }
    return pathname.startsWith(url);
  };

  return (
    <Sidebar
      collapsible="icon"
      className="border-r border-outline-variant bg-surface-container-lowest"
    >
      <SidebarHeader className="gap-3 px-4 pt-5 pb-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <Link
            href={isSuperAdmin ? '/organizations' : '/today'}
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <CadenceLogo size={24} />
            {!collapsed && (
              <span className="font-headline text-headline-md whitespace-nowrap text-on-surface">
                Cadence
              </span>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="shrink-0 cursor-pointer rounded p-1 text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface"
            >
              <PanelLeft className="h-[18px] w-[18px]" aria-hidden />
            </button>
          )}
        </div>
        {!collapsed && (
          <div className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-2.5 py-1">
            <UserRound
              className="h-3.5 w-3.5 shrink-0 text-on-secondary-container"
              aria-hidden
            />
            <span className="truncate font-body text-label-sm text-on-secondary-container">
              {workspaceLabel}
            </span>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className="overflow-x-hidden px-3 pt-2">
        <SidebarGroup className="p-0">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {mainNavItems.map((item) => {
                const active = !item.disabled && isActive(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild={!item.disabled}
                      isActive={active}
                      disabled={item.disabled}
                      tooltip={item.title}
                      className={cn(
                        'h-10 gap-3 rounded px-3 font-body transition-colors duration-state-change',
                        item.disabled && 'cursor-not-allowed opacity-60',
                        active
                          ? 'bg-surface-container-low text-label-lg font-semibold text-on-surface hover:bg-surface-container-low hover:text-on-surface'
                          : 'text-body-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface',
                      )}
                    >
                      {item.disabled ? (
                        <div className="flex w-full items-center gap-3">
                          <item.icon
                            className="h-[19px] w-[19px] shrink-0 text-on-surface-variant"
                            aria-hidden
                          />
                          {!collapsed && (
                            <>
                              <span className="whitespace-nowrap">
                                {item.title}
                              </span>
                              <span className="ml-auto rounded bg-surface-container-low px-1.5 py-0.5 text-[10px] leading-4 font-semibold text-on-surface-variant">
                                Soon
                              </span>
                            </>
                          )}
                        </div>
                      ) : (
                        <Link href={item.url}>
                          <item.icon
                            className="h-[19px] w-[19px] shrink-0"
                            aria-hidden
                          />
                          <span className="whitespace-nowrap">
                            {item.title}
                          </span>
                        </Link>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}

              {canOpenCoachConsole && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    tooltip="Coach Console"
                    className="mt-2 h-10 gap-3 rounded bg-primary-container/50 px-3 font-body text-label-lg text-on-primary-container transition-colors hover:bg-primary-container hover:text-on-primary-container"
                  >
                    <Link href="/coach/invites">
                      <ShieldCheck
                        className="h-[19px] w-[19px] shrink-0"
                        aria-hidden
                      />
                      <span className="whitespace-nowrap">Coach Console</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-outline-variant p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
              <span className="font-body text-label-sm">
                {getInitials(user?.name, user?.email)}
              </span>
            </div>
            {!collapsed && (
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-body text-label-lg text-on-surface">
                  {user?.name || user?.email?.split('@')[0] || 'User'}
                </span>
                <span className="truncate font-mono text-label-sm tabular-nums text-on-surface-variant">
                  {browserTimezone}
                </span>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={() => logout()}
              title="Sign out"
              aria-label="Sign out"
              className="shrink-0 cursor-pointer rounded p-1.5 text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface"
            >
              <LogOut className="h-[17px] w-[17px]" aria-hidden />
            </button>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
