'use client';

import { Suspense, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CheckEmail } from './_components/check-email';
import { OrganizationSignupForm } from './_components/organization-signup-form';
import { PersonalSignupForm } from './_components/personal-signup-form';
import { DevAccounts } from './_components/dev-accounts';
import { SignInForm } from './_components/sign-in-form';

const MODES = [
  { id: 'signin', label: 'Sign In', title: 'Sign in to Cadence' },
  { id: 'signup', label: 'Personal Sign Up', title: 'Create your account' },
  {
    id: 'organization',
    label: 'Organisation Setup',
    title: 'Set up your organisation',
  },
] as const;

type Mode = (typeof MODES)[number]['id'];

const LIFE_AREAS = [
  { name: 'Career', className: 'bg-[#3B82F6]' },
  { name: 'Health', className: 'bg-[#10B981]' },
  { name: 'Social', className: 'bg-[#F59E0B]' },
  { name: 'Learning', className: 'bg-[#8B5CF6]' },
];

function HeroPanel() {
  return (
    <div className="relative hidden w-1/2 flex-col justify-between bg-gradient-to-br from-gray-900 via-gray-900 to-primary-base/60 px-12.5 py-15 lg:flex">
      <div className="flex items-center gap-2.5">
        <span className="text-2xl text-primary-base" aria-hidden>
          ✦
        </span>
        <span className="text-xl font-semibold text-white">Cadence</span>
      </div>

      <div className="flex flex-col gap-8">
        <h1 className="text-5xl font-bold leading-[1.2] tracking-[-0.5px] text-white">
          Build balanced habits across Career, Health, Social, and Learning.
        </h1>
        <p className="text-lg leading-normal text-gray-300">
          Guided by private AI coaching. Your habits stay yours.
        </p>

        <ul className="flex flex-wrap gap-2" aria-label="Life areas">
          {LIFE_AREAS.map((area) => (
            <li
              key={area.name}
              className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium text-white"
            >
              <span
                className={cn('h-2 w-2 rounded-full', area.className)}
                aria-hidden
              />
              {area.name}
            </li>
          ))}
        </ul>

        <div className="max-w-md rounded-xl border border-white/10 bg-white/5 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-primary-300">
            <Sparkles className="h-4 w-4" aria-hidden />
            Weekly insight
          </p>
          <p className="mt-2 text-sm leading-[1.6] text-gray-200">
            Health was your strongest area this week. Learning slipped on busy
            days, so try a 10-minute version on Tuesdays and Thursdays.
          </p>
        </div>
      </div>
    </div>
  );
}

function LoginContent() {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get('invite') ?? undefined;
  const [mode, setMode] = useState<Mode>(inviteToken ? 'signup' : 'signin');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const tabRefs = useRef<Record<Mode, HTMLButtonElement | null>>({
    signin: null,
    signup: null,
    organization: null,
  });

  // Arrow keys move between tabs, as in the WAI-ARIA tabs pattern
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const index = MODES.findIndex((m) => m.id === mode);
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = MODES[(index + step + MODES.length) % MODES.length]!.id;
    setMode(next);
    tabRefs.current[next]?.focus();
  };

  const current = MODES.find((m) => m.id === mode)!;

  return (
    <div className="flex min-h-screen bg-white">
      <HeroPanel />

      <div className="relative flex w-full flex-col justify-between lg:w-1/2">
        <div className="flex flex-1 items-center justify-center px-6 py-12">
          <div className="flex w-full max-w-120 flex-col items-center gap-8">
            {sentTo ? (
              <CheckEmail email={sentTo} onBack={() => setSentTo(null)} />
            ) : (
              <>
                <div
                  role="tablist"
                  aria-label="Choose how to continue"
                  className="grid w-full grid-cols-3 gap-1 rounded-[10px] bg-gray-200 p-1"
                >
                  {MODES.map((m) => (
                    <button
                      key={m.id}
                      ref={(el) => {
                        tabRefs.current[m.id] = el;
                      }}
                      id={`tab-${m.id}`}
                      type="button"
                      role="tab"
                      aria-selected={mode === m.id}
                      aria-controls={`panel-${m.id}`}
                      tabIndex={mode === m.id ? 0 : -1}
                      onClick={() => setMode(m.id)}
                      onKeyDown={onTabKeyDown}
                      className={cn(
                        'rounded-lg px-2 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary-base',
                        mode === m.id
                          ? 'bg-white text-gray-900 shadow-sm'
                          : 'text-gray-600 hover:text-gray-900',
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div
                  id={`panel-${mode}`}
                  role="tabpanel"
                  aria-labelledby={`tab-${mode}`}
                  className="flex w-full flex-col gap-6"
                >
                  <h2 className="text-center text-2xl font-bold leading-[1.3] text-gray-900">
                    {inviteToken && mode === 'signup'
                      ? 'Join your team'
                      : current.title}
                  </h2>
                  {mode === 'signin' && <SignInForm onSent={setSentTo} />}
                  {mode === 'signup' && (
                    <PersonalSignupForm
                      inviteToken={inviteToken}
                      onSent={setSentTo}
                    />
                  )}
                  {mode === 'organization' && (
                    <OrganizationSignupForm onSent={setSentTo} />
                  )}
                </div>

                <p className="text-center text-sm font-medium leading-[1.6] text-gray-600">
                  We&apos;ll email you a magic link to sign in instantly.
                  <br />
                  No password required.
                </p>

                <DevAccounts />
              </>
            )}
          </div>
        </div>

        <footer className="px-6 py-6">
          <p className="text-center text-sm font-medium leading-[1.6] text-gray-600">
            © {new Date().getFullYear()} Cadence. All rights reserved.
          </p>
        </footer>
      </div>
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
