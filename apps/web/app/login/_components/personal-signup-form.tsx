'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerRequestSchema, type RegisterRequest } from '@repo/contracts';
import { useAuth } from '@/hooks/use-auth';
import { FormField } from '@/components/forms/form-field';
import { SubmitButton, toastAuthError } from './submit-button';

type PersonalSignupFormProps = {
  /** Shows the invite field: the account joins that organization instead. */
  withInvite?: boolean;
  /** Token from /login?invite=<token>, pre-filled into the invite field. */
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
  withInvite = false,
  inviteToken,
  onSent,
}: PersonalSignupFormProps) {
  const { register: registerAccount } = useAuth();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterRequest>({
    resolver: zodResolver(registerRequestSchema),
    defaultValues: { inviteToken: withInvite ? inviteToken : undefined },
  });

  const onSubmit = async (data: RegisterRequest) => {
    if (withInvite && !data.inviteToken) {
      setError('inviteToken', {
        message: 'Paste the invite link you received',
      });
      return;
    }
    try {
      await registerAccount(data);
      onSent(data.email);
    } catch (error) {
      toastAuthError(error);
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="flex flex-col gap-4"
      noValidate
    >
      <FormField
        id="signup-name"
        label="Full Name"
        autoComplete="name"
        placeholder="Maya Lin"
        error={errors.name?.message}
        {...register('name')}
      />
      {withInvite && (
        <FormField
          id="signup-invite"
          label="Organisation Invite Link"
          placeholder="Paste the link from your invite email"
          className="font-mono"
          error={errors.inviteToken?.message}
          {...register('inviteToken', { setValueAs: toInviteToken })}
        />
      )}
      <FormField
        id="signup-email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="maya@company.com"
        error={errors.email?.message}
        {...register('email')}
      />
      <SubmitButton
        isSubmitting={isSubmitting}
        label={withInvite ? 'Join Workspace' : 'Create Account'}
      />
    </form>
  );
}
