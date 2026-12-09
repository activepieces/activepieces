import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';
import { castmagicRows } from '../common/rows';

export const getRecordingAction = createAction({
  auth: castmagicAuth,
  name: 'get_recording',
  displayName: 'Get Recording',
  description: 'Get the details of one recording, such as its title, length and transcript status',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one recording by ID: title, space, dates, language, length in minutes and whether its transcript is ready (Transcript Status "completed"). It does not return the transcript text; use Get Transcript for that. Safe to repeat.',
    idempotent: true,
  },
  props: {
    spaceId: castmagicProps.space({ description: 'Only narrows the Recording list below. Leave empty to list recordings of every space.' }),
    recordingId: castmagicProps.recording({ description: 'The recording to get.' }),
  },
  async run({ auth, propsValue }) {
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/recordings/${encodeURIComponent(String(propsValue.recordingId).trim())}`,
    });
    return castmagicRows.recording(castmagicRows.unwrap({ body, key: 'recording' }));
  },
});
