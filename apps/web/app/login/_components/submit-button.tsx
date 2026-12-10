import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';

/** The "Send Magic Link" button shared by the auth forms. */
export function SubmitButton({ isSubmitting }: { isSubmitting: boolean }) {
  return (
    <Button
      type="submit"
      className="h-14 w-full rounded-[10px] bg-gray-900 text-base font-bold leading-normal tracking-[0.3px] text-white hover:bg-gray-900/90 disabled:bg-gray-200 disabled:text-gray-500"
      disabled={isSubmitting}
    >
      {isSubmitting ? (
        <>
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Sending...
        </>
      ) : (
        'Send Magic Link'
      )}
    </Button>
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
