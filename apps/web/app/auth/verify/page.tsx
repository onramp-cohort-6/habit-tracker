'use client';

import { useEffect, useRef, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { ApiError } from '@/lib/api';
import { CadenceLogo } from '@/components/brand/cadence-logo';
import { homeRouteFor } from '@/lib/navigation';

type VerifyStatus = 'loading' | 'success' | 'error';

function VerifyContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { verifyMagicLink } = useAuth();
  const [status, setStatus] = useState<VerifyStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const verifiedToken = useRef<string | null>(null);

  useEffect(() => {
    const token = searchParams.get('token');

    if (!token) {
      setStatus('error');
      setErrorMessage('Invalid or missing token');
      return;
    }

    // Links are single-use, and React Strict Mode runs effects twice in dev
    if (verifiedToken.current === token) return;
    verifiedToken.current = token;

    const verify = async () => {
      try {
        const { user } = await verifyMagicLink({ token });
        setStatus('success');
        toast.success('Successfully logged in!');
        // Small delay to show success state before redirecting
        setTimeout(() => {
          router.replace(homeRouteFor(user.role));
        }, 1000);
      } catch (error) {
        setStatus('error');
        if (error instanceof ApiError) {
          setErrorMessage(error.message);
          toast.error(error.message);
        } else {
          setErrorMessage('Verification failed. Please try again.');
          toast.error('Verification failed. Please try again.');
        }
      }
    };

    verify();
  }, [searchParams, verifyMagicLink, router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 bg-gradient-to-br from-surface via-ai-surface to-ai-surface-end px-6">
      <div className="flex items-center gap-2.5">
        <CadenceLogo size={28} />
        <span className="font-headline text-headline-lg text-on-surface">
          Cadence
        </span>
      </div>
      <div
        role="status"
        className="w-full max-w-md rounded-xl border border-outline-variant bg-surface-container-lowest p-8 text-center shadow-sm"
      >
        {status === 'loading' && (
          <>
            <Loader2 className="mx-auto h-12 w-12 animate-spin text-primary-base" />
            <h1 className="mt-4 font-headline text-headline-md text-on-surface">
              Verifying your magic link...
            </h1>
            <p className="mt-2 text-body-md text-on-surface-variant">
              Please wait while we log you in.
            </p>
          </>
        )}

        {status === 'success' && (
          <>
            <CheckCircle2 className="mx-auto h-12 w-12 text-primary-base" />
            <h1 className="mt-4 font-headline text-headline-md text-on-surface">
              Successfully verified!
            </h1>
            <p className="mt-2 text-body-md text-on-surface-variant">
              Redirecting to Today...
            </p>
          </>
        )}

        {status === 'error' && (
          <>
            <XCircle className="mx-auto h-12 w-12 text-destructive" />
            <h1 className="mt-4 font-headline text-headline-md text-on-surface">
              Verification failed
            </h1>
            <p className="mt-2 text-body-md text-on-surface-variant">
              {errorMessage}
            </p>
            <a
              href="/login"
              className="mt-4 inline-block text-label-lg text-on-surface hover:underline"
            >
              Back to login
            </a>
          </>
        )}
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <Loader2 className="h-12 w-12 animate-spin text-primary-base" />
        </div>
      }
    >
      <VerifyContent />
    </Suspense>
  );
}
