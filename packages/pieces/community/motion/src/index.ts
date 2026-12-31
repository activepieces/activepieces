import { createPiece } from '@activepieces/pieces-framework';
import { createTask } from './lib/actions/create-task';
import { updateTask } from './lib/actions/update-task';
import { createProject } from './lib/actions/create-project';
import { getTask } from './lib/actions/get-task';
import { taskCreated } from './lib/triggers/task-created';
import { moveTask } from './lib/actions/move-task';
import { PieceCategory } from '@activepieces/pieces-framework';
import { findTask } from './lib/actions/find-task';
import { motionCustomApiCall } from './lib/actions/custom-api-call';
import { motionAuth } from './lib/auth';

export const motion = createPiece({
  displayName: 'Motion',
  logoUrl: 'https://cdn.activepieces.com/pieces/motion.png',
  categories: [PieceCategory.PRODUCTIVITY],
  auth: motionAuth,
  minimumSupportedRelease: '0.88.2',
  authors: ['Sanket6652', 'kishanprmr', 'Talaljaber'],
  actions: [
    createTask,
    updateTask,
    createProject,
    getTask,
    moveTask,
    findTask,
    motionCustomApiCall,
  ],
  triggers: [taskCreated],
});
