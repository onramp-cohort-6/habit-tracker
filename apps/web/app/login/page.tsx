'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CadenceLogo } from '@/components/brand/cadence-logo';
import { LIFE_AREA_STYLES } from '@/components/brand/life-areas';
import { CheckEmail } from './_components/check-email';
import { DevAccounts } from './_components/dev-accounts';
import { OrganizationSignupForm } from './_components/organization-signup-form';
import { PersonalSignupForm } from './_components/personal-signup-form';
import { SignInForm } from './_components/sign-in-form';

type View = 'signup' | 'signin' | 'invite';
type Workspace = 'individual' | 'organization';

const HEADINGS: Record<View, { title: string; subtitle: string }> = {
  signup: {
    title: 'Create your workspace',
    subtitle:
      'Start tracking habits privately or set up an organisation program.',
  },
  signin: {
    title: 'Welcome back',
    subtitle: 'Sign in to continue your daily check-ins and AI coaching.',
  },
  invite: {
    title: 'Join your team',
    subtitle: 'Paste your organisation invite link to join privately.',
  },
};

const WORKSPACES: { id: Workspace; label: string }[] = [
  { id: 'individual', label: 'Individual (Personal)' },
  { id: 'organization', label: 'Organisation (HR / Coaching)' },
];

function HeroPanel() {
  return (
    <section className="flex flex-col justify-between gap-8 border-b border-outline-variant bg-gradient-to-br from-surface via-ai-surface to-ai-surface-end p-8 lg:min-h-screen lg:border-r lg:border-b-0 lg:p-12">
      <div className="flex items-center gap-2.5">
        <CadenceLogo size={28} />
        <span className="font-headline text-headline-lg text-on-surface">
          Cadence
        </span>
      </div>

      <div className="flex max-w-lg flex-col gap-6">
        <h1 className="font-headline text-display-md-mobile text-balance text-on-surface lg:text-display-md">
          Build balanced habits across Career, Health, Social, and Learning —
          guided by private AI coaching.
        </h1>

        <ul className="flex flex-wrap gap-2.5" aria-label="Life areas">
          {LIFE_AREA_STYLES.map((area) => (
            <li
              key={area.key}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-label-lg',
                area.pill,
              )}
            >
              <span
                className={cn('h-2.5 w-2.5 rounded-full', area.dot)}
                aria-hidden
              />
              {area.label}
            </li>
          ))}
        </ul>

        <article className="flex flex-col gap-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-label-sm text-ai-accent">
              <Sparkles className="h-4 w-4" aria-hidden />
              AI Weekly Coaching Insight
            </span>
            <span className="rounded-full bg-social-container px-2 py-0.5 text-label-sm text-on-social-container">
              Focus nudge: Social
            </span>
          </div>
          <p className="text-body-md text-pretty text-on-surface-variant">
            “Your Career and Health routines are steady at 82%. Try a 5-minute
            voice note to a friend after dinner to rebuild Social momentum.”
          </p>
        </article>
      </div>

      <p className="text-body-sm text-on-secondary-container">
        Private by default · Multi-tenant ready for teams &amp; universities
      </p>
    </section>
  );
}

function TextButton({
  prompt,
  action,
  onClick,
}: {
  prompt: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <p className="text-body-sm text-on-surface-variant">
      {prompt}{' '}
      <button
        type="button"
        onClick={onClick}
        className="cursor-pointer font-semibold text-on-surface hover:underline focus-visible:outline-2 focus-visible:outline-primary"
      >
        {action}
      </button>
    </p>
  );
}

function LoginContent() {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get('invite') ?? undefined;
  const [view, setView] = useState<View>(inviteToken ? 'invite' : 'signup');
  const [workspace, setWorkspace] = useState<Workspace>('individual');
  const [sentTo, setSentTo] = useState<string | null>(null);

  const heading = HEADINGS[view];

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
      <HeroPanel />

      <main className="flex items-center justify-center bg-surface-container-lowest p-8 lg:min-h-screen lg:p-12">
        <div className="flex w-full max-w-md flex-col gap-6">
          {sentTo ? (
            <CheckEmail email={sentTo} onBack={() => setSentTo(null)} />
          ) : (
            <>
              <header className="flex flex-col gap-1">
                <h2 className="font-headline text-headline-lg text-on-surface">
                  {heading.title}
                </h2>
                <p className="text-body-md text-on-surface-variant">
                  {heading.subtitle}
                </p>
              </header>

              {view === 'signup' && (
                <div
                  role="radiogroup"
                  aria-label="Workspace type"
                  className="grid grid-cols-2 gap-1 rounded-lg border border-outline-variant bg-surface p-1"
                >
                  {WORKSPACES.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={workspace === option.id}
                      onClick={() => setWorkspace(option.id)}
                      className={cn(
                        'cursor-pointer rounded-lg px-3 py-2 text-label-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-primary',
                        workspace === option.id
                          ? 'border border-outline-variant bg-surface-container-lowest text-on-surface shadow-sm'
                          : 'text-on-surface-variant hover:text-on-surface',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}

              {view === 'signin' && <SignInForm onSent={setSentTo} />}
              {view === 'signup' && workspace === 'individual' && (
                <PersonalSignupForm onSent={setSentTo} />
              )}
              {view === 'signup' && workspace === 'organization' && (
                <OrganizationSignupForm onSent={setSentTo} />
              )}
              {view === 'invite' && (
                <PersonalSignupForm
                  withInvite
                  inviteToken={inviteToken}
                  onSent={setSentTo}
                />
              )}

              <DevAccounts />

              <div className="flex flex-col items-center gap-2 border-t border-outline-variant pt-4">
                {view === 'invite' ? (
                  <TextButton
                    prompt="Want a fresh workspace?"
                    action="Create an account"
                    onClick={() => setView('signup')}
                  />
                ) : (
                  <TextButton
                    prompt="Have an organisation invite link?"
                    action="Join your team"
                    onClick={() => setView('invite')}
                  />
                )}
                {view === 'signin' ? (
                  <TextButton
                    prompt="New to Cadence?"
                    action="Create Account"
                    onClick={() => setView('signup')}
                  />
                ) : (
                  <TextButton
                    prompt="Already have an account?"
                    action="Sign In"
                    onClick={() => setView('signin')}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  // useSearchParams needs a Suspense boundary in the App Router
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}
