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
      className="flex w-full flex-col items-center gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-container">
        <Mail className="h-6 w-6 text-on-primary-container" aria-hidden />
      </div>
      <h2 className="font-headline text-headline-lg text-on-surface">
        Check your email
      </h2>
      <p className="text-body-md text-on-surface-variant">
        We sent a 15-minute sign-in link to{' '}
        <span className="font-semibold text-on-surface">{email}</span>.
      </p>
      <div className="flex w-full flex-col gap-2 border-t border-outline-variant pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={resend}
          disabled={isResending}
          className="h-auto w-full rounded-lg border-outline-variant px-4 py-2 text-label-lg text-on-surface hover:bg-surface-container-low"
        >
          {isResending && <Loader2 className="h-4 w-4 animate-spin" />}
          Resend link
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onBack}
          className="h-auto w-full rounded-lg px-4 py-2 text-body-sm text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
        >
          Use a different email
        </Button>
      </div>
    </div>
  );
}
