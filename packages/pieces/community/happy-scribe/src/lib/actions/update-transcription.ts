import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const updateTranscriptionAction = createAction({
  auth: happyScribeAuth,
  name: 'update_transcription',
  displayName: 'Update Transcription',
  description: 'Rename a transcription, move it to another folder, or turn link sharing on or off',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Changes one transcription: its name, its folder (within the same organization) and whether anyone with the link can open it. Only the fields you fill in change. After turning sharing on, Public URL in the result is the link to hand out. It cannot change the transcript text or language. Repeating it with the same values changes nothing more.',
    idempotent: true,
  },
  props: {
    organizationId: happyScribeProps.organization({ description: 'The organization (workspace) the transcription belongs to.' }),
    transcriptionId: happyScribeProps.transcription({ description: 'The transcription to change.' }),
    name: Property.ShortText({
      displayName: 'New Name',
      description: 'Leave empty to keep the current name.',
      required: false,
    }),
    sharing: Property.StaticDropdown({
      displayName: 'Link Sharing',
      description: 'Turn on to let anyone with the link open the transcription, off to take that access away. Leave empty to keep it as it is.',
      required: false,
      options: {
        options: [
          { label: 'Turn on', value: 'on' },
          { label: 'Turn off', value: 'off' },
        ],
      },
    }),
    folderId: Property.ShortText({
      displayName: 'Move to Folder ID',
      description:
        'The folder to move it into, in the same organization. Open the folder in HappyScribe and copy the number at the end of the address, or map Folder ID from another transcription. Leave empty to leave it where it is.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const name = happyScribeApi.text(propsValue.name);
    const folderId = happyScribeApi.text(propsValue.folderId);
    const sharing = happyScribeApi.text(propsValue.sharing);
    if (name === undefined && folderId === undefined && sharing === undefined) {
      throw new Error('Nothing to change. Fill in New Name, Link Sharing or Move to Folder ID.');
    }
    const organizationId = await happyScribeApi.organizationId({ apiKey, given: propsValue.organizationId });
    const body = await happyScribeApi.call({
      apiKey,
      method: HttpMethod.PATCH,
      path: `/transcriptions/${encodeURIComponent(String(propsValue.transcriptionId).trim())}`,
      body: {
        transcription: {
          organization_id: organizationId,
          ...(name === undefined ? {} : { name }),
          ...(sharing === undefined ? {} : { sharing_enabled: sharing === 'on' }),
          ...(folderId === undefined ? {} : { folder_id: folderId }),
        },
      },
    });
    return happyScribeRows.transcription(body);
  },
});
