import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { extractaAiAuth } from '../common/auth';
import { extractaApi, extractaHelpers } from '../common/client';

export const getExtraction = createAction({
  auth: extractaAiAuth,
  name: 'get_extraction',
  displayName: 'Get Extraction',
  description: 'Returns the configuration of an extraction and the list of its batches.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description: 'Reads an Extracta.ai extraction by extractionId: name, description, language, status, options, fields, and batches[] (batchId, filesNo, status, startTime, origin). Use it to find batch IDs for Get Extraction Results or Delete Extraction, or to read fields before Update Extraction. There is no endpoint to list extractions; the ID must come from Create Extraction, a trigger or the user. Read-only.',
    idempotent: true,
  },
  outputSchema: {
    fields: [
      { key: 'extractionId', label: 'Extraction ID' },
      { key: 'name', label: 'Name' },
      { key: 'description', label: 'Description' },
      { key: 'language', label: 'Language' },
      { key: 'status', label: 'Status' },
      { key: 'options', label: 'Options', dynamicKey: true },
      {
        key: 'fields',
        label: 'Fields',
        labelKey: 'key',
        listItems: [
          { key: 'key', label: 'Key' },
          { key: 'description', label: 'Description' },
          { key: 'type', label: 'Type' },
          { key: 'example', label: 'Example' },
          {
            key: 'items',
            label: 'Items',
            children: [
              { key: 'type', label: 'Type' },
              { key: 'example', label: 'Example' },
              {
                key: 'properties',
                label: 'Properties',
                labelKey: 'key',
                listItems: [
                  { key: 'key', label: 'Key' },
                  { key: 'description', label: 'Description' },
                  { key: 'type', label: 'Type' },
                  { key: 'example', label: 'Example' },
                ],
              },
            ],
          },
          {
            key: 'properties',
            label: 'Properties',
            labelKey: 'key',
            listItems: [
              { key: 'key', label: 'Key' },
              { key: 'description', label: 'Description' },
              { key: 'type', label: 'Type' },
              { key: 'example', label: 'Example' },
            ],
          },
        ],
      },
      {
        key: 'batches',
        label: 'Batches',
        labelKey: 'batchId',
        listItems: [
          { key: 'batchId', label: 'Batch ID' },
          { key: 'filesNo', label: 'Number of Files', format: 'number' },
          { key: 'status', label: 'Status' },
          { key: 'startTime', label: 'Start Time' },
          { key: 'origin', label: 'Origin' },
        ],
      },
    ],
  },
  props: {
    extractionId: Property.ShortText({
      displayName: 'Extraction ID',
      description: 'The ID of the extraction, returned by Create Extraction or Extract File Data, or found in the Extracta.ai dashboard.',
      required: true,
    }),
  },
  async run(context) {
    const response = await extractaApi.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/viewExtraction',
      body: { extractionId: extractaHelpers.readText(context.propsValue.extractionId) ?? context.propsValue.extractionId },
      operation: 'view extraction',
    });
    const record = extractaHelpers.isRecord(response) ? response : {};
    const details = extractaHelpers.isRecord(record['extractionDetails']) ? record['extractionDetails'] : {};
    return {
      extractionId: extractaHelpers.readText(record['extractionId']) ?? extractaHelpers.readText(context.propsValue.extractionId) ?? context.propsValue.extractionId,
      name: details['name'],
      description: details['description'],
      language: details['language'],
      status: details['status'],
      options: details['options'],
      fields: Array.isArray(details['fields']) ? details['fields'] : [],
      batches: extractaHelpers.flattenBatches(details['batches']),
    };
  },
});
