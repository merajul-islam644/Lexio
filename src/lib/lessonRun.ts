/**
 * Module-level lesson-builder run state shared by every surface that can
 * start a run (Overview and the per-level "Today's learning" cards). A run
 * survives unmounts — the workers keep generating while the user browses
 * other pages — so the cancel flag and per-letter statuses must be
 * process-wide singletons, not component state. The reactive mirror of the
 * statuses (plus the making flag and pool note) lives in the app store's
 * `lessonRun`; these refs are what the workers themselves read and write.
 *
 * The previous-lesson gate "passed" memory is keyed per CEFR level: passing
 * one level's quick check never unlocks another level's gate.
 */
export type LessonLetterStatus = 'queued' | 'making' | 'done' | 'empty' | 'failed';

export const lessonRunRefs = {
  /** Set true to stop claiming new letters; in-flight ones finish (their words stay). */
  cancel: { current: false },
  /** Letter -> run status for the letters of the current plan. */
  statuses: { current: {} as Record<string, LessonLetterStatus> },
  /** CEFR level -> the 'YYYY-MM-DD' of the lesson whose gate was passed. */
  gatePassed: { current: {} as Record<string, string> },
  /** The "Read today's words" batch snapshot: the ids of the words still
   *  unlearned when the reader FIRST opened for this day+language+level,
   *  plus that day's word count. Kept until the batch changes — new words
   *  land (the count grows) or the day rolls over — so close-and-reopen
   *  always shows the same worksheet, learned badges included. */
  readerBatch: { current: null as null | { day: string; lang: string; level: string; count: number; ids: Set<string> } },
};
