'use client';

import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  LIFE_AREA_COLORS,
  lifeAreaCreateRequestSchema,
  type LifeAreaCreateRequest,
  type LifeAreaResponse,
} from '@repo/contracts';
import {
  CUSTOM_AREA_STYLES,
  getLifeAreaStyle,
} from '@/components/brand/life-areas';
import { FIELD_INPUT_CLASS } from '@/components/forms/field-styles';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLifeAreas } from '@/hooks/use-life-areas';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

const EMPTY_AREA: LifeAreaCreateRequest = {
  name: '',
  colorHex: LIFE_AREA_COLORS[0],
};

/** Lets a member add, archive and restore their own private life areas. */
export function LifeAreasDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] gap-0 overflow-y-auto rounded-xl border-outline-variant p-0 sm:max-w-md">
        <DialogHeader className="border-b border-outline-variant px-6 py-4">
          <DialogTitle className="font-headline text-headline-md text-on-surface">
            Your Life Areas
          </DialogTitle>
          <DialogDescription className="text-body-sm text-on-surface-variant">
            Only you can see the areas you add. Archiving one keeps its habits
            and history.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-6 p-6">
          <CreateAreaForm />
          <OwnAreas />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CreateAreaForm() {
  const { createLifeArea } = useLifeAreas();
  const {
    register,
    control,
    setValue,
    setError,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LifeAreaCreateRequest>({
    resolver: zodResolver(lifeAreaCreateRequestSchema),
    defaultValues: EMPTY_AREA,
  });
  const selectedColor = useWatch({ control, name: 'colorHex' });

  const onSubmit = async (values: LifeAreaCreateRequest) => {
    try {
      const created = await createLifeArea(values);
      toast.success(`"${created.name}" added.`);
      reset(EMPTY_AREA);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setError('name', { message: error.message });
        return;
      }
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Unable to add the life area. Please try again.',
      );
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="life-area-name" className="text-label-lg">
          New area name
        </Label>
        <Input
          id="life-area-name"
          placeholder="Music"
          autoComplete="off"
          className={FIELD_INPUT_CLASS}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? 'life-area-name-error' : undefined}
          {...register('name')}
        />
        {errors.name && (
          <p
            id="life-area-name-error"
            role="alert"
            className="text-body-sm text-error"
          >
            {errors.name.message}
          </p>
        )}
      </div>

      <fieldset className="flex flex-wrap items-center gap-2.5">
        <legend className="mb-1.5 text-label-lg text-on-surface">Colour</legend>
        {LIFE_AREA_COLORS.map((color) => (
          <label key={color} className="cursor-pointer">
            <input
              type="radio"
              name="life-area-color"
              value={color}
              checked={selectedColor === color}
              onChange={() => setValue('colorHex', color)}
              aria-label={CUSTOM_AREA_STYLES[color].colorName}
              className="peer sr-only"
            />
            <span
              className={cn(
                'block h-7 w-7 rounded-full ring-primary ring-offset-2 peer-checked:ring-2 peer-focus-visible:ring-4',
                CUSTOM_AREA_STYLES[color].dotClass,
              )}
              aria-hidden
            />
          </label>
        ))}
      </fieldset>

      <Button type="submit" disabled={isSubmitting} className="self-end">
        {isSubmitting ? 'Adding...' : 'Add Area'}
      </Button>
    </form>
  );
}

function OwnAreas() {
  const active = useLifeAreas();
  const archived = useLifeAreas({ archived: true });
  const ownAreas = [...active.lifeAreas, ...archived.lifeAreas].filter(
    (area) => area.userId !== null,
  );
  const error = active.error ?? archived.error;

  if (error) {
    return (
      <p role="alert" className="text-body-sm text-error">
        {error.message}
      </p>
    );
  }
  if (ownAreas.length === 0) {
    return (
      <p className="text-body-sm text-on-surface-variant">
        You have not added any areas yet.
      </p>
    );
  }
  return (
    <ul
      aria-label="Areas you added"
      className="divide-y divide-outline-variant rounded-lg border border-outline-variant"
    >
      {ownAreas.map((area) => (
        <OwnAreaRow
          key={area.id}
          area={area}
          onSetArchived={active.setLifeAreaArchived}
        />
      ))}
    </ul>
  );
}

function OwnAreaRow({
  area,
  onSetArchived,
}: {
  area: LifeAreaResponse;
  onSetArchived: ReturnType<typeof useLifeAreas>['setLifeAreaArchived'];
}) {
  const [isSaving, setIsSaving] = useState(false);
  const action = area.isArchived ? 'Restore' : 'Archive';

  const handleClick = async () => {
    setIsSaving(true);
    try {
      await onSetArchived(area.id, { isArchived: !area.isArchived });
      toast.success(
        area.isArchived
          ? `"${area.name}" restored.`
          : `"${area.name}" archived.`,
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Unable to update the life area. Please try again.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <span
        className={cn(
          'h-2.5 w-2.5 shrink-0 rounded-full',
          getLifeAreaStyle(area.key, area.colorHex).dotClass,
        )}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate text-body-md text-on-surface">
        {area.name}
      </span>
      {area.isArchived && (
        <span className="text-label-sm text-on-surface-variant">Archived</span>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={isSaving}
        aria-label={`${action} ${area.name}`}
        onClick={() => void handleClick()}
      >
        {action}
      </Button>
    </li>
  );
}
