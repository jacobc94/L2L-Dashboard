// Which attached reports belong to one person, and how to drop them. Pure: no R2 access, so rules.ts can use it.
import type { EngagementFile } from './types';

/**
 * Removes the reports that belong to `clientId` from the engagement (in place) and returns their file ids.
 * - On a team or cohort program, that's every report on a step assigned to them personally.
 * - On an Executive Coaching program they are the only participant, so reports on whole-program steps are theirs too.
 */
export function stripReportsFor(f: EngagementFile, clientId: string): string[] {
  const solo = f.engagement.type === 'Executive Coaching';
  const removed: string[] = [];
  for (const t of f.preTasks) {
    if (!t.files?.length) continue;
    const theirs = t.clientId ? t.clientId === clientId : solo;
    if (!theirs) continue;
    removed.push(...t.files.map((x) => x.id));
    delete t.files;
  }
  return removed;
}

/** File ids present in `before` but gone from `after` (their PDFs should be deleted from R2). */
export function droppedFileIds(before: EngagementFile | null, after: EngagementFile | null): string[] {
  const keep = new Set((after?.preTasks ?? []).flatMap((t) => (t.files ?? []).map((x) => x.id)));
  return (before?.preTasks ?? []).flatMap((t) => (t.files ?? []).map((x) => x.id)).filter((id) => !keep.has(id));
}
