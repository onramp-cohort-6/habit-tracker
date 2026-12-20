'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Building2,
  ChevronsUpDown,
  LogOut,
  Settings,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { CadenceLogo } from '@/components/brand/cadence-logo';
import { useAuth, useUser } from '@/hooks/use-auth';
import { APP_NAVIGATION, isRouteActive } from '@/lib/navigation';
import { ApiError } from '@/lib/api';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useUser();
  const { logout } = useAuth();
  const { isMobile, setOpenMobile } = useSidebar();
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
          href={user?.role === 'SUPER_ADMIN' ? '/organizations' : '/today'}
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
        <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
          <Building2 className="size-4 shrink-0" aria-hidden />
          <span className="truncate" title={workspace}>
            {workspace ?? 'Loading workspace…'}
          </span>
        </div>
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
                      <span>{item.title}</span>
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
