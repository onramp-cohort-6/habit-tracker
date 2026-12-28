'use client';

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { Globe, Loader2, LogOut, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import {
  accountSettingsUpdateRequestSchema,
  type AccountSettingsUpdateRequest,
  type UserResponse,
  type UserRole,
} from '@repo/contracts';
import { EmptyState } from '@/components/cadence/empty-state';
import { PageHeader } from '@/components/cadence/page-header';
import { FormField } from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth, useUser } from '@/hooks/use-auth';
import { ApiError } from '@/lib/api';

const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Platform Admin',
  ORG_ADMIN: 'Organization Admin',
  COACH: 'Coach',
  MEMBER: 'Member',
};

const FALLBACK_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Beirut',
  'Asia/Dubai',
  'Asia/Tokyo',
  'Pacific/Auckland',
];

function getSupportedTimezones(): string[] {
  try {
    if (typeof Intl.supportedValuesOf === 'function') {
      const zones = Intl.supportedValuesOf('timeZone');
      if (zones.length > 0) return zones;
    }
  } catch {
    // Fall back to common zones below if runtime lacks supportedValuesOf
  }
  return FALLBACK_TIMEZONES;
}

function getOrganizationLabel(user: UserResponse): string {
  if (user.role === 'SUPER_ADMIN') return 'Platform Administration';
  if (user.organization?.type === 'PERSONAL') return 'Personal Workspace';
  return user.organization?.name ?? 'None';
}

function TimezoneForm({
  currentTimezone,
  onSave,
}: {
  currentTimezone: string;
  onSave: (values: AccountSettingsUpdateRequest) => Promise<UserResponse>;
}) {
  const timezones = useMemo(() => getSupportedTimezones(), []);
  const form = useForm<AccountSettingsUpdateRequest>({
    resolver: zodResolver(accountSettingsUpdateRequestSchema),
    defaultValues: {
      timezone: currentTimezone,
    },
  });
  const { isSubmitting, isDirty, errors } = form.formState;

  async function onSubmit(values: AccountSettingsUpdateRequest) {
    try {
      const updated = await onSave(values);
      form.reset({ timezone: updated.timezone });
      toast.success('Time zone updated.');
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not update your time zone. Please try again.',
      );
    }
  }

  function useBrowserTimezone() {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!detected) return;
    form.setValue('timezone', detected, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <FormField
        id="timezone"
        label="Time zone"
        list="iana-timezones"
        placeholder="Asia/Beirut"
        autoComplete="off"
        error={errors.timezone?.message}
        {...form.register('timezone')}
      />
      <datalist id="iana-timezones">
        {timezones.map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Your time zone sets which day Today and your check-ins show. Use an IANA
        name such as Asia/Beirut or America/New_York.
      </p>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" disabled={isSubmitting || !isDirty}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          {isSubmitting ? 'Saving…' : 'Save time zone'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isSubmitting}
          onClick={useBrowserTimezone}
        >
          Use browser time zone
        </Button>
      </div>
    </form>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, isLoading, error, mutate } = useUser();
  const { updateSettings, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
      router.replace('/login');
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : 'Could not sign out. Please try again.',
      );
      setSigningOut(false);
    }
  }

  if (error && !user) {
    return (
      <EmptyState
        title="We couldn’t load your settings"
        description="Please try again. Your account details are safe."
        action={
          <Button variant="outline" onClick={() => void mutate()}>
            Try again
          </Button>
        }
      />
    );
  }

  if (isLoading || !user) {
    return (
      <div
        role="status"
        aria-label="Loading settings"
        className="mx-auto w-full max-w-[640px] space-y-4"
      >
        <Skeleton className="h-16" />
        <Skeleton className="h-48" />
        <Skeleton className="h-44" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[640px] space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your account details, time zone, and session."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <UserRound className="size-4 text-muted-foreground" aria-hidden />
            Account details
          </CardTitle>
          <CardDescription>
            These details are managed by your account and workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                Name
              </dt>
              <dd className="text-sm font-medium text-foreground">
                {user.name}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                Email
              </dt>
              <dd className="break-all text-sm font-medium text-foreground">
                {user.email}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                Role
              </dt>
              <dd className="text-sm font-medium text-foreground">
                {ROLE_LABELS[user.role]}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                Organization
              </dt>
              <dd className="text-sm font-medium text-foreground">
                {getOrganizationLabel(user)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Globe className="size-4 text-muted-foreground" aria-hidden />
            Time zone
          </CardTitle>
          <CardDescription>
            Choose the time zone used to determine your current day.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TimezoneForm
            key={`${user.id}-${user.timezone}`}
            currentTimezone={user.timezone}
            onSave={updateSettings}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-semibold">Session</CardTitle>
          <CardDescription>
            Sign out of Cadence on this browser.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="outline"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
          >
            {signingOut ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <LogOut aria-hidden />
            )}
            {signingOut ? 'Signing out…' : 'Sign out'}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
