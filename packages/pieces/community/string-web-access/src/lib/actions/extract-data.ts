import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { stringWebAccessAuth } from '../auth';
import { stringWebAccessClient } from '../common/client';

export const extractData = createAction({
  auth: stringWebAccessAuth,
  name: 'extract_data',
  classification: 'READ',
  displayName: 'Extract Data From URL',
  description: 'Fetch a web page and return only the fields described by a JSON Schema.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches one URL and returns an object shaped by the JSON Schema you pass, with the values read from the page. Pick this over Fetch URL when the flow needs named fields such as a price or an address rather than the whole page. Fails with the reason when a required field is not on the page. Safe to retry.',
    idempotent: true,
  },
  props: {
    url: Property.ShortText({
      displayName: 'URL',
      description: 'The full address of the page to read.',
      required: true,
    }),
    jsonSchema: Property.Json({
      displayName: 'JSON Schema',
      description:
        'The fields to return, as a JSON Schema object. List the fields that must be found under `required`. Example: `{"type":"object","properties":{"title":{"type":"string"},"price":{"type":["number","null"]}},"required":["title"]}`',
      required: true,
    }),
    executeJS: Property.Checkbox({
      displayName: 'Render JavaScript',
      description: 'Load the page in a browser and run its scripts before reading it. Turn this on when a field is missing.',
      required: false,
      defaultValue: false,
    }),
    countryCode: Property.ShortText({
      displayName: 'Country Code',
      description: 'Two-letter country code, such as `US` or `DE`, to read the page as a visitor from that country.',
      required: false,
    }),
  },
  async run(context) {
    const { propsValue } = context;
    if (!stringWebAccessClient.isRecord(propsValue.jsonSchema)) {
      throw new Error('JSON Schema must be a JSON object, for example {"type":"object","properties":{...}}.');
    }
    const response = await stringWebAccessClient.request<unknown>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/fetch',
      operation: 'extraction',
      body: {
        url: propsValue.url,
        format: 'json',
        jsonSchema: propsValue.jsonSchema,
        ...(propsValue.executeJS ? { executeJS: true } : {}),
        ...(propsValue.countryCode ? { countryCode: propsValue.countryCode.trim() } : {}),
      },
    });
    const applied = stringWebAccessClient.readHeader({ headers: response.headers, name: 'x-json-schema-applied' });
    if (applied === 'false') {
      const reason =
        stringWebAccessClient.readHeader({ headers: response.headers, name: 'x-json-schema-fallback-reason' }) ?? 'unknown';
      throw new Error(fallbackMessage({ reason }));
    }
    return response.body;
  },
});

function fallbackMessage({ reason }: { reason: string }): string {
  const hint = FALLBACK_HINTS[reason] ?? 'Check the schema and the page, then retry.';
  return `The page did not yield the requested fields (${reason}). ${hint}`;
}

const FALLBACK_HINTS: Record<string, string> = {
  schema_mismatch: 'A required field is not on the page. Adjust the schema or the URL.',
  unparseable_output: 'Retry the step.',
  llm_error: 'Retry the step.',
  body_too_large: 'The page is too large to extract from.',
  empty_body: 'The page came back empty.',
};
