import { createAction, Property } from '@activepieces/pieces-framework';
import {
  httpClient,
  HttpMethod,
  AuthenticationType,
} from '@activepieces/pieces-common';
import FormData from 'form-data';
import { drive as googleDrive } from '@googleapis/drive';
import {
  googleDriveAuth,
  createGoogleClient,
  getAccessToken,
} from '../auth';
import { driveDestination } from '../common/destination';
import { driveFileFields } from '../common/file-fields';
import { driveCreateFileFromTextOutputSchema } from '../output-schemas';

export const driveCreateFileFromText = createAction({
  auth: googleDriveAuth,
  name: 'drive_create_file_from_text',
  classification: 'WRITE',
  displayName: 'Create File from Text',
  description: 'Create a new text file in your Google Drive from text',
  audience: 'ai',
  aiMetadata: {
    description:
      'Creates a new Drive file from inline text content as plain text, CSV, or XML. Use when an agent has generated text it needs to persist as a Drive file; for binary or existing files use `drive_upload_file` instead. Each call creates a new file.',
    idempotent: false,
  },
  outputSchema: driveCreateFileFromTextOutputSchema,
  props: {
    file_name: Property.ShortText({
      displayName: 'File name',
      description: 'The name of the new text file',
      required: true,
    }),
    text: Property.LongText({
      displayName: 'Text',
      description: 'The text content to add to file',
      required: true,
    }),
    content_type: Property.StaticDropdown({
      displayName: 'Content type',
      description: 'Select file type',
      required: true,
      defaultValue: 'text/plain',
      options: {
        options: [
          {
            label: 'Text',
            value: 'text/plain',
          },
          {
            label: 'CSV',
            value: 'text/csv',
          },
          {
            label: 'XML',
            value: 'text/xml',
          },
        ],
      },
    }),
    parent_folder_id: Property.ShortText({
      displayName: 'Parent Folder ID',
      description:
        'The ID of the folder to create the file inside. Leave empty to create it in the root of My Drive. Resolve a folder ID with `drive_search_files`.',
      required: false,
    }),
  },
  async run(context) {
    const drive = googleDrive({
      version: 'v3',
      auth: await createGoogleClient(context.auth),
    });
    await driveDestination.assertUsable({
      drive,
      folderId: context.propsValue.parent_folder_id,
    });

    const mimeType =
      context.propsValue.content_type === 'plain/text'
        ? 'text/plain'
        : context.propsValue.content_type;

    const meta = {
      mimeType,
      name: context.propsValue.file_name,
      ...(context.propsValue.parent_folder_id
        ? { parents: [context.propsValue.parent_folder_id] }
        : {}),
    };

    const metaBuffer = Buffer.from(JSON.stringify(meta), 'utf-8');
    const textBuffer = Buffer.from(context.propsValue.text!, 'utf-8');

    const form = new FormData();
    form.append('Metadata', metaBuffer, { contentType: 'application/json' });
    form.append('Media', textBuffer, {
      contentType: mimeType,
    });

    const result = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`,
      body: form,
      headers: {
        ...form.getHeaders(),
      },
      queryParams: {
        supportsAllDrives: 'true',
        fields: driveFileFields({ schema: driveCreateFileFromTextOutputSchema }),
      },
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: await getAccessToken(context.auth),
      },
    });

    return result.body;
  },
});
