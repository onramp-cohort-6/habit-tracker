'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Users } from 'lucide-react';
import { registerRequestSchema, type RegisterRequest } from '@repo/contracts';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { FormField } from './form-field';
import { SubmitButton, toastAuthError } from './submit-button';

type PersonalSignupFormProps = {
  /** Token from /login?invite=<token>; joins that organization instead. */
  inviteToken?: string;
  onSent: (email: string) => void;
};

/** Accepts a whole invite link or just its token. Empty means "no invite". */
function toInviteToken(value: unknown): string | undefined {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return undefined;
  try {
    return new URL(text).searchParams.get('invite') ?? text;
  } catch {
    return text;
  }
}

export function PersonalSignupForm({
  inviteToken,
  onSent,
}: PersonalSignupFormProps) {
  const { register: registerAccount } = useAuth();
  const [showInviteField, setShowInviteField] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterRequest>({
    resolver: zodResolver(registerRequestSchema),
    defaultValues: { inviteToken },
  });

  const onSubmit = async (data: RegisterRequest) => {
    try {
      await registerAccount(data);
      onSent(data.email);
    } catch (error) {
      toastAuthError(error);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      {inviteToken && (
        <p className="flex items-center gap-2 rounded-[10px] bg-primary-100 px-4 py-3 text-sm font-medium text-gray-900">
          <Users className="h-4 w-4 text-primary-base" aria-hidden />
          You&apos;re joining your team with an invite link.
        </p>
      )}
      <FormField
        id="signup-name"
        label="Full Name"
        autoComplete="name"
        placeholder="Your name"
        error={errors.name?.message}
        {...register('name')}
      />
      <FormField
        id="signup-email"
        label="Email Address"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        error={errors.email?.message}
        {...register('email')}
      />
      {!inviteToken && showInviteField && (
        <FormField
          id="signup-invite"
          label="Invite link"
          optional
          placeholder="Paste the invite link from your email"
          error={errors.inviteToken?.message}
          {...register('inviteToken', { setValueAs: toInviteToken })}
        />
      )}
      <SubmitButton isSubmitting={isSubmitting} />
      {!inviteToken && !showInviteField && (
        <Button
          type="button"
          variant="link"
          onClick={() => setShowInviteField(true)}
          className="w-full text-gray-600"
        >
          Have an organisation invite link? Join your team
        </Button>
      )}
    </form>
  );
}
