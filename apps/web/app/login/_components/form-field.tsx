import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { FIELD_INPUT_CLASS } from '@/components/forms/field-styles';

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
  className,
  ...inputProps
}: FormFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="gap-1 text-label-lg text-on-surface">
        {label}
        {optional && (
          <span className="font-normal text-on-surface-variant">
            (optional)
          </span>
        )}
      </Label>
      <Input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(FIELD_INPUT_CLASS, className)}
        {...inputProps}
      />
      {error && (
        <p id={`${id}-error`} className="text-body-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
