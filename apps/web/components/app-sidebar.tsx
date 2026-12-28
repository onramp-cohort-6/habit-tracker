'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Building2,
  Check,
  ChevronsUpDown,
  LogOut,
  Plus,
  Settings,
  UserRound,
} from 'lucide-react';
import useSWR from 'swr';
import { toast } from 'sonner';
import type {
  MembershipResponse,
  RecommendationListResponse,
  UserRole,
} from '@repo/contracts';
import { CadenceLogo } from '@/components/brand/cadence-logo';
import { useAuth, useUser } from '@/hooks/use-auth';
import { useMemberships } from '@/hooks/use-memberships';
import {
  APP_NAVIGATION,
  canOpenRoute,
  homeRouteFor,
  isRouteActive,
} from '@/lib/navigation';
import { ApiError, fetcher } from '@/lib/api';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';

const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Platform Admin',
  ORG_ADMIN: 'Admin',
  COACH: 'Coach',
  MEMBER: 'Member',
};

function workspaceName(membership: MembershipResponse): string {
  return membership.organization.type === 'PERSONAL'
    ? 'Personal Workspace'
    : membership.organization.name;
}

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useUser();
  const { logout } = useAuth();
  const { switchWorkspace } = useMemberships();
  const { isMobile, setOpenMobile } = useSidebar();
  const { data: recommendations } = useSWR<RecommendationListResponse>(
    user?.role === 'MEMBER' && user.onboardingCompleted
      ? ['/ai/recommendations', user.id]
      : null,
    ([endpoint]: [string, string]) =>
      fetcher<RecommendationListResponse>(endpoint),
    { revalidateOnFocus: false },
  );
  const pendingSuggestionsCount =
    recommendations?.groups.reduce(
      (sum, group) =>
        sum +
        group.recommendations.filter((item) => item.status === 'PENDING')
          .length,
      0,
    ) ?? 0;
  const navItems = APP_NAVIGATION.filter(
    (item) => user && item.roles.includes(user.role),
  );
  const workspace =
    user?.role === 'SUPER_ADMIN'
      ? 'Platform Administration'
      : user?.organization?.type === 'PERSONAL'
        ? 'Personal Workspace'
        : user?.organization?.name;
  const initials = user?.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const closeMobile = () => setOpenMobile(false);

  async function selectWorkspace(membership: MembershipResponse) {
    if (membership.organizationId === user?.organizationId) return;
    try {
      const updated = await switchWorkspace(membership.organizationId);
      closeMobile();
      toast.success(`Switched to ${workspaceName(membership)}`);
      if (!canOpenRoute(updated.role, pathname)) {
        router.replace(homeRouteFor(updated.role));
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not switch workspace. Please try again.',
      );
    }
  }

  async function signOut() {
    try {
      await logout();
      router.replace('/login');
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not sign out. Please try again.',
      );
    }
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-5 p-4 group-data-[collapsible=icon]:p-2">
        <Link
          href={user ? homeRouteFor(user.role) : '/today'}
          aria-label="Cadence home"
          onClick={closeMobile}
          className="flex h-8 items-center gap-2.5"
        >
          <span className="flex size-8 shrink-0 items-center justify-center">
            <CadenceLogo />
          </span>
          <span className="text-lg font-bold tracking-tight group-data-[collapsible=icon]:hidden">
            Cadence
          </span>
        </Link>

        {user?.role === 'SUPER_ADMIN' ? (
          <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
            <Building2 className="size-4 shrink-0" aria-hidden />
            <span className="truncate" title={workspace}>
              {workspace}
            </span>
          </div>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Switch workspace"
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-2 text-left text-xs transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary group-data-[collapsible=icon]:hidden"
              >
                <Building2
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className="truncate font-medium text-foreground"
                    title={workspace}
                  >
                    {workspace ?? 'Loading workspace…'}
                  </span>
                  {user && (
                    <span className="truncate text-[11px] text-muted-foreground">
                      {ROLE_LABELS[user.role]}
                    </span>
                  )}
                </span>
                <ChevronsUpDown
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side={isMobile ? 'bottom' : 'right'}
              align="start"
              className="w-64"
            >
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Your workspaces
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {user?.memberships.map((membership) => {
                const isActive =
                  membership.organizationId === user.organizationId;
                return (
                  <DropdownMenuItem
                    key={membership.id}
                    onClick={() => void selectWorkspace(membership)}
                    className="flex items-center gap-2"
                  >
                    <Building2
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">
                        {workspaceName(membership)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {ROLE_LABELS[membership.role]}
                      </span>
                    </span>
                    {isActive && (
                      <Check
                        className="size-4 shrink-0 text-primary"
                        aria-hidden
                      />
                    )}
                  </DropdownMenuItem>
                );
              })}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/profile#organizations" onClick={closeMobile}>
                  <Plus aria-hidden />
                  Manage &amp; join organizations
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Main navigation">
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    asChild
                    isActive={isRouteActive(pathname, item.href)}
                    tooltip={item.title}
                    className="h-10 gap-3 rounded-lg text-muted-foreground data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground"
                  >
                    <Link
                      href={item.href}
                      aria-current={
                        isRouteActive(pathname, item.href) ? 'page' : undefined
                      }
                      onClick={closeMobile}
                    >
                      <item.icon aria-hidden />
                      <span className="flex-1 truncate">{item.title}</span>
                      {item.href === '/suggestions' &&
                        pendingSuggestionsCount > 0 && (
                          <span className="ml-auto rounded-full bg-primary-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-on-primary-container group-data-[collapsible=icon]:hidden">
                            {pendingSuggestionsCount}
                          </span>
                        )}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  tooltip="Account menu"
                  aria-label="Account menu"
                >
                  <Avatar className="size-8 shrink-0">
                    <AvatarFallback className="bg-primary-100 text-xs font-semibold text-on-primary-container">
                      {initials || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left group-data-[collapsible=icon]:hidden">
                    <span className="truncate text-sm font-medium">
                      {user?.name ?? 'Your account'}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {user?.timezone ?? 'Loading timezone…'}
                    </span>
                  </span>
                  <ChevronsUpDown
                    className="ml-auto group-data-[collapsible=icon]:hidden"
                    aria-hidden
                  />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side={isMobile ? 'bottom' : 'right'}
                align="end"
                className="w-56"
              >
                {user?.role !== 'SUPER_ADMIN' && (
                  <DropdownMenuItem asChild>
                    <Link href="/profile" onClick={closeMobile}>
                      <UserRound aria-hidden />
                      Profile & Privacy
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link href="/settings" onClick={closeMobile}>
                    <Settings aria-hidden />
                    Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={signOut}>
                  <LogOut aria-hidden />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
