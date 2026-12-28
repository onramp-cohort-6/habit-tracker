'use client';

import { Suspense, useRef, useState } from 'react';
import { FormProvider, useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Sparkles,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  onboardingCompleteRequestSchema,
  type OnboardingCompleteRequest,
  type ProfileResponse,
  type ProfileUpdateRequest,
  type ProfileUpdateResponse,
} from '@repo/contracts';
import { useProfile } from '@/hooks/use-profile';
import { useUser } from '@/hooks/use-auth';
import { ApiError } from '@/lib/api';
import { homeRouteFor } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/cadence/page-header';
import { EmptyState } from '@/components/cadence/empty-state';
import { FormField } from '@/components/forms/form-field';
import { FIELD_INPUT_CLASS } from '@/components/forms/field-styles';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { CoachVisibilityCard } from './coach-visibility-card';
import { OrganizationsCard } from './organizations-card';
import {
  AboutFields,
  GoalFields,
  WellbeingFields,
  RefreshNotice,
  PROFILE_STEPS,
  type ProfileDetailsFields,
} from './profile-fields';

const profileDetailsSchema = onboardingCompleteRequestSchema.omit({
  goals: true,
});

export function ProfileEditor({
  onboarding = false,
}: {
  onboarding?: boolean;
}) {
  const { user } = useUser();
  const { profile, error, mutate, updateProfile, completeOnboarding } =
    useProfile();

  if (error) {
    return (
      <EmptyState
        title="We couldn’t load your profile"
        description="Please try again. Your saved details are safe."
        action={
          <Button variant="outline" onClick={() => void mutate()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (!profile || !user) {
    return (
      <div
        role="status"
        aria-label="Loading profile"
        className="mx-auto w-full max-w-[640px] space-y-4"
      >
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  const destination =
    user.role === 'MEMBER' ? '/suggestions' : homeRouteFor(user.role);

  return (
    <div className="mx-auto w-full max-w-[640px] space-y-6">
      <PageHeader
        title={
          onboarding ? 'Make space for a better everyday' : 'Profile & Privacy'
        }
        description={
          onboarding
            ? 'Let’s shape your Cadence around you.'
            : 'Keep your personal details, wellbeing context, and privacy controls up to date.'
        }
      />
      {onboarding ? (
        <OnboardingForm
          key={`${user.id}-${user.organizationId ?? 'none'}`}
          profile={profile}
          onSave={completeOnboarding}
          destination={destination}
        />
      ) : (
        <EditProfileForm
          key={`${user.id}-${user.organizationId ?? 'none'}`}
          profile={profile}
          onSave={updateProfile}
          destination={destination}
          showGoalsLink={user.role === 'MEMBER'}
        />
      )}
      {!onboarding &&
        user.role === 'MEMBER' &&
        user.organization?.type === 'ORGANIZATION' && <CoachVisibilityCard />}
      {!onboarding && user.role !== 'SUPER_ADMIN' && (
        <Suspense>
          <OrganizationsCard />
        </Suspense>
      )}
    </div>
  );
}

function EditProfileForm({
  profile,
  onSave,
  destination,
  showGoalsLink,
}: {
  profile: ProfileResponse;
  onSave: (values: ProfileUpdateRequest) => Promise<ProfileUpdateResponse>;
  destination: string;
  showGoalsLink: boolean;
}) {
  const form = useForm<ProfileDetailsFields>({
    resolver: zodResolver(profileDetailsSchema),
    defaultValues: {
      dateOfBirth: profile.dateOfBirth ?? '',
      jobTitle: profile.jobTitle ?? '',
      stressLevel: profile.stressLevel ?? 5,
      sleepHours: profile.sleepHours ?? 8,
      timezone:
        !profile.onboardingCompleted && !profile.jobTitle
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : profile.timezone,
      bio: profile.bio ?? '',
      phoneNumber: profile.phoneNumber ?? '',
    },
  });
  const { isSubmitting, errors } = form.formState;

  async function save(values: ProfileDetailsFields) {
    try {
      const result = await onSave(values);
      form.reset(values);
      toast.success(
        result.refreshQueued
          ? 'Refreshing your suggestions…'
          : 'Profile saved.',
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not save your profile. Please try again.',
      );
    }
  }

  return (
    <FormProvider {...form}>
      <form noValidate className="space-y-6" onSubmit={form.handleSubmit(save)}>
        <fieldset
          disabled={isSubmitting}
          className="space-y-7 rounded-xl border bg-card p-5 sm:p-7"
        >
          <section aria-label="About you" className="space-y-4">
            <h2 className="text-base font-semibold">About you</h2>
            <AboutFields />
          </section>
          <section aria-label="Your wellbeing" className="space-y-4">
            <h2 className="text-base font-semibold">Your wellbeing</h2>
            <WellbeingFields />
          </section>
          <section aria-label="Additional details" className="space-y-5">
            <FormField
              id="phoneNumber"
              label="Phone number"
              type="tel"
              autoComplete="tel"
              optional
              maxLength={40}
              error={errors.phoneNumber?.message}
              {...form.register('phoneNumber')}
            />
            <div className="space-y-1.5">
              <Label htmlFor="bio">
                Bio{' '}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <textarea
                id="bio"
                rows={3}
                maxLength={2000}
                aria-invalid={!!errors.bio}
                aria-describedby={errors.bio ? 'bio-error' : undefined}
                className={cn(
                  FIELD_INPUT_CLASS,
                  'w-full resize-y border outline-none',
                )}
                {...form.register('bio')}
              />
              {errors.bio && (
                <p id="bio-error" className="text-sm text-error">
                  {errors.bio.message}
                </p>
              )}
            </div>
          </section>
        </fieldset>
        {showGoalsLink && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-5 py-4">
            <div className="flex items-center gap-3">
              <Target className="size-4 shrink-0 text-primary" aria-hidden />
              <p className="text-sm text-muted-foreground">
                Looking for your goals? Manage them on the Goals page.
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/goals">
                Manage goals
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          </div>
        )}
        <RefreshNotice profilePage />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {destination === '/suggestions' ? (
            <Button variant="ghost" asChild>
              <Link href="/suggestions">
                View suggestions
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            className="h-auto min-h-10 whitespace-normal"
          >
            {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
            {isSubmitting ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}

function OnboardingForm({
  profile,
  onSave,
  destination,
}: {
  profile: ProfileResponse;
  onSave: (values: OnboardingCompleteRequest) => Promise<ProfileUpdateResponse>;
  destination: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useForm<OnboardingCompleteRequest>({
    resolver: zodResolver(onboardingCompleteRequestSchema),
    defaultValues: {
      dateOfBirth: profile.dateOfBirth ?? '',
      jobTitle: profile.jobTitle ?? '',
      goals: profile.goals,
      stressLevel: profile.stressLevel ?? 5,
      sleepHours: profile.sleepHours ?? 8,
      timezone:
        !profile.onboardingCompleted && !profile.jobTitle
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : profile.timezone,
      bio: profile.bio ?? '',
      phoneNumber: profile.phoneNumber ?? '',
    },
  });
  const { isSubmitting } = form.formState;

  function goToStep(next: number) {
    setStep(next);
    heading.current?.focus();
  }

  async function save(values: OnboardingCompleteRequest) {
    try {
      await onSave(values);
      router.replace(destination);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not save your profile. Please try again.',
      );
    }
  }

  function showInvalidStep(invalid: FieldErrors<OnboardingCompleteRequest>) {
    const first = PROFILE_STEPS.findIndex((item) =>
      item.fields.some((field) => invalid[field]),
    );
    if (first >= 0) goToStep(first);
  }

  return (
    <FormProvider {...form}>
      <form
        noValidate
        className="space-y-6"
        onSubmit={async (event) => {
          if (step < 2) {
            event.preventDefault();
            if (
              await form.trigger([...PROFILE_STEPS[step]!.fields], {
                shouldFocus: true,
              })
            )
              goToStep(step + 1);
          } else {
            await form.handleSubmit(save, showInvalidStep)(event);
          }
        }}
      >
        <nav aria-label="Onboarding progress" className="space-y-3">
          <p className="text-sm font-semibold text-primary">
            Step {step + 1} of 3
          </p>
          <ol className="grid grid-cols-3 gap-3">
            {PROFILE_STEPS.map((item, index) => (
              <li
                key={item.title}
                aria-current={index === step ? 'step' : undefined}
                className={cn(
                  'space-y-2 text-xs text-muted-foreground',
                  index <= step && 'text-on-primary-container',
                )}
              >
                <div
                  className={cn(
                    'h-1.5 rounded-full bg-muted',
                    index <= step && 'bg-primary',
                  )}
                />
                <span className="flex items-center gap-1">
                  {index < step && <Check className="size-3" aria-hidden />}
                  {item.title}
                </span>
              </li>
            ))}
          </ol>
        </nav>
        <fieldset
          disabled={isSubmitting}
          className="space-y-7 rounded-xl border bg-card p-5 sm:p-7"
        >
          <div className="space-y-2">
            <h2
              ref={heading}
              tabIndex={-1}
              className="text-xl font-bold tracking-tight outline-none"
            >
              {PROFILE_STEPS[step]!.title}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {PROFILE_STEPS[step]!.description}
            </p>
          </div>
          {step === 0 && (
            <section aria-label="About you" className="space-y-4">
              <AboutFields />
            </section>
          )}
          {step === 1 && (
            <section aria-label="Your goals" className="space-y-4">
              <GoalFields />
            </section>
          )}
          {step === 2 && (
            <section aria-label="Your wellbeing" className="space-y-4">
              <WellbeingFields />
            </section>
          )}
        </fieldset>
        <RefreshNotice />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={step === 0 || isSubmitting}
            onClick={() => goToStep(step - 1)}
          >
            <ArrowLeft aria-hidden />
            Back
          </Button>
          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            className="h-auto min-h-10 whitespace-normal"
          >
            {isSubmitting ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : step === 2 ? (
              <Sparkles aria-hidden />
            ) : null}
            {isSubmitting
              ? 'Saving…'
              : step === 2
                ? 'Save & Generate My Habits'
                : 'Continue'}
            {step < 2 && <ArrowRight aria-hidden />}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}
