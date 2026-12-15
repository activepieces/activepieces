import { createAction, Property } from '@activepieces/pieces-framework';
import { extractaAiAuth } from '../common/auth';
import { extractaApi, extractaHelpers, LANGUAGES } from '../common/client';
import { extractionOptionProps } from './create-extraction';

export const updateExtraction = createAction({
  auth: extractaAiAuth,
  name: 'update_extraction',
  displayName: 'Update Extraction',
  description: 'Changes the name, description, language, options or fields of an extraction. Only the values you set are changed.',
  audience: 'ai',
  classification: 'WRITE',
  aiMetadata: {
    description: 'Updates an existing Extracta.ai extraction (extractionId from Create Extraction or the user). Only the parameters you pass are changed; omitted ones stay unchanged (option flags you do not set keep their current values: the action reads the extraction first and sends the merged options, because Extracta replaces the whole options object). fields, when given, uses the same JSON format as Create Extraction ("example" is required on every string field and on array-of-strings items) and replaces the whole field list, so read the current fields with Get Extraction first and send the full list. Option flags are "yes"/"no". Affects only files uploaded afterwards. Idempotent: repeating the same update leaves the same configuration. Not safe to run in parallel on the same extraction: Extracta has no conditional write, so two overlapping option updates can overwrite each other; run option updates for one extraction one after another.',
    idempotent: true,
  },
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status' },
      { key: 'updatedAt', label: 'Updated At (epoch ms)', format: 'number' },
      { key: 'extractionId', label: 'Extraction ID' },
    ],
  },
  props: {
    extractionId: Property.ShortText({
      displayName: 'Extraction ID',
      description: 'The ID of the extraction to update',
      required: true,
    }),
    name: Property.ShortText({
      displayName: 'Extraction Name',
      required: false,
    }),
    language: Property.StaticDropdown<string, false>({
      displayName: 'Language',
      required: false,
      options: { options: LANGUAGES.map((language) => ({ label: language, value: language })) },
    }),
    fields: Property.LongText({
      displayName: 'Fields',
      description: 'Full replacement JSON array of fields, same format as Create Extraction ("example" is required on every string field and on arrays of strings). Leave empty to keep the current fields.',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    ...extractionOptionProps.buildOptionFlagProps(),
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
    const { extractionId, name, language, fields, description, pageFrom, pageTo } = context.propsValue;
    const options = extractaHelpers.buildOptions({
      flags: extractaHelpers.readYesNoFlags(context.propsValue),
      pageFrom: pageFrom ?? undefined,
      pageTo: pageTo ?? undefined,
      allowRangeOnly: true,
    });
    const extractionDetails = extractaHelpers.buildUpdateDetails({ name, description, language, fields, options });
    return extractaApi.updateExtraction({ apiKey: context.auth.secret_text, extractionId: extractaHelpers.readText(extractionId) ?? extractionId, extractionDetails });
  },
});
