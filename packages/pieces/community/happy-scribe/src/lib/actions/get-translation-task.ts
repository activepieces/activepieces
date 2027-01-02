import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeRows } from '../common/rows';

export const getTranslationTaskAction = createAction({
  auth: happyScribeAuth,
  name: 'get_translation_task',
  displayName: 'Get Translation Task',
  description: 'Check a translation started with Translate Transcription',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one translation task by its ID: State (initial, working, done or failed), progress and, once done, Translated Transcription ID. Use it after Translate Transcription returned Timed Out or ran without waiting. For orders made with Create Translation Order use Get Order instead. Safe to repeat.',
    idempotent: true,
  },
  props: {
    taskId: Property.ShortText({
      displayName: 'Translation Task ID',
      description: 'The ID from the Translate Transcription step. Map it from that step.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await happyScribeApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/task/transcription_translation/${encodeURIComponent(propsValue.taskId.trim())}`,
    });
    return happyScribeRows.translationTask(body);
  },
});
