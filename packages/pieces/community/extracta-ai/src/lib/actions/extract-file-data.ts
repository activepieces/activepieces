import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { extractaAiAuth } from '../common/auth';
import { extractaApi, extractaHelpers, LANGUAGES, OPTION_FLAGS, OptionFlag } from '../common/client';

export const extractFileData = createAction({
  auth: extractaAiAuth,
  name: 'extract_file_data',
  displayName: 'Extract File Data',
  description: 'Creates an extraction from the fields you define and uploads a file to it. Returns the extraction, batch and file IDs; the extracted data arrives later through the New Document Processed trigger or Get Extraction Results.',
  audience: 'human',
  classification: 'WRITE',
  outputSchema: {
    fields: [
      { key: 'extractionId', label: 'Extraction ID' },
      { key: 'batchId', label: 'Batch ID' },
      {
        key: 'files',
        label: 'Files',
        labelKey: 'fileName',
        listItems: [
          { key: 'fileId', label: 'File ID' },
          { key: 'fileName', label: 'File Name' },
          { key: 'numberOfPages', label: 'Number of Pages', format: 'number' },
          { key: 'url', label: 'File URL', format: 'url' },
        ],
      },
      { key: 'uploadResult', label: 'Upload Result', dynamicKey: true },
    ],
  },
  props: {
    file: Property.File({
      displayName: 'File',
      description: 'The file to upload for extraction. Supported: PDF, images (JPEG, PNG, TIFF, BMP), Word docs (DOC, DOCX), text files (TXT)',
      required: true
    }),
    name: Property.ShortText({
      displayName: 'Extraction Name',
      description: 'A descriptive name for the extraction',
      required: true
    }),
    language: Property.StaticDropdown({
      displayName: 'Language',
      description:
        "Document's language for accurate extraction. Extracta.ai supports multiple languages with advanced AI algorithms designed to parse linguistic nuances.",
      required: true,
      defaultValue: 'English',
      options: { options: LANGUAGES.map((language) => ({ label: language, value: language })) },
    }),
    fields: Property.Array({
      displayName: 'Fields to Extract',
      description: 'Define the data fields you want to extract from documents',
      required: true,
      properties: {
        key: Property.ShortText({
          displayName: 'Field Key',
          description:
            'Unique identifier for this field (e.g., "name", "email")',
          required: true
        }),
        type: Property.StaticDropdown({
          displayName: 'Field Type',
          description: 'Type of data to extract',
          required: true,
          defaultValue: 'string',
          options: {
            options: [
              { label: 'String', value: 'string' },
              { label: 'Object', value: 'object' },
              { label: 'Array of Strings', value: 'array_string' },
              { label: 'Array of Objects', value: 'array_object' }
            ]
          }
        }),
        description: Property.LongText({
          displayName: 'Description',
          description: 'Describe what this field represents',
          required: true
        }),
        example: Property.ShortText({
          displayName: 'Example (Optional)',
          description:
            'Sample value to help the AI understand the expected format',
          required: false
        }),
        objectProperties: Property.Json({
          displayName: 'Object Properties',
          description:
            'For object types: Define nested fields as an array. Example: [{"key":"name","type":"string","description":"Full name","example":"John Doe"}]',
          required: false
        }),
        arrayItemProperties: Property.Json({
          displayName: 'Array Item Properties',
          description:
            'For array of objects: Define the structure of each array item as an array. Example: [{"key":"company","type":"string","description":"Company name","example":"Tech Corp"}]',
          required: false
        })
      }
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'A description for the extraction',
      required: false
    }),
    hasTable: Property.Checkbox({
      displayName: 'Has Table',
      description: 'Whether the document contains tables',
      required: false,
      defaultValue: false
    }),
    hasVisuals: Property.Checkbox({
      displayName: 'Has Visuals',
      description: 'Whether the document contains charts, graphs, or diagrams',
      required: false,
      defaultValue: false
    }),
    handwrittenTextRecognition: Property.Checkbox({
      displayName: 'Handwritten Text Recognition',
      description: 'Whether to recognize handwritten text',
      required: false,
      defaultValue: false
    }),
    checkboxRecognition: Property.Checkbox({
      displayName: 'Checkbox Recognition',
      description: 'Whether to recognize checkboxes and their states',
      required: false,
      defaultValue: false
    }),
    longDocument: Property.Checkbox({
      displayName: 'Long Document',
      description: 'Enable for very large or complex documents',
      required: false,
      defaultValue: false
    }),
    splitPdfPages: Property.Checkbox({
      displayName: 'Split PDF Pages',
      description: 'Treat each PDF page as a separate extraction unit',
      required: false,
      defaultValue: false
    }),
    specificPageProcessing: Property.Checkbox({
      displayName: 'Specific Page Processing',
      description: 'Extract only a specified range of pages',
      required: false,
      defaultValue: false
    }),
    pageFrom: Property.Number({
      displayName: 'Page From',
      description:
        'Starting page number (required if Specific Page Processing is enabled)',
      required: false
    }),
    pageTo: Property.Number({
      displayName: 'Page To',
      description:
        'Ending page number (required if Specific Page Processing is enabled)',
      required: false
    })
  },
  async run(context) {
    const apiKey = context.auth.secret_text;
    const { file, name, language, description, pageFrom, pageTo } = context.propsValue;
    const fields = extractaHelpers.validateFieldList({ value: (context.propsValue.fields ?? []).map(toFieldDefinition), path: 'Fields to Extract', depth: 1 });
    const options = extractaHelpers.buildOptions({
      flags: readCheckboxFlags(context.propsValue),
      pageFrom: pageFrom ?? undefined,
      pageTo: pageTo ?? undefined,
    });
    extractaHelpers.mimeTypeFor(file);
    const createResponse = await extractaApi.request({
      apiKey,
      method: HttpMethod.POST,
      path: '/createExtraction',
      body: {
        extractionDetails: {
          name,
          language,
          fields,
          options,
          ...(extractaHelpers.readText(description) ? { description } : {}),
        },
      },
      operation: 'create extraction',
    });
    const extractionId = extractaHelpers.isRecord(createResponse) ? extractaHelpers.readText(createResponse['extractionId']) : undefined;
    if (!extractionId) {
      throw new Error('Extracta.ai create extraction returned no extractionId.');
    }
    const uploadResult = await extractaApi.request({
      apiKey,
      method: HttpMethod.POST,
      path: '/uploadFiles',
      multipart: extractaHelpers.buildUploadForm({ file, extractionId }),
      operation: `upload file (extraction ${extractionId} was created)`,
    });
    return {
      extractionId,
      batchId: extractaHelpers.isRecord(uploadResult) ? extractaHelpers.readText(uploadResult['batchId']) : undefined,
      files: extractaHelpers.readUploadFiles(uploadResult),
      uploadResult,
    };
  },
});

function toFieldDefinition(row: unknown): unknown {
  if (!extractaHelpers.isRecord(row)) {
    return row;
  }
  const rawType = extractaHelpers.readText(row['type']) ?? 'string';
  const base = { key: row['key'], description: row['description'], example: row['example'] };
  if (rawType === 'array_string') {
    return { ...base, type: 'array', items: { type: 'string', example: extractaHelpers.readText(row['example']) ?? 'example' } };
  }
  if (rawType === 'array_object') {
    return { ...base, type: 'array', items: { type: 'object', properties: row['arrayItemProperties'] } };
  }
  if (rawType === 'object') {
    return { ...base, type: 'object', properties: row['objectProperties'] };
  }
  return { ...base, type: rawType };
}

function readCheckboxFlags(values: Partial<Record<OptionFlag, unknown>>): Partial<Record<OptionFlag, boolean>> {
  return OPTION_FLAGS.reduce<Partial<Record<OptionFlag, boolean>>>(
    (flags, flag) => ({ ...flags, [flag]: values[flag] === true }),
    {}
  );
}
