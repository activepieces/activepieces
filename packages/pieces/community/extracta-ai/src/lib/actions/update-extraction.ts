import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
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
    description: 'Updates an existing Extracta.ai extraction (extractionId from Create Extraction or the user). Only the parameters you pass are sent; omitted ones stay unchanged. fields, when given, uses the same JSON format as Create Extraction and replaces the whole field list, so read the current fields with Get Extraction first and send the full list. Option flags are "yes"/"no". Affects only files uploaded afterwards. Idempotent: repeating the same update leaves the same configuration.',
    idempotent: true,
  },
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status' },
      { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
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
    fields: Property.Json({
      displayName: 'Fields',
      description: 'Full replacement JSON array of fields, same format as Create Extraction.',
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
      flags: extractionOptionProps.readOptionFlags(context.propsValue),
      pageFrom: pageFrom ?? undefined,
      pageTo: pageTo ?? undefined,
    });
    const hasFields = fields !== undefined && fields !== null;
    const extractionDetails = {
      ...(extractaHelpers.readText(name) ? { name } : {}),
      ...(extractaHelpers.readText(description) ? { description } : {}),
      ...(extractaHelpers.readText(language) ? { language } : {}),
      ...(Object.keys(options).length > 0 ? { options } : {}),
      ...(hasFields ? { fields: extractaHelpers.validateFieldList({ value: fields, path: 'fields', depth: 1 }) } : {}),
    };
    if (Object.keys(extractionDetails).length === 0) {
      throw new Error('Set at least one value to update.');
    }
    return extractaApi.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.PATCH,
      path: '/updateExtraction',
      body: { extractionId, extractionDetails },
      operation: 'update extraction',
    });
  },
});
