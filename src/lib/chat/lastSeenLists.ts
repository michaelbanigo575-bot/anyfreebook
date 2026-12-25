import type { Thread } from './types';
import type { GroupSummary } from './groups';

/**
 * The chat lists as they were a moment ago, so coming back to Chats shows them at once while fresh ones load.
 * Kept in memory only, by account: nothing is written to the phone, and closing the app forgets it.
 */
export const lastThreads = new Map<string, Thread[]>();
export const lastGroups = new Map<string, GroupSummary[]>();
