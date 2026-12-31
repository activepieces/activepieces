import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { iloveapiAuth } from '../common/auth';
import { fileToUploadInput, regionOf, sharedProps, webhookOf } from '../common/props';
import { runAndStoreResult } from '../common/runner';
import { iloveSchemas } from '../common/schemas';

export const resizeImageAction = createAction({
  auth: iloveapiAuth,
  name: 'resize_image',
  classification: 'READ',
  displayName: 'Resize Image',
  description: 'Resize an image by exact pixels or by percentage.',
  audience: 'both',
  outputSchema: iloveSchemas.toolResult,
  aiMetadata: {
    description:
      'Resize an image with iLoveIMG, either to a width/height in pixels (optionally keeping the aspect ratio) or by a percentage of the original size. Pixel mode needs at least a width or a height; percentage mode needs the percentage. Each run creates a new file and spends credits.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Source',
      icon: 'file',
      props: ['file'],
    },
    {
      key: 'size',
      display: 'section',
      label: 'New size',
      icon: 'sliders',
      props: ['resize_mode', 'info', 'pixels_width', 'pixels_height', 'maintain_ratio', 'percentage', 'no_enlarge_if_smaller'],
    },
    {
      key: 'result',
      display: 'section',
      label: 'Result',
      icon: 'file',
      props: ['output_filename'],
    },
  ],
  props: {
    file: Property.File({
      displayName: 'Image',
      required: true,
    }),
    resize_mode: Property.StaticDropdown({
      displayName: 'Resize Mode',
      required: true,
      defaultValue: 'pixels',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Pixels', value: 'pixels', description: 'An exact size' },
          { label: 'Percentage', value: 'percentage', description: 'Of current size' },
        ],
      },
    }),
    info: Property.MarkDown({
      value: 'Pixels: fill in a width, a height or both. Percentage: fill in only the percentage.',
      variant: MarkdownVariant.INFO,
    }),
    pixels_width: Property.Number({
      displayName: 'Width',
      description: 'In pixels.',
      required: false,
      width: 'half',
    }),
    pixels_height: Property.Number({
      displayName: 'Height',
      description: 'In pixels.',
      required: false,
      width: 'half',
    }),
    maintain_ratio: Property.Checkbox({
      displayName: 'Keep Aspect Ratio',
      description: 'For Pixels only.',
      required: false,
      defaultValue: true,
    }),
    percentage: Property.Number({
      displayName: 'Percentage',
      description: '1 to 1000. Use 50 for half the size.',
      required: false,
    }),
    no_enlarge_if_smaller: Property.Checkbox({
      displayName: 'Do Not Enlarge Smaller Images',
      required: false,
      defaultValue: true,
    }),
    ...sharedProps,
  },
  async run(context) {
    const {
      file,
      resize_mode,
      pixels_width,
      pixels_height,
      maintain_ratio,
      percentage,
      no_enlarge_if_smaller,
      output_filename,
      packaged_filename,
    } = context.propsValue;

    const options: Record<string, unknown> = {
      resize_mode,
      no_enlarge_if_smaller: no_enlarge_if_smaller ?? true,
    };
    if (resize_mode === 'percentage') {
      if (percentage === undefined || percentage === null || !Number.isInteger(percentage) || percentage < 1 || percentage > 1000) {
        throw new Error('"Percentage" must be a whole number between 1 and 1000 in percentage mode.');
      }
      options['percentage'] = percentage;
    } else if (resize_mode === 'pixels') {
      const width = positiveInt({ value: pixels_width, label: 'Width' });
      const height = positiveInt({ value: pixels_height, label: 'Height' });
      if (width === undefined && height === undefined) {
        throw new Error('Give a width, a height or both in pixel mode.');
      }
      options['maintain_ratio'] = maintain_ratio ?? true;
      if (width !== undefined) options['pixels_width'] = width;
      if (height !== undefined) options['pixels_height'] = height;
    } else {
      throw new Error('Resize Mode must be "pixels" or "percentage".');
    }

    return await runAndStoreResult({
      auth: context.auth.secret_text,
      region: regionOf(context.propsValue.region),
      webhook: webhookOf(context.propsValue.webhook_url),
      files: context.files,
      tool: 'resizeimage',
      uploads: [fileToUploadInput({ file: file, label: 'Image' })],
      options,
      output_filename,
      packaged_filename,
    });
  },
});

function positiveInt({ value, label }: { value: number | undefined | null; label: string }): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`"${label}" must be a whole number, 1 or more.`);
  }
  return value;
}
