'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { HabitCreateRequest, HabitResponse } from '@repo/contracts';
import { apiPatch, apiPost, apiPut } from '@/lib/api';
import { useLifeAreas } from '@/hooks/use-life-areas';
import { useGoals, revalidateGoalCaches } from '@/hooks/use-goals';
import { revalidateHabitCaches } from '@/hooks/use-habits';
import { HabitModal } from './habit-modal';

interface HabitModalContextValue {
  openCreateModal: () => void;
  openCreateModalForGoal: (goalId: string) => void;
  openEditModal: (habit: HabitResponse) => void;
  closeModal: () => void;
}

const HabitModalContext = createContext<HabitModalContextValue | null>(null);

export function HabitModalProvider({ children }: { children: ReactNode }) {
  const { lifeAreas } = useLifeAreas();
  const { goals } = useGoals({ scope: 'current' });
  const [open, setOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitResponse | null>(null);
  const [defaultGoalId, setDefaultGoalId] = useState<string | null>(null);

  const openCreateModal = useCallback(() => {
    setEditingHabit(null);
    setDefaultGoalId(null);
    setOpen(true);
  }, []);

  const openCreateModalForGoal = useCallback((goalId: string) => {
    setEditingHabit(null);
    setDefaultGoalId(goalId);
    setOpen(true);
  }, []);

  const openEditModal = useCallback((habit: HabitResponse) => {
    setEditingHabit(habit);
    setDefaultGoalId(null);
    setOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setOpen(false);
    setEditingHabit(null);
    setDefaultGoalId(null);
  }, []);

  const handleSave = useCallback(
    async (payload: HabitCreateRequest, editingId?: string) => {
      if (editingId) {
        await apiPut<HabitResponse>(`/habits/${editingId}`, payload);
      } else {
        await apiPost<HabitResponse>('/habits', payload);
      }
      revalidateHabitCaches();
      revalidateGoalCaches();
    },
    [],
  );

  const handleToggleArchive = useCallback(async (habit: HabitResponse) => {
    await apiPatch<HabitResponse>(`/habits/${habit.id}/archive`, {
      isArchived: !habit.isArchived,
    });
    revalidateHabitCaches();
    revalidateGoalCaches();
  }, []);

  const value = useMemo(
    () => ({
      openCreateModal,
      openCreateModalForGoal,
      openEditModal,
      closeModal,
    }),
    [openCreateModal, openCreateModalForGoal, openEditModal, closeModal],
  );

  return (
    <HabitModalContext.Provider value={value}>
      {children}
      <HabitModal
        open={open}
        editingHabit={editingHabit}
        defaultGoalId={defaultGoalId}
        lifeAreas={lifeAreas}
        goals={goals}
        onClose={closeModal}
        onSave={handleSave}
        onToggleArchive={handleToggleArchive}
      />
    </HabitModalContext.Provider>
  );
}

export function useHabitModal(): HabitModalContextValue {
  const ctx = useContext(HabitModalContext);
  if (!ctx) {
    throw new Error('useHabitModal must be used inside HabitModalProvider');
  }
  return ctx;
}
