import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeRows } from '../common/rows';

export const getExportAction = createAction({
  auth: happyScribeAuth,
  name: 'get_export',
  displayName: 'Get Export',
  description: 'Check an export and get its download link',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one export by its ID: State (pending, processing, ready, expired or failed) and, once ready, the Download Link of the file. Use it after Export Transcription returned Timed Out, or ran without waiting. It returns the link, not the file content. Safe to repeat.',
    idempotent: true,
  },
  props: {
    exportId: Property.ShortText({
      displayName: 'Export ID',
      description: 'The ID from the Export Transcription step. Map it from that step.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await happyScribeApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/exports/${encodeURIComponent(propsValue.exportId.trim())}`,
    });
    return happyScribeRows.exported(body);
  },
});
