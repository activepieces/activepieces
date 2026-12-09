import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const translateTranscriptionAction = createAction({
  auth: happyScribeAuth,
  name: 'translate_transcription',
  displayName: 'Translate Transcription',
  description: 'Machine-translate a finished transcription into another language',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Starts an automatic translation of one finished transcription into one language and, by default, waits up to 2 minutes. The result is a new transcription: give Translated Transcription ID to Export Transcription for the translated text. Translating a translation uses the original as the source. HappyScribe marks this endpoint as deprecated; for several languages at once, a human translation or a price first, use Create Translation Order. Each call starts a new translation and uses credits.',
    idempotent: false,
  },
  props: {
    organizationId: happyScribeProps.organization({ description: 'Only narrows the Transcription list below.' }),
    transcriptionId: happyScribeProps.transcription({ description: 'The transcription to translate. It must be finished.' }),
    targetLanguage: happyScribeProps.targetLanguage({ description: 'The language to translate into.' }),
    wait: Property.Checkbox({
      displayName: 'Wait for the Translation',
      description:
        'Waits up to 2 minutes and returns the ID of the translated transcription. Turn off to continue at once and check later with Get Translation Task.',
      required: false,
      defaultValue: true,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const created = await happyScribeApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/task/transcription_translation',
      body: { source_transcription_id: String(propsValue.transcriptionId).trim(), target_language: propsValue.targetLanguage },
    });
    const started = happyScribeRows.translationTask(created);
    const taskId = happyScribeApi.text(started['id']);
    const pending = !FINISHED.includes(String(started['state']));
    if (taskId === undefined || (pending && propsValue.wait === false)) {
      return { ...started, timed_out: false, note: 'HappyScribe is still translating. Use Get Translation Task with this ID to get the translated transcription.' };
    }
    const { value: task, timedOut } = pending
      ? await happyScribeApi.waitUntil({
          read: async () =>
            happyScribeRows.translationTask(
              await happyScribeApi.call({ apiKey, method: HttpMethod.GET, path: `/task/transcription_translation/${encodeURIComponent(taskId)}` })
            ),
          isDone: (row) => FINISHED.includes(String(row['state'])),
        })
      : { value: started, timedOut: false };
    if (!timedOut && task['state'] !== 'done') {
      throw new Error(
        `HappyScribe could not translate the transcription${happyScribeApi.text(task['failure_reason']) === undefined ? '' : `: ${String(task['failure_reason'])}`}. Check that its language can be translated, then run the step again.`
      );
    }
    return {
      ...task,
      timed_out: timedOut,
      note: timedOut ? 'HappyScribe was still translating after 2 minutes. Use Get Translation Task with this ID to get the result later.' : null,
    };
  },
});

const FINISHED = ['done', 'failed'];
