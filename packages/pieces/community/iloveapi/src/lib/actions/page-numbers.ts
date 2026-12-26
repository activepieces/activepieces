import { Property, createAction } from '@activepieces/pieces-framework';
import { iloveapiAuth } from '../common/auth';
import { iloveSchemas } from '../common/schemas';
import { fileToUploadInput, regionOf, sharedProps, webhookOf } from '../common/props';
import { runAndStoreResult } from '../common/runner';

export const pageNumbersPdfAction = createAction({
  auth: iloveapiAuth,
  name: 'page_numbers_pdf',
  classification: 'READ',
  displayName: 'Add Page Numbers to PDF',
  description: 'Stamp page numbers onto a PDF, with control over position and styling.',
  audience: 'both',
  outputSchema: iloveSchemas.toolResult,
  aiMetadata: {
    description:
      'Print page numbers onto a PDF, with control over which pages, the starting number, the {n}/{p} number format, facing-page (book) layout, cover-skip, and font styling. Each run produces a new numbered file, so re-running re-stamps rather than reusing an earlier output.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Source',
      icon: 'file',
      props: ['file', 'pages'],
    },
    {
      key: 'numbering',
      display: 'section',
      label: 'Numbering',
      icon: 'text',
      props: ['text', 'starting_number', 'first_cover'],
    },
    {
      key: 'position',
      display: 'section',
      label: 'Position',
      icon: 'sliders',
      props: ['vertical_position', 'horizontal_position', 'facing_pages'],
    },
    {
      key: 'style',
      display: 'section',
      label: 'Text style',
      icon: 'type',
      props: ['font_family', 'font_size', 'font_color'],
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
      displayName: 'PDF File',
      required: true,
    }),
    pages: Property.ShortText({
      displayName: 'Pages',
      description: 'Use all, or pages and ranges such as 1-3,5.',
      required: false,
      defaultValue: 'all',
    }),
    text: Property.ShortText({
      displayName: 'Number Format',
      description: '{n} is the page, {p} the total. Example: {n} of {p}.',
      required: false,
      defaultValue: '{n}',
    }),
    starting_number: Property.Number({
      displayName: 'Starting Number',
      description: 'The first number to print.',
      required: false,
      defaultValue: 1,
    }),
    first_cover: Property.Checkbox({
      displayName: 'Skip First Page',
      description: 'Leaves a cover page without a number.',
      required: false,
      defaultValue: false,
    }),
    vertical_position: Property.StaticDropdown({
      displayName: 'Vertical',
      width: 'half',
      required: false,
      defaultValue: 'bottom',
      options: {
        disabled: false,
        options: [
          { label: 'Top', value: 'top' },
          { label: 'Bottom', value: 'bottom' },
        ],
      },
    }),
    horizontal_position: Property.StaticDropdown({
      displayName: 'Horizontal',
      width: 'half',
      required: false,
      defaultValue: 'center',
      options: {
        disabled: false,
        options: [
          { label: 'Left', value: 'left' },
          { label: 'Center', value: 'center' },
          { label: 'Right', value: 'right' },
        ],
      },
    }),
    facing_pages: Property.Checkbox({
      displayName: 'Facing Pages',
      description: 'Mirrors left and right pages, as in a book. Needs Left or Right.',
      required: false,
      defaultValue: false,
    }),
    font_family: Property.StaticDropdown({
      displayName: 'Font',
      required: false,
      defaultValue: 'Arial',
      options: {
        disabled: false,
        options: [
          { label: 'Arial', value: 'Arial' },
          { label: 'Verdana', value: 'Verdana' },
          { label: 'Courier', value: 'Courier' },
          { label: 'Times New Roman', value: 'Times New Roman' },
          { label: 'Comic Sans MS', value: 'Comic Sans MS' },
        ],
      },
    }),
    font_size: Property.Number({
      displayName: 'Font Size',
      width: 'half',
      description: 'In pixels.',
      required: false,
      defaultValue: 14,
    }),
    font_color: Property.ShortText({
      displayName: 'Font Color',
      width: 'half',
      description: 'Hex code, such as #000000.',
      required: false,
      defaultValue: '#000000',
    }),
    ...sharedProps,
  },
  async run(context) {
    const {
      file,
      pages,
      starting_number,
      first_cover,
      facing_pages,
      vertical_position,
      horizontal_position,
      text,
      font_family,
      font_size,
      font_color,
      output_filename,
      packaged_filename,
    } = context.propsValue;

    const options: Record<string, unknown> = {
      pages: pages ?? 'all',
      starting_number: starting_number ?? 1,
      first_cover: first_cover ?? false,
      facing_pages: facing_pages ?? false,
      vertical_position: vertical_position ?? 'bottom',
      horizontal_position: horizontal_position ?? 'center',
      text: text ?? '{n}',
      font_family: font_family ?? 'Arial',
      font_size: font_size ?? 14,
      font_color: font_color ?? '#000000',
    };

    return await runAndStoreResult({
      auth: context.auth.secret_text,
      region: regionOf(context.propsValue.region),
      webhook: webhookOf(context.propsValue.webhook_url),
      files: context.files,
      tool: 'pagenumber',
      uploads: [fileToUploadInput({ file: file })],
      options,
      output_filename,
      packaged_filename,
    });
  },
});
