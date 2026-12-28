'use client';

import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import {
  habitCreateRequestSchema,
  type FrequencyType,
  type GoalResponse,
  type HabitCreateRequest,
  type HabitResponse,
  type LifeAreaResponse,
} from '@repo/contracts';
import { getLifeAreaStyle } from '@/components/brand/life-areas';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { ISO_WEEKDAYS } from './frequency-utils';

const FREQUENCY_TABS: ReadonlyArray<{ id: FrequencyType; label: string }> = [
  { id: 'DAILY', label: 'Daily' },
  { id: 'WEEKDAYS', label: 'Weekdays' },
  { id: 'CUSTOM_DAYS', label: 'Custom Days' },
  { id: 'X_PER_WEEK', label: 'X per Week' },
];

type HabitModalLifeArea = Pick<
  LifeAreaResponse,
  'id' | 'key' | 'name' | 'colorHex'
>;

export interface HabitModalProps {
  open: boolean;
  editingHabit: HabitResponse | null;
  defaultGoalId?: string | null;
  lifeAreas: HabitModalLifeArea[];
  goals?: GoalResponse[];
  onClose: () => void;
  onSave: (payload: HabitCreateRequest, editingId?: string) => Promise<void>;
  onToggleArchive?: (habit: HabitResponse) => Promise<void>;
}

function buildDefaultValues(
  editingHabit: HabitResponse | null,
  lifeAreas: HabitModalLifeArea[],
  defaultGoalId?: string | null,
): HabitCreateRequest {
  const defaultAreaId =
    editingHabit?.lifeAreaId ??
    lifeAreas.find((area) => area.key === 'health')?.id ??
    lifeAreas[0]?.id ??
    '';

  if (!editingHabit) {
    return {
      lifeAreaId: defaultAreaId,
      goalId: defaultGoalId ?? null,
      title: '',
      notes: '',
      frequencyType: 'DAILY',
      frequencyConfig: null,
    };
  }

  const base = {
    lifeAreaId: defaultAreaId,
    goalId: editingHabit.goalId ?? null,
    title: editingHabit.title,
    notes: editingHabit.notes ?? '',
  };

  switch (editingHabit.frequencyType) {
    case 'DAILY':
      return { ...base, frequencyType: 'DAILY', frequencyConfig: null };
    case 'WEEKDAYS':
      return { ...base, frequencyType: 'WEEKDAYS', frequencyConfig: null };
    case 'CUSTOM_DAYS':
      return {
        ...base,
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [...editingHabit.frequencyConfig.days] },
      };
    case 'X_PER_WEEK':
      return {
        ...base,
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: editingHabit.frequencyConfig.target },
      };
  }
}

function HabitModalForm({
  editingHabit,
  defaultGoalId,
  lifeAreas,
  goals = [],
  onClose,
  onSave,
  onToggleArchive,
}: Omit<HabitModalProps, 'open'>) {
  const [archiving, setArchiving] = useState(false);

  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<HabitCreateRequest>({
    resolver: zodResolver(habitCreateRequestSchema),
    defaultValues: buildDefaultValues(editingHabit, lifeAreas, defaultGoalId),
  });

  const selectedAreaId = useWatch({ control, name: 'lifeAreaId' });
  const selectedGoalId = useWatch({ control, name: 'goalId' });
  const frequencyType = useWatch({ control, name: 'frequencyType' });
  const frequencyConfig = useWatch({ control, name: 'frequencyConfig' });

  const customDays =
    frequencyType === 'CUSTOM_DAYS' &&
    frequencyConfig &&
    'days' in frequencyConfig
      ? frequencyConfig.days
      : [];

  const targetPerWeek =
    frequencyType === 'X_PER_WEEK' &&
    frequencyConfig &&
    'target' in frequencyConfig
      ? frequencyConfig.target
      : 3;

  const selectFrequencyType = (nextType: FrequencyType) => {
    if (nextType === 'CUSTOM_DAYS') {
      setValue('frequencyType', 'CUSTOM_DAYS', { shouldValidate: true });
      setValue(
        'frequencyConfig',
        { days: customDays.length > 0 ? customDays : [1, 3, 5] },
        { shouldValidate: true },
      );
      return;
    }
    if (nextType === 'X_PER_WEEK') {
      setValue('frequencyType', 'X_PER_WEEK', { shouldValidate: true });
      setValue(
        'frequencyConfig',
        { target: targetPerWeek },
        { shouldValidate: true },
      );
      return;
    }
    setValue('frequencyType', nextType, { shouldValidate: true });
    setValue('frequencyConfig', null, { shouldValidate: true });
  };

  const toggleDay = (dayValue: number) => {
    const exists = customDays.includes(dayValue);
    const nextDays = exists
      ? customDays.filter((d) => d !== dayValue)
      : [...customDays, dayValue].sort((a, b) => a - b);
    setValue('frequencyConfig', { days: nextDays }, { shouldValidate: true });
  };

  const stepTarget = (delta: number) => {
    const nextTarget = Math.min(7, Math.max(1, targetPerWeek + delta));
    setValue(
      'frequencyConfig',
      { target: nextTarget },
      { shouldValidate: true },
    );
  };

  const onSubmit = async (values: HabitCreateRequest) => {
    try {
      const normalized: HabitCreateRequest = {
        ...values,
        goalId: values.goalId || null,
        notes: values.notes?.trim() ? values.notes.trim() : null,
      };
      await onSave(normalized, editingHabit?.id);
      toast.success(editingHabit ? 'Habit updated.' : 'Habit created.');
      onClose();
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : 'Unable to save habit. Please try again.',
      );
    }
  };

  const handleArchiveClick = async () => {
    if (!editingHabit || !onToggleArchive) return;
    setArchiving(true);
    try {
      await onToggleArchive(editingHabit);
      toast.success(
        editingHabit.isArchived ? 'Habit restored.' : 'Habit archived.',
      );
      onClose();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : 'Unable to update habit.',
      );
    } finally {
      setArchiving(false);
    }
  };

  const customDaysError =
    errors.frequencyConfig &&
    typeof errors.frequencyConfig === 'object' &&
    'days' in errors.frequencyConfig
      ? (errors.frequencyConfig.days as { message?: string } | undefined)
          ?.message
      : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-primary/20 p-4 backdrop-blur-[1px] sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="habit-modal-title"
        className="w-full max-w-lg overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 border-b border-outline-variant px-6 py-5">
          <div className="flex flex-col gap-0.5">
            <h2
              id="habit-modal-title"
              className="font-headline text-headline-md text-on-surface"
            >
              {editingHabit ? 'Edit Habit' : 'Create Habit'}
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Choose a life area and realistic schedule.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded text-on-surface-variant hover:bg-surface-container-low"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </header>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="flex flex-col gap-5 p-6">
            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-lg text-on-surface">
                Habit Title
              </span>
              <input
                type="text"
                placeholder="10-minute post-lunch walk without phone"
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                {...register('title')}
              />
              {errors.title?.message && (
                <span className="font-body text-body-sm text-error">
                  {errors.title.message}
                </span>
              )}
            </label>

            <div className="flex flex-col gap-2">
              <span className="font-body text-label-lg text-on-surface">
                Life Area
              </span>
              <div
                role="radiogroup"
                aria-label="Life Area"
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
              >
                {lifeAreas.map((area) => {
                  const cfg = getLifeAreaStyle(
                    area.key,
                    area.colorHex,
                    area.name,
                  );
                  const selected = selectedAreaId === area.id;
                  return (
                    <button
                      key={area.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() =>
                        setValue('lifeAreaId', area.id, {
                          shouldValidate: true,
                        })
                      }
                      className={cn(
                        'flex cursor-pointer flex-col items-center gap-1.5 rounded p-3 transition-colors duration-state-change',
                        selected
                          ? cfg.ringBorderClass
                          : 'border border-outline-variant hover:bg-surface',
                      )}
                    >
                      <span
                        className={cn('h-3 w-3 rounded-full', cfg.dotClass)}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          'font-body text-label-sm',
                          selected ? cfg.textClass : 'text-on-surface',
                        )}
                      >
                        {cfg.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              {errors.lifeAreaId?.message && (
                <span className="font-body text-body-sm text-error">
                  {errors.lifeAreaId.message}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <span className="font-body text-label-lg text-on-surface">
                Frequency
              </span>
              <div className="grid grid-cols-4 gap-1 rounded border border-outline-variant bg-surface p-1">
                {FREQUENCY_TABS.map((tab) => {
                  const active = frequencyType === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => selectFrequencyType(tab.id)}
                      className={cn(
                        'cursor-pointer rounded px-2 py-1.5 font-body text-label-sm whitespace-nowrap transition-colors',
                        active
                          ? 'border border-outline-variant bg-surface-container-lowest text-on-surface shadow-sm'
                          : 'text-on-surface-variant hover:text-on-surface',
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {frequencyType === 'CUSTOM_DAYS' && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    {ISO_WEEKDAYS.map((day) => {
                      const active = customDays.includes(day.value);
                      return (
                        <button
                          key={day.value}
                          type="button"
                          onClick={() => toggleDay(day.value)}
                          className={cn(
                            'flex-1 cursor-pointer rounded-full py-1.5 font-body text-label-sm transition-colors',
                            active
                              ? 'bg-primary text-on-primary'
                              : 'border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface',
                          )}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                  {customDaysError && (
                    <span className="font-body text-body-sm text-error">
                      {customDaysError}
                    </span>
                  )}
                </div>
              )}

              {frequencyType === 'X_PER_WEEK' && (
                <div className="flex items-center justify-between rounded border border-outline-variant bg-surface px-3.5 py-2.5">
                  <span className="font-body text-body-sm text-on-surface">
                    Target sessions per week
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-label="Decrease target"
                      onClick={() => stepTarget(-1)}
                      className="h-7 w-7 cursor-pointer rounded border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                    >
                      -
                    </button>
                    <span className="w-10 text-center font-mono text-mono-md tabular-nums text-on-surface">
                      {targetPerWeek}x
                    </span>
                    <button
                      type="button"
                      aria-label="Increase target"
                      onClick={() => stepTarget(1)}
                      className="h-7 w-7 cursor-pointer rounded border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>

            {goals.length > 0 && (
              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-lg text-on-surface">
                  Linked Goal (optional)
                </span>
                <select
                  value={selectedGoalId ?? ''}
                  onChange={(e) =>
                    setValue('goalId', e.target.value || null, {
                      shouldValidate: true,
                    })
                  }
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                >
                  <option value="">No linked goal</option>
                  {goals.map((goal) => (
                    <option key={goal.id} value={goal.id}>
                      {goal.title}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="font-body text-label-lg text-on-surface">
                Notes (optional)
              </span>
              <textarea
                rows={2}
                placeholder="Add a cue or location reminder..."
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                {...register('notes')}
              />
              {errors.notes?.message && (
                <span className="font-body text-body-sm text-error">
                  {errors.notes.message}
                </span>
              )}
            </label>
          </div>

          <footer className="flex items-center justify-between gap-3 border-t border-outline-variant bg-surface px-6 py-4">
            <div>
              {editingHabit && onToggleArchive && (
                <button
                  type="button"
                  disabled={isSubmitting || archiving}
                  onClick={handleArchiveClick}
                  className="cursor-pointer font-body text-label-lg text-error hover:underline disabled:opacity-60"
                >
                  {editingHabit.isArchived ? 'Restore Habit' : 'Archive Habit'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 text-on-surface hover:bg-surface-container-low"
              >
                <span className="font-body text-label-lg">Cancel</span>
              </button>
              <button
                type="submit"
                disabled={isSubmitting || archiving}
                className="cursor-pointer rounded bg-primary px-4 py-2 text-on-primary hover:opacity-90 disabled:opacity-60"
              >
                <span className="font-body text-label-lg">
                  {isSubmitting ? 'Saving...' : 'Save Habit'}
                </span>
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}

export function HabitModal(props: HabitModalProps) {
  if (!props.open) {
    return null;
  }

  // A habit in an archived area keeps it, so the form must still offer it
  const currentArea = props.editingHabit?.lifeArea;
  const lifeAreas =
    currentArea && !props.lifeAreas.some((area) => area.id === currentArea.id)
      ? [...props.lifeAreas, currentArea]
      : props.lifeAreas;

  const formKey = props.editingHabit
    ? props.editingHabit.id
    : `new-${props.defaultGoalId ?? 'none'}`;
  return (
    <HabitModalForm
      key={formKey}
      editingHabit={props.editingHabit}
      defaultGoalId={props.defaultGoalId}
      lifeAreas={lifeAreas}
      goals={props.goals}
      onClose={props.onClose}
      onSave={props.onSave}
      onToggleArchive={props.onToggleArchive}
    />
  );
}
