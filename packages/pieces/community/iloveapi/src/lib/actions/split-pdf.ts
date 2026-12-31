import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { iloveapiAuth } from '../common/auth';
import { iloveSchemas } from '../common/schemas';
import { fileToUploadInput, regionOf, sharedProps, webhookOf } from '../common/props';
import { runAndStoreResult } from '../common/runner';

export const splitPdfAction = createAction({
  auth: iloveapiAuth,
  name: 'split_pdf',
  classification: 'READ',
  displayName: 'Split PDF',
  description:
    'Split a PDF by page ranges, fixed page batches, removed pages, or target file size.',
  audience: 'both',
  outputSchema: iloveSchemas.toolResult,
  aiMetadata: {
    description:
      'Split one PDF into multiple PDFs via the iLoveAPI service. Pick this to break a document apart by explicit page ranges, fixed batches of N pages, by removing specific pages, or by a maximum output file size (MB) — the split mode determines which range/size input is required. With page ranges, the ranges can be merged back into a single PDF. Each call produces new output files, so repeated runs are not idempotent.',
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
      key: 'split',
      display: 'section',
      label: 'How to split',
      icon: 'sliders',
      props: ['split_mode', 'info', 'ranges', 'fixed_range', 'remove_pages', 'filesize'],
    },
    {
      key: 'result',
      display: 'section',
      label: 'Result',
      icon: 'file',
      props: ['merge_after', 'output_filename'],
    },
  ],
  props: {
    file: Property.File({
      displayName: 'PDF File',
      required: true,
    }),
    split_mode: Property.StaticDropdown({
      displayName: 'Split Mode',
      required: true,
      defaultValue: 'ranges',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Page Ranges', value: 'ranges', description: 'One PDF per range' },
          { label: 'Every N Pages', value: 'fixed_range', description: 'Parts of equal size' },
          { label: 'Remove Pages', value: 'remove_pages', description: 'Keeps the rest' },
          { label: 'File Size', value: 'filesize', description: 'Limits each PDF' },
        ],
      },
    }),
    info: Property.MarkDown({
      value: 'Fill in only the field for the split mode you picked.',
      variant: MarkdownVariant.INFO,
    }),
    ranges: Property.ShortText({
      displayName: 'Ranges',
      description: 'For Page Ranges. Each range becomes its own PDF.',
      placeholder: '1-5,7,10-13',
      required: false,
    }),
    fixed_range: Property.Number({
      displayName: 'Pages per PDF',
      description: 'For Every N Pages. Use 1 for one PDF per page.',
      required: false,
    }),
    remove_pages: Property.ShortText({
      displayName: 'Pages to Remove',
      description: 'For Remove Pages. The other pages stay in one PDF.',
      placeholder: '2,4-6',
      required: false,
    }),
    filesize: Property.Number({
      displayName: 'Maximum File Size',
      description: 'For File Size. In MB, for each PDF.',
      required: false,
    }),
    merge_after: Property.Checkbox({
      displayName: 'Merge Into One PDF',
      description: 'For Page Ranges. Joins the ranges into a single PDF.',
      required: false,
      defaultValue: false,
    }),
    ...sharedProps,
  },
  async run(context) {
    const {
      file,
      split_mode,
      ranges,
      fixed_range,
      remove_pages,
      filesize,
      merge_after,
      output_filename,
      packaged_filename,
    } = context.propsValue;

    const options: Record<string, unknown> = {
      split_mode,
      merge_after: merge_after ?? false,
    };

    if (split_mode === 'ranges') {
      if (!ranges) {
        throw new Error('"Ranges" is required when the split mode is "Page Ranges".');
      }
      if (!PAGE_LIST.test(ranges.replace(/\s/g, ''))) {
        throw new Error('"Ranges" must look like "1-5,7,10-13".');
      }
      options['ranges'] = ranges.replace(/\s/g, '');
    } else if (split_mode === 'fixed_range') {
      if (fixed_range === undefined || fixed_range === null) {
        throw new Error(
          '"Pages per PDF" is required when the split mode is "Every N Pages".'
        );
      }
      if (!Number.isInteger(fixed_range) || fixed_range < 1) {
        throw new Error('"Pages per PDF" must be a whole number of pages, 1 or more.');
      }
      options['fixed_range'] = fixed_range;
    } else if (split_mode === 'remove_pages') {
      if (!remove_pages) {
        throw new Error(
          '"Pages to Remove" is required when the split mode is "Remove Pages".'
        );
      }
      if (!PAGE_LIST.test(remove_pages.replace(/\s/g, ''))) {
        throw new Error('"Pages to Remove" must look like "2,4-6".');
      }
      options['remove_pages'] = remove_pages.replace(/\s/g, '');
    } else if (split_mode === 'filesize') {
      if (filesize === undefined || filesize === null) {
        throw new Error(
          '"Maximum File Size" is required when the split mode is "File Size".'
        );
      }
      if (!(filesize > 0)) {
        throw new Error('"Maximum File Size" must be greater than 0.');
      }
      options['filesize'] = Math.max(1, Math.round(filesize * 1024));
    }

    return await runAndStoreResult({
      auth: context.auth.secret_text,
      region: regionOf(context.propsValue.region),
      webhook: webhookOf(context.propsValue.webhook_url),
      files: context.files,
      tool: 'split',
      uploads: [fileToUploadInput({ file: file })],
      options,
      output_filename,
      packaged_filename,
    });
  },
});

const PAGE_LIST = /^\d+(-\d+)?(,\d+(-\d+)?)*$/;
