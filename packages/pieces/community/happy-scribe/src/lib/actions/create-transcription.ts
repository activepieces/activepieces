import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const createTranscriptionAction = createAction({
  auth: happyScribeAuth,
  name: 'create_transcription',
  displayName: 'Create Transcription',
  description: 'Transcribe an audio or video file, or make subtitles for it',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a transcription (or subtitles) from a media link and starts transcribing at once; this uses the credits of the account. Returns the transcription with State "ingesting"; the Transcription Completed trigger fires when it reaches "automatic_done", and Export Transcription then gives the text. Service "pro" orders paid human work. HappyScribe marks this endpoint as deprecated in favour of Create Order, which can also give a price first. Each call creates a new transcription, so a retry duplicates it.',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      description: 'The name the file gets in HappyScribe, for example "Interview with Carmen".',
      required: true,
    }),
    language: happyScribeProps.language({ description: 'The language spoken in the recording.', required: true }),
    mediaUrl: Property.ShortText({
      displayName: 'Media URL',
      description:
        'A link HappyScribe can download the audio or video from: a public file link, a YouTube or Vimeo link, or the Media URL from the Upload File step.',
      required: true,
    }),
    organizationId: happyScribeProps.organization({ description: 'The organization (workspace) that gets the transcription.' }),
    isSubtitle: Property.Checkbox({
      displayName: 'Make Subtitles',
      description: 'Turn on to get subtitles (short timed lines) instead of a transcript.',
      required: false,
      defaultValue: false,
    }),
    service: Property.StaticDropdown({
      displayName: 'Service',
      description:
        'Automatic is made by a machine within minutes. Professional is made by people, takes hours or days and is charged at the human rate. Alignment matches a text you already have to the recording.',
      required: false,
      defaultValue: 'auto',
      options: {
        options: [
          { label: 'Automatic (machine)', value: 'auto' },
          { label: 'Professional (made by people, costs more)', value: 'pro' },
          { label: 'Alignment (match my own text to the audio)', value: 'alignment' },
        ],
      },
    }),
    folderId: Property.ShortText({
      displayName: 'Folder ID',
      description: 'The folder to save into. Open the folder in HappyScribe and copy the number at the end of the address. Leave empty for the main folder.',
      required: false,
    }),
    tags: happyScribeProps.tags({ description: 'Tags to put on the transcription, one per line.' }),
    folder: Property.ShortText({
      displayName: 'Folder Path',
      description: 'Instead of a Folder ID, the path of the folder, for example "Clients/Acme".',
      advanced: true,
      required: false,
    }),
    documentUrl: Property.ShortText({
      displayName: 'Text Document URL',
      description: 'Only for the Alignment service: a link to the plain-text document to match with the recording.',
      advanced: true,
      required: false,
    }),
    sharingEnabled: Property.Checkbox({
      displayName: 'Share by Link',
      description: 'Turn on to let anyone with the link open the transcription.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const service = happyScribeApi.text(propsValue.service);
    const documentUrl = happyScribeApi.text(propsValue.documentUrl);
    if (service === 'alignment' && documentUrl === undefined) {
      throw new Error('The Alignment service needs a Text Document URL: a link to the text HappyScribe should match with the recording.');
    }
    const folderId = happyScribeApi.text(propsValue.folderId);
    const folder = happyScribeApi.text(propsValue.folder);
    const tags = happyScribeApi.strings(propsValue.tags);
    const organizationId = await happyScribeApi.organizationId({ apiKey, given: propsValue.organizationId });
    const body = await happyScribeApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/transcriptions',
      body: {
        transcription: {
          name: propsValue.name.trim(),
          language: propsValue.language,
          tmp_url: propsValue.mediaUrl.trim(),
          organization_id: organizationId,
          is_subtitle: propsValue.isSubtitle === true,
          ...(service === undefined ? {} : { service }),
          ...(folderId === undefined ? {} : { folder_id: folderId }),
          ...(folder === undefined ? {} : { folder }),
          ...(documentUrl === undefined ? {} : { document_url: documentUrl }),
          ...(propsValue.sharingEnabled === true ? { sharing_enabled: true } : {}),
          ...(tags.length === 0 ? {} : { tags }),
        },
      },
    });
    return happyScribeRows.transcription(body);
  },
});
