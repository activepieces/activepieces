import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';

export const deleteTranscriptionAction = createAction({
  auth: happyScribeAuth,
  name: 'delete_transcription',
  displayName: 'Delete Transcription',
  description: 'Move a transcription to the Trash, or delete it for good',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Deletes one transcription. By default it goes to the Trash in HappyScribe and can be restored there; with Delete Permanently on it is gone for good. A transcription still being processed is cancelled first and its credits refunded; in a few late stages HappyScribe refuses until it has finished. Deleting one that is already deleted fails as not found.',
    idempotent: false,
  },
  props: {
    organizationId: happyScribeProps.organization({ description: 'Only narrows the Transcription list below.' }),
    transcriptionId: happyScribeProps.transcription({ description: 'The transcription to delete.' }),
    permanent: Property.Checkbox({
      displayName: 'Delete Permanently',
      description: 'Off: the transcription goes to the Trash and can be restored. On: it is deleted for good and cannot be brought back.',
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const id = String(propsValue.transcriptionId).trim();
    const permanent = propsValue.permanent === true;
    await happyScribeApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.DELETE,
      path: `/transcriptions/${encodeURIComponent(id)}`,
      query: { permanent: permanent ? 'true' : undefined },
    });
    return { id, deleted: true, permanent };
  },
});
