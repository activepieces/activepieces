export const JOURNAL_ELEMENT = {
  COMMENTS: 'comments',
  WORK_NOTES: 'work_notes',
} as const;

export const JOURNAL_TABLES: string[] = [
  'incident',
  'change_request',
  'problem',
  'sc_request',
  'sc_req_item',
  'sc_task',
  'task',
];

export type JournalElement =
  (typeof JOURNAL_ELEMENT)[keyof typeof JOURNAL_ELEMENT];

export const JOURNAL_ELEMENT_FILTER = {
  BOTH: 'both',
  ...JOURNAL_ELEMENT,
} as const;
