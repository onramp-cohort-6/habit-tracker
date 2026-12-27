import {
  Building2,
  CalendarCheck,
  LayoutDashboard,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Target,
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
// Habits and check-ins belong to members only: coaches and admins see
// anonymised aggregates in the Coach Console instead (Docs/02, OHT-15)
const MEMBER_ROLES = ['MEMBER'] as const;

export const APP_NAVIGATION: readonly NavItem[] = [
  {
    title: 'Today',
    href: '/today',
    icon: CalendarCheck,
    roles: MEMBER_ROLES,
  },
  {
    title: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
    roles: MEMBER_ROLES,
  },
  {
    title: 'Habits',
    href: '/habits',
    icon: ListChecks,
    roles: MEMBER_ROLES,
  },
  {
    title: 'Goals',
    href: '/goals',
    icon: Target,
    roles: MEMBER_ROLES,
  },
  {
    title: 'AI Suggestions',
    href: '/suggestions',
    icon: Sparkles,
    roles: MEMBER_ROLES,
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

/** Where each role lands after sign-in or when it opens a page it can't use. */
export function homeRouteFor(role: UserRole) {
  if (role === 'SUPER_ADMIN') return '/organizations';
  if (role === 'COACH' || role === 'ORG_ADMIN') return '/coach';
  return '/today';
}

/** False when `pathname` is a nav section that `role` may not open. */
export function canOpenRoute(role: UserRole, pathname: string) {
  const section = APP_NAVIGATION.find((item) =>
    isRouteActive(pathname, item.href),
  );
  return !section || section.roles.includes(role);
}

export function getPageTitle(pathname: string) {
  if (pathname === '/onboarding') return 'Welcome to Cadence';
  if (pathname === '/settings') return 'Settings';
  if (pathname === '/coach') return 'Program Overview';
  if (pathname === '/coach/members') return 'Members';
  if (pathname.startsWith('/coach/members/')) return 'Member Detail';
  if (pathname === '/coach/templates') return 'Goal Templates';
  if (pathname === '/coach/adjustments') return 'Adjustment Queue';
  if (pathname === '/coach/insights') return 'Program Insights';
  if (pathname === '/coach/invites') return 'Team Invites';
  return (
    APP_NAVIGATION.find((item) => isRouteActive(pathname, item.href))?.title ??
    'Cadence'
  );
}
