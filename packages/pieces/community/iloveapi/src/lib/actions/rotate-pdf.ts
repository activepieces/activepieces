import { Property, createAction } from '@activepieces/pieces-framework';
import { iloveapiAuth } from '../common/auth';
import { iloveSchemas } from '../common/schemas';
import { fileToUploadInput, regionOf, sharedProps, webhookOf } from '../common/props';
import { runAndStoreResult } from '../common/runner';

export const rotatePdfAction = createAction({
  auth: iloveapiAuth,
  name: 'rotate_pdf',
  classification: 'READ',
  displayName: 'Rotate PDF',
  description: 'Rotate every page of a PDF by 90, 180, or 270 degrees.',
  audience: 'both',
  outputSchema: iloveSchemas.toolResult,
  aiMetadata: {
    description:
      'Rotate all pages of a PDF by a fixed 90, 180, or 270 degrees. The rotation is relative to the current orientation, so it is not idempotent: applying it repeatedly keeps turning the pages rather than settling on an absolute angle.',
    idempotent: false,
  },
  props: {
    file: Property.File({
      displayName: 'PDF File',
      required: true,
    }),
    rotation: Property.StaticDropdown({
      displayName: 'Rotation',
      required: true,
      defaultValue: 90,
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: '90° right', value: 90, description: 'Clockwise' },
          { label: '180°', value: 180, description: 'Upside down' },
          { label: '90° left', value: 270, description: 'Counter-clockwise' },
        ],
      },
    }),
    ...sharedProps,
  },
  async run(context) {
    const { file, rotation, output_filename, packaged_filename } =
      context.propsValue;

    const rotateValue = rotation as 90 | 180 | 270;

    return await runAndStoreResult({
      auth: context.auth.secret_text,
      region: regionOf(context.propsValue.region),
      webhook: webhookOf(context.propsValue.webhook_url),
      files: context.files,
      tool: 'rotate',
      uploads: [fileToUploadInput({ file: file })],
      perFileOverrides: [{ rotate: rotateValue }],
      output_filename,
      packaged_filename,
    });
  },
});
