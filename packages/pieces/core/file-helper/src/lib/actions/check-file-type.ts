import { createAction, isNil, Property, tryCatch } from '@activepieces/pieces-framework';
import { mimeTypeAliases, predefinedMimeTypes } from '../common/mimeTypes';
import mime from 'mime-types';
import { WASMagic } from 'wasmagic';
import { checkFileTypeActionOutputSchema } from '../output-schemas';

export const checkFileType = createAction({
  audience: 'both',
  name: 'checkFileType',
  classification: 'READ',
  displayName: 'Check File Type',
  description: "Detect a file's type from its extension and its contents, and check both against the ones you pick.",
  aiMetadata: { description: 'Determines the MIME type of a file twice, from its extension and from its bytes, and reports for each whether it matches any of the selected MIME types. Use it as a guard before a format-specific step (e.g. only continue for images or PDFs, or reject an executable renamed to .pdf); use Get File Name if you only want the name, or Read File to get the contents. Returns two results with the same shape, each { mimeType, matched }: extension comes from the file extension alone and is all null when the extension is missing or not recognized; content comes from the bytes, including text formats such as CSV, HTML and JSON, and its mimeType is the name the detector reports, which can be another spelling of a selected type (e.g. image/vnd.microsoft.icon for image/x-icon); its matched is false whenever that type is not a selected one, including bytes it cannot identify (application/octet-stream) or only recognizes as plain text (e.g. CSS), and both are null only if detection fails. For either result, require matched to be true to accept only confirmed files, or not false to also let files through when the type cannot be determined. It identifies the type only and does not scan for malware. Read-only and idempotent.', idempotent: true },
  outputSchema: checkFileTypeActionOutputSchema,
  propertyGroups: [
    { key: 'input', display: 'section', label: 'File', icon: 'paperclip', props: ['file'] },
    { key: 'match', display: 'section', label: 'Match', icon: 'tag', props: ['mimeTypes'] },
  ],
  props: {
    file: Property.File({
      displayName: 'File',
      description: 'Pick a file from an earlier step or paste a URL to download.',
      required: true,
    }),
    mimeTypes: Property.StaticMultiSelectDropdown({
      displayName: 'Expected File Types',
      required: true,
      options: {
        options: predefinedMimeTypes,
      },
      description: 'Checked against the type worked out from the file extension and, separately, from its contents.',
    }),
  },
  async run(context) {
    const { file, mimeTypes } = context.propsValue;
    const extensionMimeType = mime.lookup(file.extension?.toLowerCase() ?? '') || null;
    const extension = {
      mimeType: extensionMimeType,
      matched: isNil(extensionMimeType) ? null : mimeTypes.includes(extensionMimeType),
    };

    const { data: detected } = await tryCatch(async () => {
      const magic = await WASMagic.create();
      return magic.detect(file.data);
    });
    if (isNil(detected)) {
      return { extension, content: { mimeType: null, matched: null } };
    }

    const matched = [detected, mimeTypeAliases[detected]].some((name) => mimeTypes.includes(name));
    return { extension, content: { mimeType: detected, matched } };
  },
});
