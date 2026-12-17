import { createAction, Property } from '@activepieces/pieces-framework';
import { fileFerryAuth } from '../auth';
import { fileFerryClient } from '../client';

export const shareFile = createAction({
  name: 'share_file',
  classification: 'WRITE',
  aiMetadata: { idempotent: false },
  displayName: 'Share File',
  description: 'Upload a file and return a verified, expiring download URL.',
  auth: fileFerryAuth,
  props: {
    file: Property.File({
      displayName: 'File',
      required: true,
      description: 'Select a file or map a file from an earlier step.',
    }),
    fileName: Property.ShortText({
      displayName: 'File Name',
      required: false,
      description:
        'Override the original name, including the extension, for example report.csv.',
    }),
    keepForDays: Property.Number({
      displayName: 'Keep File for Days',
      required: true,
      defaultValue: 1,
      description: 'Choose a whole number from 1 to 365.',
    }),
    directDownload: Property.Checkbox({
      displayName: 'Direct Download',
      required: true,
      defaultValue: true,
      description:
        'Turn off to show the FileFerry download page. Password protection applies in both modes.',
    }),
    password: Property.ShortText({
      displayName: 'Download Password',
      required: false,
      description:
        'Leave empty for no password. Map a dedicated value. This input can appear in flow history. Never enter your upload token.',
    }),
    logoUrl: Property.ShortText({
      displayName: 'Logo URL',
      required: false,
      description:
        'Public HTTPS image for the download or password page. A direct download may skip the page.',
    }),
  },
  errorHandlingOptions: {
    retryOnFailure: { defaultValue: false },
    continueOnFailure: { defaultValue: false },
  },
  outputSchema: {
    fields: [
      { key: 'downloadUrl', label: 'Download URL', format: 'url' },
      { key: 'fileName', label: 'File Name' },
      { key: 'fileSize', label: 'File Size', format: 'filesize' },
      { key: 'keepForDays', label: 'Keep File for Days', format: 'number' },
    ],
  },
  async run({ auth, propsValue }) {
    return fileFerryClient.shareFile({
      token: auth.secret_text,
      options: propsValue,
    });
  },
});
