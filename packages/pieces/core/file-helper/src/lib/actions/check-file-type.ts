import { createAction, isNil, isString, Property, tryCatch } from '@activepieces/pieces-framework';
import { detectCfbf } from '@file-type/cfbf';
import { FileTypeParser } from 'file-type';
import { predefinedMimeTypes } from '../common/mimeTypes';
import mime from 'mime-types';
import { checkFileTypeActionOutputSchema } from '../output-schemas';

export const checkFileType = createAction({
  audience: 'both',
  name: 'checkFileType',
  classification: 'READ',
  displayName: 'Check File Type',
  description: "Detect a file's type from its extension and its contents, and check both against the ones you pick.",
  aiMetadata: { description: 'Determines the MIME type of a file twice, from its extension and from its bytes, and reports for each whether it matches any of the selected MIME types. Use it as a guard before a format-specific step (e.g. only continue for images or PDFs, or reject an executable renamed to .pdf); use Get File Name if you only want the name, or Read File to get the contents. Returns two results with the same shape, each { mimeType, matched }: extension comes from the file extension alone and is all null when the extension is missing or not recognized; content comes from the bytes and is all null when the bytes cannot be identified, which is always the case for text formats (CSV, TXT, JSON, HTML). For either result, require matched to be true to accept only confirmed files, or not false to also let files through when the type cannot be determined. It identifies the type only and does not scan for malware. Read-only and idempotent.', idempotent: true },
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

    const parser = new FileTypeParser({ customDetectors: [detectCfbf] });
    const { data: detected } = await tryCatch(() => parser.fromBuffer(file.data));
    if (isNil(detected)) {
      return { extension, content: { mimeType: null, matched: null } };
    }

    const contentNames = [mime.lookup(detected.ext), detected.mime].filter(isString);
    const matchedName = contentNames.find((name) => mimeTypes.includes(name));
    if (isNil(matchedName)) {
      return { extension, content: { mimeType: detected.mime, matched: false } };
    }

    return { extension, content: { mimeType: matchedName, matched: true } };
  },
});
