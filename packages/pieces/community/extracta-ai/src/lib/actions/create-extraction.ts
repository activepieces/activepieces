import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { extractaAiAuth } from '../common/auth';
import { extractaApi, extractaHelpers, LANGUAGES } from '../common/client';

export const createExtraction = createAction({
  auth: extractaAiAuth,
  name: 'create_extraction',
  displayName: 'Create Extraction',
  description: 'Creates an extraction template (fields to extract, language, options) and returns its ID.',
  audience: 'ai',
  classification: 'WRITE',
  aiMetadata: {
    description: 'Creates an Extracta.ai extraction: a reusable template that says which fields to pull out of documents. Returns extractionId; then call Upload File with it to process documents and Get Extraction Results to read the data. fields is a JSON array; each item is {"key","description","type","example"} with type "string" (default; "example" is required for string fields), "object" (needs "properties": [fields]) or "array" (needs "items": {"type":"string","example"} (example required) or {"type":"object","properties":[fields]}). Keys must be unique at each level. Option flags are "yes"/"no" and default to the vendor default (off). Not idempotent: every call creates a new extraction; there is no list endpoint, so keep the returned ID.',
    idempotent: false,
  },
  outputSchema: {
    fields: [{ key: 'extractionId', label: 'Extraction ID' }],
  },
  props: {
    name: Property.ShortText({
      displayName: 'Extraction Name',
      description: 'A descriptive name for the extraction',
      required: true,
    }),
    language: Property.StaticDropdown({
      displayName: 'Language',
      description: 'Language of the documents. Use Multi-Lingual for mixed languages.',
      required: true,
      defaultValue: 'English',
      options: { options: LANGUAGES.map((language) => ({ label: language, value: language })) },
    }),
    fields: Property.Json({
      displayName: 'Fields',
      description: 'JSON array of fields, e.g. [{"key":"invoice_number","description":"Invoice number","type":"string","example":"INV-001"},{"key":"items","description":"Line items","type":"array","items":{"type":"object","properties":[{"key":"name","description":"Item name","type":"string","example":"Widget"}]}},{"key":"tags","description":"Tags","type":"array","items":{"type":"string","example":"urgent"}}]. "example" is required on every string field and on arrays of strings.',
      required: true,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'A description for the extraction',
      required: false,
    }),
    ...buildOptionFlagProps(),
    pageFrom: Property.Number({
      displayName: 'Page From',
      description: 'First page to process; required when Specific Page Processing is "yes".',
      required: false,
    }),
    pageTo: Property.Number({
      displayName: 'Page To',
      description: 'Last page to process; required when Specific Page Processing is "yes".',
      required: false,
    }),
  },
  async run(context) {
    const { name, language, fields, description, pageFrom, pageTo } = context.propsValue;
    const validatedFields = extractaHelpers.validateFieldList({ value: fields, path: 'fields', depth: 1 });
    extractaHelpers.assertStringExamples({ fields: validatedFields, path: 'fields' });
    const extractionDetails = {
      name,
      language,
      fields: validatedFields,
      options: extractaHelpers.buildOptions({
        flags: extractaHelpers.readYesNoFlags(context.propsValue),
        pageFrom: pageFrom ?? undefined,
        pageTo: pageTo ?? undefined,
        rejectUnusedRange: true,
      }),
      ...(extractaHelpers.readText(description) ? { description } : {}),
    };
    const response = await extractaApi.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/createExtraction',
      body: { extractionDetails },
      operation: 'create extraction',
    });
    const extractionId = extractaHelpers.isRecord(response) ? extractaHelpers.readText(response['extractionId']) : undefined;
    if (!extractionId) {
      throw new Error('Extracta.ai create extraction returned no extractionId.');
    }
    return { extractionId };
  },
});

function buildOptionFlagProps() {
  return {
    hasTable: yesNoDropdown({ displayName: 'Has Table', description: 'Whether the documents contain tables.' }),
    hasVisuals: yesNoDropdown({ displayName: 'Has Visuals', description: 'Whether the documents contain charts, graphs or diagrams.' }),
    handwrittenTextRecognition: yesNoDropdown({ displayName: 'Handwritten Text Recognition', description: 'Whether to recognize handwritten text.' }),
    checkboxRecognition: yesNoDropdown({ displayName: 'Checkbox Recognition', description: 'Whether to recognize checkboxes and their states.' }),
    longDocument: yesNoDropdown({ displayName: 'Long Document', description: 'Enable for very large or complex documents.' }),
    splitPdfPages: yesNoDropdown({ displayName: 'Split PDF Pages', description: 'Treat each PDF page as a separate extraction unit.' }),
    specificPageProcessing: yesNoDropdown({ displayName: 'Specific Page Processing', description: 'Process only the pages from Page From to Page To.' }),
  };
}

function yesNoDropdown({ displayName, description }: { displayName: string; description: string }) {
  return Property.StaticDropdown<string, false>({
    displayName,
    description,
    required: false,
    options: {
      options: [
        { label: 'Yes', value: 'yes' },
        { label: 'No', value: 'no' },
      ],
    },
  });
}

export const extractionOptionProps = { buildOptionFlagProps };
