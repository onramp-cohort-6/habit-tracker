'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Mail } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';

type CheckEmailProps = {
  email: string;
  onBack: () => void;
};

/** Shown after any form sends a magic link. */
export function CheckEmail({ email, onBack }: CheckEmailProps) {
  const { requestMagicLink } = useAuth();
  const [isResending, setIsResending] = useState(false);

  const resend = async () => {
    setIsResending(true);
    try {
      await requestMagicLink({ email });
      toast.success('A new sign-in link is on its way.');
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Could not resend the link. Please try again.',
      );
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div
      role="status"
      className="flex w-full flex-col items-center gap-4 rounded-xl border border-gray-300 bg-white p-8 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-100">
        <Mail className="h-6 w-6 text-primary-base" aria-hidden />
      </div>
      <h2 className="text-2xl font-bold text-gray-900">Check your email</h2>
      <p className="text-sm leading-[1.6] text-gray-600">
        We sent a 15-minute sign-in link to{' '}
        <span className="font-semibold text-gray-900">{email}</span>.
      </p>
      <div className="flex flex-col items-center gap-1">
        <Button
          type="button"
          variant="link"
          onClick={resend}
          disabled={isResending}
          className="text-primary-base"
        >
          {isResending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
          Resend link
        </Button>
        <Button
          type="button"
          variant="link"
          onClick={onBack}
          className="text-gray-600"
        >
          Use a different email
        </Button>
      </div>
    </div>
  );
}
