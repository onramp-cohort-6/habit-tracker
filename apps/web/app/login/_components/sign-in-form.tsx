'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { magicLinkRequestSchema, type MagicLinkRequest } from '@repo/contracts';
import { useAuth } from '@/hooks/use-auth';
import { FormField } from '@/components/forms/form-field';
import { SubmitButton, toastAuthError } from './submit-button';

export function SignInForm({ onSent }: { onSent: (email: string) => void }) {
  const { requestMagicLink } = useAuth();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<MagicLinkRequest>({
    resolver: zodResolver(magicLinkRequestSchema),
  });

  const onSubmit = async (data: MagicLinkRequest) => {
    try {
      await requestMagicLink(data);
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
        id="signin-email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="maya@company.com"
        error={errors.email?.message}
        {...register('email')}
      />
      <SubmitButton isSubmitting={isSubmitting} label="Sign In" />
    </form>
  );
}
