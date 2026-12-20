import { Injectable } from '@nestjs/common';
import type { User } from '@repo/db';

export const CHECK_IN_CHANGED_HOOK = Symbol('CHECK_IN_CHANGED_HOOK');

/**
 * Extension point invoked after every check-in upsert/clear.
 * J8 plugs the AI habit-adjustment evaluator in behind this token.
 */
export interface CheckInChangedHook {
  onCheckInChanged(user: User, habitId: string): Promise<void>;
}

@Injectable()
export class NoopCheckInChangedHook implements CheckInChangedHook {
  async onCheckInChanged(_user: User, _habitId: string): Promise<void> {
    // Intentional no-op until OHT-24 (J8) wires up adjustment evaluation
  }
}
