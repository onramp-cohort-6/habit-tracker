'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  registerOrganizationRequestSchema,
  type RegisterOrganizationRequest,
} from '@repo/contracts';
import { useAuth } from '@/hooks/use-auth';
import { FormField } from '@/components/forms/form-field';
import { SubmitButton, toastAuthError } from './submit-button';

export function OrganizationSignupForm({
  onSent,
}: {
  onSent: (email: string) => void;
}) {
  const { registerOrganization } = useAuth();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterOrganizationRequest>({
    resolver: zodResolver(registerOrganizationRequestSchema),
  });

  const onSubmit = async (data: RegisterOrganizationRequest) => {
    try {
      await registerOrganization(data);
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
        id="org-name"
        label="Full Name"
        autoComplete="name"
        placeholder="Maya Lin"
        error={errors.name?.message}
        {...register('name')}
      />
      <FormField
        id="org-organization-name"
        label="Organisation Name"
        autoComplete="organization"
        placeholder="Acme Corp Wellbeing Program"
        error={errors.organizationName?.message}
        {...register('organizationName')}
      />
      <FormField
        id="org-email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="maya@company.com"
        error={errors.email?.message}
        {...register('email')}
      />
      <FormField
        id="org-website"
        label="Website"
        optional
        type="url"
        placeholder="https://acme.example.com"
        error={errors.website?.message}
        {...register('website')}
      />
      <p className="text-body-sm text-on-surface-variant">
        New organisations are reviewed by a Cadence administrator. You can sign
        in straight away, and your workspace unlocks once it is approved.
      </p>
      <SubmitButton isSubmitting={isSubmitting} label="Create Account" />
    </form>
  );
}
