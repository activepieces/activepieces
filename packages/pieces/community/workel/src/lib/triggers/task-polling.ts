import { WorkelTask, workelClient } from '../common/client';

export const workelTaskPolling = {
  tasksUpdatedSince({
    apiKey,
    projectId,
    sinceMs,
    completed,
  }: {
    apiKey: string;
    projectId?: string;
    sinceMs: number;
    completed?: boolean;
  }): Promise<WorkelTask[]> {
    const isSample = sinceMs <= 0;
    return workelClient.paginate<WorkelTask>({
      apiKey,
      path: '/tasks',
      query: {
        project_id: projectId,
        completed,
        updated_since: isSample ? undefined : new Date(Math.max(0, sinceMs - OVERLAP_MS)).toISOString(),
      },
      maxItems: isSample ? SAMPLE_LIMIT : MAX_ITEMS_PER_POLL,
    });
  },

  sample: {
    id: '9b1f3a52-7c1e-4d2b-9f0e-1a2b3c4d5e6f',
    title: 'Prepare Q1 launch checklist',
    project_id: '4e2c9d10-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
    priority: 'high',
    due_date: '2026-12-31',
    due_time: '17:00',
    progress: 25,
    completed: false,
    assignee_ids: ['c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f'],
    created_at: '2026-12-01T14:03:22Z',
    updated_at: '2026-12-02T09:15:47Z',
    column_id: '7a8b9c0d-1e2f-4a3b-5c6d-7e8f9a0b1c2d',
    column_name: 'In Progress',
    column_is_done: false,
  },
};

const OVERLAP_MS = 2 * 60 * 1000;
const SAMPLE_LIMIT = 10;
const MAX_ITEMS_PER_POLL = 2000;
