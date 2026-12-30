import type { GoalResponse } from '@repo/contracts';
import type { News } from '../notifications/notifier.service';

/** Tells a member that a coach gave them this goal, with its habits. */
export function coachGoalNews(
  goal: Pick<GoalResponse, 'id' | 'organizationId' | 'userId' | 'title'>,
  coachName: string,
): News {
  return {
    kind: 'COACH_UPDATE',
    organizationId: goal.organizationId,
    userId: goal.userId,
    title: `${coachName} gave you a new goal`,
    body: goal.title,
    link: '/goals',
    eventKey: `goal:${goal.id}`,
  };
}
