import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';

/** The primary submit button of the auth forms. Every one sends a magic link. */
export function SubmitButton({
  isSubmitting,
  label,
}: {
  isSubmitting: boolean;
  label: string;
}) {
  return (
    <div className="mt-2 flex flex-col gap-2">
      <Button
        type="submit"
        className="h-auto w-full rounded-lg bg-primary px-4 py-2.5 text-label-lg text-on-primary hover:bg-primary/90"
        disabled={isSubmitting}
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Please wait...
          </>
        ) : (
          label
        )}
      </Button>
      <p className="text-center text-body-sm text-on-surface-variant">
        We&apos;ll email you a magic link. No password needed.
      </p>
    </div>
  );
}

/** Surfaces a failed auth request (e.g. 409 "email already exists") as a toast. */
export function toastAuthError(error: unknown) {
  toast.error(
    error instanceof ApiError
      ? error.message
      : 'Something went wrong. Please try again.',
  );
}
