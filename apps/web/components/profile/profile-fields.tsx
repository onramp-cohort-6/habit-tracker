'use client';

import { useState } from 'react';
import { Controller, useFormContext } from 'react-hook-form';
import type { OnboardingCompleteRequest } from '@repo/contracts';
import { Check, Info, Plus, X } from 'lucide-react';
import { FormField } from '@/components/forms/form-field';
import { FIELD_INPUT_CLASS } from '@/components/forms/field-styles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const SUGGESTED_GOALS = [
  'Reduce burnout',
  'Get promoted',
  'Read more',
  'Improve sleep',
  'Stay active',
  'Connect with others',
  'Learn a new skill',
  'Find balance',
];

export const PROFILE_STEPS = [
  {
    title: 'About you',
    description: 'A little context helps us find habits that fit your life.',
    fields: ['dateOfBirth', 'jobTitle'],
  },
  {
    title: 'Your goals',
    description: 'What would you like to make room for? Choose up to 10 goals.',
    fields: ['goals'],
  },
  {
    title: 'Your wellbeing',
    description: 'Start where you are. Small changes make a difference.',
    fields: ['stressLevel', 'sleepHours', 'timezone'],
  },
] as const;

export type ProfileDetailsFields = Omit<OnboardingCompleteRequest, 'goals'>;

export function RefreshNotice({
  profilePage = false,
}: {
  profilePage?: boolean;
}) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-primary-100 p-4 text-sm leading-relaxed text-on-primary-container">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      {profilePage
        ? 'Updating your job title or stress level here — or editing your goals on the Goals page — automatically refreshes your AI habit suggestions.'
        : 'Updating your job, goals, or stress level automatically refreshes your AI habit suggestions.'}
    </p>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-sm text-error">
      {message}
    </p>
  ) : null;
}

export function AboutFields() {
  const {
    register,
    formState: { errors },
  } = useFormContext<ProfileDetailsFields>();
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <FormField
        id="dateOfBirth"
        label="Date of birth"
        type="date"
        autoComplete="bday"
        max={new Date().toISOString().slice(0, 10)}
        error={errors.dateOfBirth?.message}
        {...register('dateOfBirth')}
      />
      <FormField
        id="jobTitle"
        label="Job title"
        placeholder="e.g. Software engineer"
        autoComplete="organization-title"
        maxLength={120}
        error={errors.jobTitle?.message}
        {...register('jobTitle')}
      />
    </div>
  );
}

export function GoalFields() {
  const { control } = useFormContext<OnboardingCompleteRequest>();
  const [customGoal, setCustomGoal] = useState('');
  return (
    <Controller
      name="goals"
      control={control}
      render={({ field, fieldState }) => {
        const goals = field.value;
        const choices = [...new Set([...SUGGESTED_GOALS, ...goals])];
        const addCustomGoal = () => {
          const goal = customGoal.trim();
          if (!goal || goals.length >= 10) return;
          if (
            !goals.some(
              (existing) => existing.toLowerCase() === goal.toLowerCase(),
            )
          ) {
            field.onChange([...goals, goal]);
          }
          setCustomGoal('');
        };
        return (
          <fieldset
            className="space-y-4"
            aria-describedby="goals-help goals-error"
            aria-invalid={!!fieldState.error}
          >
            <legend className="mb-3 text-sm font-semibold">Goals</legend>
            <div className="flex flex-wrap gap-2">
              {choices.map((goal, index) => {
                const selected = goals.includes(goal);
                return (
                  <Button
                    key={goal}
                    ref={index === 0 ? field.ref : undefined}
                    type="button"
                    variant="outline"
                    aria-pressed={selected}
                    disabled={!selected && goals.length >= 10}
                    onClick={() =>
                      field.onChange(
                        selected
                          ? goals.filter((value) => value !== goal)
                          : [...goals, goal],
                      )
                    }
                    onBlur={field.onBlur}
                    className={cn(
                      'h-auto max-w-full rounded-full whitespace-normal text-left',
                      selected &&
                        'border-primary bg-primary-100 text-on-primary-container hover:bg-primary-200',
                    )}
                  >
                    {selected && <Check className="size-3.5" aria-hidden />}
                    {goal}
                    {selected && !SUGGESTED_GOALS.includes(goal) && (
                      <X className="size-3.5" aria-hidden />
                    )}
                  </Button>
                );
              })}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="custom-goal">Add your own goal</Label>
              <div className="flex gap-2">
                <Input
                  id="custom-goal"
                  value={customGoal}
                  maxLength={200}
                  disabled={goals.length >= 10}
                  className={FIELD_INPUT_CLASS}
                  placeholder="What matters to you?"
                  onChange={(event) => setCustomGoal(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addCustomGoal();
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto"
                  onClick={addCustomGoal}
                  disabled={!customGoal.trim() || goals.length >= 10}
                >
                  <Plus aria-hidden />
                  Add
                </Button>
              </div>
            </div>
            <p id="goals-help" className="text-xs text-muted-foreground">
              {goals.length} of 10 selected. Select a goal again to remove it.
            </p>
            <FieldError id="goals-error" message={fieldState.error?.message} />
          </fieldset>
        );
      }}
    />
  );
}

export function WellbeingFields() {
  const {
    register,
    control,
    formState: { errors, isSubmitting },
  } = useFormContext<ProfileDetailsFields>();
  return (
    <div className="space-y-6">
      <Controller
        name="stressLevel"
        control={control}
        render={({ field, fieldState }) => (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label id="stress-label" htmlFor="stressLevel">
                Stress level
              </Label>
              <output
                htmlFor="stressLevel"
                className="text-sm font-semibold tabular-nums"
              >
                {field.value} / 10
              </output>
            </div>
            <input
              type="range"
              id="stressLevel"
              min={1}
              max={10}
              step={1}
              disabled={isSubmitting}
              value={field.value}
              name={field.name}
              ref={field.ref}
              aria-labelledby="stress-label"
              aria-describedby="stress-help stress-error"
              aria-invalid={!!fieldState.error}
              onBlur={field.onBlur}
              onChange={(event) => field.onChange(event.target.valueAsNumber)}
              className={cn(
                'stress-slider',
                field.value <= 4
                  ? 'text-area-health'
                  : field.value <= 7
                    ? 'text-area-social'
                    : 'text-stress-high',
              )}
            />
            <p
              id="stress-help"
              className="flex justify-between text-xs text-muted-foreground"
            >
              <span>1 · Feeling calm</span>
              <span>10 · Very stressed</span>
            </p>
            <FieldError id="stress-error" message={fieldState.error?.message} />
          </div>
        )}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField
          id="sleepHours"
          label="Sleep hours per night"
          type="number"
          min={0}
          max={24}
          step={0.01}
          error={errors.sleepHours?.message}
          {...register('sleepHours', { valueAsNumber: true })}
        />
        <FormField
          id="timezone"
          label="Timezone"
          placeholder="Asia/Beirut"
          autoComplete="off"
          error={errors.timezone?.message}
          {...register('timezone')}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Your timezone sets the day for your habits and check-ins. Use an IANA
        name such as Asia/Beirut or Europe/Paris.
      </p>
    </div>
  );
}
