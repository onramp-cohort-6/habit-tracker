import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type FormFieldProps = ComponentProps<typeof Input> & {
  id: string;
  label: string;
  error?: string;
  optional?: boolean;
};

/** A labelled input with its validation message, used by the auth forms. */
export function FormField({
  id,
  label,
  error,
  optional = false,
  ...inputProps
}: FormFieldProps) {
  return (
    <div className="flex flex-col gap-2.5">
      <Label
        htmlFor={id}
        className="flex gap-0.5 text-sm font-medium leading-[1.6] text-gray-900"
      >
        <span>{label}</span>
        {optional ? (
          <span className="font-normal text-gray-600">(optional)</span>
        ) : (
          <span className="text-error">*</span>
        )}
      </Label>
      <Input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        {...inputProps}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
