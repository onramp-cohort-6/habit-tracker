'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  goalCreateRequestSchema,
  type GoalCreateRequest,
  type GoalMutationResponse,
  type GoalResponse,
} from '@repo/contracts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ApiError } from '@/lib/api';

function GoalModalForm({
  editingGoal,
  onSave,
  onClose,
}: {
  editingGoal: GoalResponse | null;
  onSave: (
    body: GoalCreateRequest,
    editingId?: string,
  ) => Promise<GoalMutationResponse>;
  onClose: () => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<GoalCreateRequest>({
    resolver: zodResolver(goalCreateRequestSchema),
    defaultValues: {
      title: editingGoal?.title ?? '',
      description: editingGoal?.description ?? '',
    },
  });

  const onSubmit = async (values: GoalCreateRequest) => {
    try {
      const result = await onSave(
        {
          title: values.title,
          description: values.description?.trim() || null,
        },
        editingGoal?.id,
      );
      toast.success(
        result.refreshQueued
          ? 'Refreshing your suggestions…'
          : editingGoal
            ? 'Goal updated.'
            : 'Goal created.',
      );
      onClose();
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : 'Could not save goal. Please try again.',
      );
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-label-lg text-on-surface">Goal title</span>
        <input
          type="text"
          placeholder="Build consistent morning energy"
          className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          {...register('title')}
        />
        {errors.title?.message && (
          <span className="text-body-sm text-error">
            {errors.title.message}
          </span>
        )}
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-label-lg text-on-surface">
          Description (optional)
        </span>
        <textarea
          rows={3}
          placeholder="What does success look like?"
          className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          {...register('description')}
        />
        {errors.description?.message && (
          <span className="text-body-sm text-error">
            {errors.description.message}
          </span>
        )}
      </label>

      <DialogFooter className="gap-2">
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 text-label-lg text-on-surface hover:bg-surface-container-low"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="cursor-pointer rounded bg-primary px-4 py-2 text-label-lg text-on-primary hover:opacity-90 disabled:opacity-60"
        >
          {isSubmitting ? 'Saving...' : 'Save Goal'}
        </button>
      </DialogFooter>
    </form>
  );
}

export function GoalModal({
  open,
  editingGoal,
  onClose,
  onSave,
}: {
  open: boolean;
  editingGoal: GoalResponse | null;
  onClose: () => void;
  onSave: (
    body: GoalCreateRequest,
    editingId?: string,
  ) => Promise<GoalMutationResponse>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-headline text-headline-md text-on-surface">
            {editingGoal ? 'Edit Goal' : 'New Personal Goal'}
          </DialogTitle>
          <DialogDescription className="text-body-sm text-on-surface-variant">
            Link habits to a goal to track rolling weekly progress. Updating
            goals refreshes your AI habit suggestions.
          </DialogDescription>
        </DialogHeader>
        <GoalModalForm
          key={editingGoal?.id ?? 'new'}
          editingGoal={editingGoal}
          onSave={onSave}
          onClose={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
