import { toNumber } from './db/types';

/** CR-026 (RULE-157): one place of an organization, as `app.places_of()` answers it. Numbers only. */
export interface PlaceRow {
  id: string;
  state: 'free' | 'invited' | 'member';
  user_id: string | null;
  invitation_id: string | null;
  token_limit: string | number | null;
  search_part: number;
  task_part: number;
  search_by_hand: boolean;
  task_by_hand: boolean;
  tokens: string | number;
  platform_searches: number;
  active_tasks: number;
}

/** API `Place`. */
export function placeOf(row: PlaceRow) {
  return {
    id: row.id,
    state: row.state,
    userId: row.user_id,
    invitationId: row.invitation_id,
    tokenLimit: row.token_limit === null ? null : toNumber(row.token_limit),
    parts: { platformSearches: row.search_part, activeTasks: row.task_part },
    setByHand: { platformSearches: row.search_by_hand, activeTasks: row.task_by_hand },
    used: {
      tokens: toNumber(row.tokens),
      platformSearches: row.platform_searches,
      activeTasks: row.active_tasks,
    },
  };
}
export type PlaceApi = ReturnType<typeof placeOf>;
