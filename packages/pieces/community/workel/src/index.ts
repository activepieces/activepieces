import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { PieceCategory, createPiece } from '@activepieces/pieces-framework';
import { addComment } from './lib/actions/add-comment';
import { createEvent } from './lib/actions/create-event';
import { createTask } from './lib/actions/create-task';
import { findTasks } from './lib/actions/find-tasks';
import { getTask } from './lib/actions/get-task';
import { logTime } from './lib/actions/log-time';
import { updateTask } from './lib/actions/update-task';
import { uploadAttachment } from './lib/actions/upload-attachment';
import { workelAuth } from './lib/auth';
import { WORKEL_API_BASE_URL } from './lib/common/client';
import { newTask } from './lib/triggers/new-task';
import { newTimeEntry } from './lib/triggers/new-time-entry';
import { taskCompleted } from './lib/triggers/task-completed';
import { taskUpdated } from './lib/triggers/task-updated';

export { workelAuth };

export const workel = createPiece({
  displayName: 'Workel',
  description: 'All-in-one work management: projects, tasks, calendar and time tracking.',
  auth: workelAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/workel.png',
  categories: [PieceCategory.PRODUCTIVITY],
  authors: ['WorkelCEO'],
  actions: [
    createTask,
    updateTask,
    getTask,
    findTasks,
    addComment,
    uploadAttachment,
    logTime,
    createEvent,
    createCustomApiCallAction({
      baseUrl: () => WORKEL_API_BASE_URL,
      auth: workelAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  triggers: [newTask, taskUpdated, taskCompleted, newTimeEntry],
});
