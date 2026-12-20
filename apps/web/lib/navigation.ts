import {
  Building2,
  CalendarCheck,
  LayoutDashboard,
  ListChecks,
  ShieldCheck,
  Sparkles,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '@repo/contracts';

type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  roles: readonly UserRole[];
};

const WORKSPACE_ROLES = ['MEMBER', 'COACH', 'ORG_ADMIN'] as const;

export const APP_NAVIGATION: readonly NavItem[] = [
  {
    title: 'Today',
    href: '/today',
    icon: CalendarCheck,
    roles: WORKSPACE_ROLES,
  },
  {
    title: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
    roles: WORKSPACE_ROLES,
  },
  {
    title: 'Habits',
    href: '/habits',
    icon: ListChecks,
    roles: WORKSPACE_ROLES,
  },
  {
    title: 'AI Suggestions',
    href: '/suggestions',
    icon: Sparkles,
    roles: WORKSPACE_ROLES,
  },
  {
    title: 'Profile & Privacy',
    href: '/profile',
    icon: UserRound,
    roles: WORKSPACE_ROLES,
  },
  {
    title: 'Coach Console',
    href: '/coach',
    icon: ShieldCheck,
    roles: ['COACH', 'ORG_ADMIN'],
  },
  {
    title: 'Organizations',
    href: '/organizations',
    icon: Building2,
    roles: ['SUPER_ADMIN'],
  },
];

export function isRouteActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function getPageTitle(pathname: string) {
  if (pathname === '/onboarding') return 'Welcome to Cadence';
  if (pathname === '/settings') return 'Settings';
  if (pathname === '/coach') return 'Program Overview';
  if (pathname === '/coach/insights') return 'Program Insights';
  if (pathname === '/coach/invites') return 'Team Invites';
  return (
    APP_NAVIGATION.find((item) => isRouteActive(pathname, item.href))?.title ??
    'Cadence'
  );
}
